/**
 * The word matcher: how strongly two words of one dictionary are the same concept. It is the one
 * matcher of word intake: steps 2 to 4 (follow and clone, pasted lists and text) call this file;
 * no other matcher (.context/plans/word-intake-roadmap.md, "Match strengths").
 *
 * - meaning:  both words have the same trusted meaning key.
 * - strong:   2 or more languages have the same base form, and no language conflicts.
 * - weak:     1 language has the same base form, and no language conflicts.
 * - conflict: a language that both words have has a different base form (walk / caminar against
 *             stroll / caminar). Two concepts that share a translation: not a duplicate.
 * - none:     no match.
 *
 * `findMatches` compares drafts with the words of one user (and, when the caller gives their ids, words of
 * followed tags): one SQL query finds the words that can
 * match (`findCandidates`), then `classifyMatch` decides the strength of each.
 * `findOwnMatchesOf` does the same for stored words of other users: one SQL query finds the candidate
 * pairs, one loads their base forms (.context/features/word-intake.md, FC-1 and FC-2).
 *
 * A key is trusted when its status is `chosen` or `inferred`. `inferred_tie` counts as no key,
 * because a tie can store the wrong sense (.context/features/word-intake.md, DM-2).
 */

import type { SQL } from 'drizzle-orm';
import type { MeaningExecutor, MeaningStatus, MeaningTranslation } from '../dictionary/meaning';

const { and, eq, inArray, like, or, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { translationCases, translations: translationsTable, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { searchKeysOf, meaningOf }: typeof import('../dictionary/meaning') = require('../dictionary/meaning');
const { BASE_FORM_CASES, displayFormsOf, plainBaseFormOf }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');
const { LANGUAGE_NAMES }: typeof import('../../lib/languages') = require('../../lib/languages');
const { searchKey, searchKeySql }: typeof import('../../lib/lexicon/searchKey') = require('../../lib/lexicon/searchKey');

export type MatchStrength = 'meaning' | 'strong' | 'weak' | 'conflict' | 'none';

/** What the matcher reads of a word. */
export interface MatchShape {
    partOfSpeech: string;
    meaning: { lemma: string; sense: string; status: MeaningStatus } | null;
    /** Language → the search keys of its base form; a language with no base form is absent. */
    forms: Map<string, string[]>;
}

export interface MatchResult {
    strength: MatchStrength;
    matchedLanguages: string[];
    conflictLanguages: string[];
}

export function matchShape(partOfSpeech: string, translations: MeaningTranslation[], meaning: MatchShape['meaning']): MatchShape {
    return { partOfSpeech, meaning, forms: new Map(searchKeysOf({ partOfSpeech, translations })) };
}

const trustedKey = ({ meaning }: { meaning: MatchShape['meaning'] }) => (meaning && meaning.status !== 'inferred_tie' ? meaning : null);

/** The strength of the match between two words. The language lists are in the order of `a`. */
export function classifyMatch(a: MatchShape, b: MatchShape): MatchResult {
    const matchedLanguages: string[] = [];
    const conflictLanguages: string[] = [];
    const result = (strength: MatchStrength): MatchResult => ({ strength, matchedLanguages, conflictLanguages });

    if (a.partOfSpeech !== b.partOfSpeech) return result('none');

    // A paired conjunction has several spellings: one in common is enough.
    for (const [language, keys] of a.forms) {
        const others = b.forms.get(language);
        if (!others) continue;
        const overlap = keys.some((key) => others.includes(key));
        (overlap ? matchedLanguages : conflictLanguages).push(language);
    }

    // Two trusted keys decide alone: the same text with two senses is a homograph.
    const first = trustedKey(a);
    const second = trustedKey(b);
    if (first && second) return result(first.lemma === second.lemma && first.sense === second.sense ? 'meaning' : 'none');

    if (conflictLanguages.length > 0) return result('conflict');
    if (matchedLanguages.length >= 2) return result('strong');
    return result(matchedLanguages.length === 1 ? 'weak' : 'none');
}

/** A word that is not saved yet, or that is compared with the other words of its owner. */
export interface MatchDraft {
    partOfSpeech: string;
    translations: MeaningTranslation[];
    meaning: MatchShape['meaning'];
}

export interface CandidateWord {
    id: string;
    partOfSpeech: string;
    createdAt: Date;
    meaning: MatchShape['meaning'];
    translations: MeaningTranslation[];
}

const isCase = (value: any): boolean => typeof value?.caseName === 'string' && typeof value.word === 'string';

const isMatchTranslation = (value: any): value is MeaningTranslation =>
    (LANGUAGE_NAMES as string[]).includes(value?.language) && Array.isArray(value.cases) && value.cases.every(isCase);

/** True when request data has the shape the matcher reads. The word can be incomplete. */
export const isMatchTranslations = (value: unknown): value is MeaningTranslation[] =>
    Array.isArray(value) && value.length <= LANGUAGE_NAMES.length && value.every(isMatchTranslation);

export interface WordMatch extends MatchResult {
    word: CandidateWord;
}

export interface MatchOptions {
    /** Words that are never an answer, for example the word that the draft comes from. */
    excludeWordIds?: string[];
    /**
     * Words of other users that can also be an answer: the words of the followed tags. The caller decides
     * who may read them.
     */
    followedWordIds?: string[];
}

/**
 * Per draft, the ids of the words in scope (the user's own, and `followedWordIds`) that can match it: the same trusted meaning key, or a base
 * form with the same search key. One query for all drafts. `classifyMatch` decides what really matches.
 */
export async function findCandidates(
    executor: MeaningExecutor,
    userId: string,
    drafts: MatchDraft[],
    options: MatchOptions = {},
): Promise<string[][]> {
    const keyRows: SQL[] = [];
    const formRows: SQL[] = [];
    drafts.forEach((draft, index) => {
        const key = trustedKey(draft);
        if (key) keyRows.push(sql`(${index}::int, ${draft.partOfSpeech}::text, ${key.lemma}::text, ${key.sense}::text)`);
        for (const { language, cases } of draft.translations) {
            // A pair is stored in two cases, so only its first part can equal a stored form.
            const form = plainBaseFormOf(draft.partOfSpeech, language, cases);
            if (!form) continue;
            for (const caseName of BASE_FORM_CASES[draft.partOfSpeech][language]) {
                formRows.push(sql`(${index}::int, ${draft.partOfSpeech}::text, ${caseName}::text, ${searchKey(form)}::text)`);
            }
        }
    });

    const found: string[][] = drafts.map(() => []);
    const excluded = sql.param(options.excludeWordIds ?? []);
    // The words that can be an answer. With no followed word, the plain owner condition keeps its index.
    const followed = options.followedWordIds ?? [];
    const inScope = followed.length > 0
        ? sql`(w.user_id = ${userId} OR w.id = ANY(${sql.param(followed)}::uuid[]))`
        : sql`w.user_id = ${userId}`;
    const tables: SQL[] = [];
    const branches: SQL[] = [];
    if (keyRows.length > 0) {
        tables.push(sql`key_wanted(draft, part_of_speech, lemma, sense) AS (VALUES ${sql.join(keyRows, sql`, `)})`);
        branches.push(sql`
            SELECT k.draft, w.id FROM key_wanted k
              JOIN ${words} w ON ${inScope} AND w.part_of_speech = k.part_of_speech
                             AND w.meaning_lemma = k.lemma AND w.meaning_sense = k.sense
                             AND w.meaning_status IN ('chosen', 'inferred')
             WHERE w.id <> ALL(${excluded}::uuid[])`);
    }
    if (formRows.length > 0) {
        tables.push(sql`form_wanted(draft, part_of_speech, case_name, search_key) AS (VALUES ${sql.join(formRows, sql`, `)})`);
        branches.push(sql`
            SELECT DISTINCT f.draft, w.id FROM form_wanted f
              JOIN ${translationCases} tc ON tc.case_name = f.case_name AND ${searchKeySql(sql`tc.word`)} = f.search_key
              JOIN ${translationsTable} t ON t.id = tc.translation_id
              JOIN ${words} w ON w.id = t.word_id AND ${inScope} AND w.part_of_speech = f.part_of_speech
             WHERE w.id <> ALL(${excluded}::uuid[])`);
    }
    if (branches.length === 0) return found;

    // UNION removes the word that both branches found; DISTINCT, the word that two forms found.
    const { rows } = await executor.execute<{ draft: number; id: string }>(
        sql`WITH ${sql.join(tables, sql`, `)} ${sql.join(branches, sql` UNION `)}`,
    );
    for (const { draft, id } of rows) found[draft].push(id);
    return found;
}

/** The words with their translations and cases, read with the given executor. Two queries. */
async function loadCandidates(executor: MeaningExecutor, wordIds: string[]): Promise<Map<string, CandidateWord>> {
    const loaded = new Map<string, CandidateWord>();
    if (wordIds.length === 0) return loaded;

    for (const row of await executor.select().from(words).where(inArray(words.id, wordIds))) {
        loaded.set(row.id, {
            id: row.id,
            partOfSpeech: row.partOfSpeech,
            createdAt: row.createdAt,
            meaning: meaningOf(row),
            translations: [],
        });
    }

    const rows = await executor
        .select({
            wordId: translationsTable.wordId,
            language: translationsTable.language,
            caseName: translationCases.caseName,
            word: translationCases.word,
        })
        .from(translationsTable)
        .innerJoin(translationCases, eq(translationCases.translationId, translationsTable.id))
        .where(inArray(translationsTable.wordId, wordIds));
    for (const { wordId, language, caseName, word } of rows) {
        const candidate = loaded.get(wordId);
        if (!candidate) continue;
        let translation = candidate.translations.find((t) => t.language === language);
        if (!translation) {
            translation = { language, cases: [] };
            candidate.translations.push(translation);
        }
        translation.cases.push({ caseName, word });
    }
    return loaded;
}

const STRENGTH_ORDER: Record<MatchStrength, number> = { meaning: 0, strong: 1, weak: 2, conflict: 3, none: 4 };

/** Best first: strength, then more matched languages, then the older word. */
export const byMatchOrder = (a: WordMatch, b: WordMatch): number =>
    STRENGTH_ORDER[a.strength] - STRENGTH_ORDER[b.strength]
    || b.matchedLanguages.length - a.matchedLanguages.length
    || a.word.createdAt.getTime() - b.word.createdAt.getTime()
    || a.word.id.localeCompare(b.word.id);

/** The most duplicates one answer lists. */
export const MAX_MATCHES = 5;

/** A match as the API sends it. `forms` is text to show: the first spelling of each base form. */
export const toMatchResponse = ({ word, strength, matchedLanguages }: WordMatch) => ({
    word: {
        id: word.id,
        partOfSpeech: word.partOfSpeech,
        forms: displayFormsOf(word.partOfSpeech, word.translations),
        meaning: word.meaning,
    },
    strength,
    matchedLanguages,
});
export type MatchResponse = ReturnType<typeof toMatchResponse>;

/**
 * Per draft, the words in scope (the user's own, and `followedWordIds`) that are duplicates of it
 * (`matches`: meaning, strong and weak) and
 * the words that share a translation but are another concept (`conflicts`). Both best first. The
 * caller chooses what to show.
 */
export async function findMatches(
    executor: MeaningExecutor,
    userId: string,
    drafts: MatchDraft[],
    options: MatchOptions = {},
): Promise<{ matches: WordMatch[]; conflicts: WordMatch[] }[]> {
    const candidateIds = await findCandidates(executor, userId, drafts, options);
    const candidates = await loadCandidates(executor, [...new Set(candidateIds.flat())]);

    return drafts.map((draft, index) => {
        const shape = matchShape(draft.partOfSpeech, draft.translations, draft.meaning);
        const compared = candidateIds[index].flatMap((id) => {
            const word = candidates.get(id);
            if (!word) return [];
            return [{ word, ...classifyMatch(shape, matchShape(word.partOfSpeech, word.translations, word.meaning)) }];
        }).sort(byMatchOrder);
        return {
            matches: compared.filter(({ strength }) => strength !== 'conflict' && strength !== 'none'),
            conflicts: compared.filter(({ strength }) => strength === 'conflict'),
        };
    });
}

/** A word of another user with the user's own words that match it (meaning, strong, weak), best first. */
export interface ForeignMatches {
    word: CandidateWord;
    matches: WordMatch[];
}

/**
 * The pairs (word of another user, own word) that can match: the same trusted meaning key, or a base
 * form with the same search key in the same language. The join is per language, not per case name,
 * because a language can have two base cases (Spanish adjectives). An empty form makes no pair. One query.
 */
async function findCandidatePairs(
    executor: MeaningExecutor,
    userId: string,
    wordIds: string[],
): Promise<{ foreignId: string; ownId: string }[]> {
    const baseCases = Object.entries(BASE_FORM_CASES).flatMap(([partOfSpeech, languages]) =>
        Object.entries(languages).flatMap(([language, caseNames]) =>
            caseNames.map((caseName) => sql`(${partOfSpeech}::text, ${language}::text, ${caseName}::text)`)));
    // One array parameter: a parameter per id could pass the Postgres limit of one query.
    const ids = sql.param(wordIds);

    // The own side must keep `otc.case_name` and `searchKeySql(otc.word)`: the expression index needs both.
    // MATERIALIZED: else Postgres inlines `foreign_form`, starts from the own words and does not use
    // that index on them (about 3.5 times slower on the dev database).
    const { rows } = await executor.execute<{ foreignId: string; ownId: string }>(sql`
        WITH base_case(part_of_speech, language, case_name) AS (VALUES ${sql.join(baseCases, sql`, `)}),
        foreign_form AS MATERIALIZED (
            SELECT w.id AS foreign_id, w.part_of_speech, t.language, ${searchKeySql(sql`tc.word`)} AS search_key
              FROM ${words} w
              JOIN ${translationsTable} t ON t.word_id = w.id
              JOIN ${translationCases} tc ON tc.translation_id = t.id
              JOIN base_case b ON b.part_of_speech = w.part_of_speech AND b.language = t.language AND b.case_name = tc.case_name
             WHERE w.id = ANY(${ids}::uuid[]) AND w.user_id <> ${userId})
        SELECT f.foreign_id AS "foreignId", own.id AS "ownId"
          FROM foreign_form f
          JOIN base_case ob ON ob.part_of_speech = f.part_of_speech AND ob.language = f.language
          JOIN ${translationCases} otc ON otc.case_name = ob.case_name AND ${searchKeySql(sql`otc.word`)} = f.search_key
          JOIN ${translationsTable} ot ON ot.id = otc.translation_id AND ot.language = f.language
          JOIN ${words} own ON own.id = ot.word_id AND own.user_id = ${userId} AND own.part_of_speech = f.part_of_speech
         WHERE f.search_key <> ''
        UNION
        SELECT fw.id, own.id
          FROM ${words} fw
          JOIN ${words} own ON own.user_id = ${userId} AND own.part_of_speech = fw.part_of_speech
                           AND own.meaning_lemma = fw.meaning_lemma AND own.meaning_sense = fw.meaning_sense
                           AND own.meaning_status IN ('chosen', 'inferred')
         WHERE fw.id = ANY(${ids}::uuid[]) AND fw.user_id <> ${userId} AND fw.meaning_status IN ('chosen', 'inferred')`);
    return rows;
}

/**
 * The words with only the cases that the matcher reads: the base cases and the two cases of a paired
 * conjunction. `loadCandidates` loads every case, so whole conjugation tables. One query.
 */
export async function loadBaseForms(executor: MeaningExecutor, wordIds: string[]): Promise<Map<string, CandidateWord>> {
    const baseCaseNames = [...new Set(Object.values(BASE_FORM_CASES).flatMap((languages) => Object.values(languages).flat()))];
    // The query builder, not raw SQL: it gives `createdAt` as a Date.
    const rows = await executor
        .select({
            id: words.id,
            partOfSpeech: words.partOfSpeech,
            createdAt: words.createdAt,
            meaningLemma: words.meaningLemma,
            meaningSense: words.meaningSense,
            meaningStatus: words.meaningStatus,
            language: translationsTable.language,
            caseName: translationCases.caseName,
            word: translationCases.word,
        })
        .from(words)
        .leftJoin(translationsTable, eq(translationsTable.wordId, words.id))
        .leftJoin(translationCases, and(
            eq(translationCases.translationId, translationsTable.id),
            or(
                inArray(translationCases.caseName, baseCaseNames),
                like(translationCases.caseName, 'secondPart%'),
                like(translationCases.caseName, 'correlative%'),
            ),
        ))
        .where(sql`${words.id} = ANY(${sql.param(wordIds)}::uuid[])`);

    const loaded = new Map<string, CandidateWord>();
    for (const row of rows) {
        let candidate = loaded.get(row.id);
        if (!candidate) {
            candidate = {
                id: row.id,
                partOfSpeech: row.partOfSpeech,
                createdAt: row.createdAt,
                meaning: meaningOf(row),
                translations: [],
            };
            loaded.set(row.id, candidate);
        }
        const { language, caseName, word } = row;
        if (language === null || caseName === null || word === null) continue;
        let translation = candidate.translations.find((t) => t.language === language);
        if (!translation) {
            translation = { language, cases: [] };
            candidate.translations.push(translation);
        }
        translation.cases.push({ caseName, word });
    }
    return loaded;
}

/** A word as a list of pairs shows it. `forms` holds the first spelling of each base form. */
export interface WordSummary {
    id: string;
    partOfSpeech: string;
    forms: ReturnType<typeof displayFormsOf>;
}

/**
 * The summaries of the words, with the creation date for the order of a list. The caller decides who
 * may read the words. One query.
 */
export async function loadWordSummaries(
    executor: MeaningExecutor,
    wordIds: string[],
): Promise<Map<string, { summary: WordSummary; createdAt: Date }>> {
    if (wordIds.length === 0) return new Map();
    const loaded = await loadBaseForms(executor, [...new Set(wordIds)]);
    return new Map([...loaded].map(([id, { partOfSpeech, translations, createdAt }]) =>
        [id, { summary: { id, partOfSpeech, forms: displayFormsOf(partOfSpeech, translations) }, createdAt }]));
}

/**
 * For stored words of other users: the user's own words that match each (meaning, strong, weak), best
 * first. A word with no match, and an own word in `wordIds`, is not in the map. The caller decides who
 * may read the words. Two queries, for any number of words.
 */
export async function findOwnMatchesOf(
    executor: MeaningExecutor,
    userId: string,
    wordIds: string[],
): Promise<Map<string, ForeignMatches>> {
    const found = new Map<string, ForeignMatches>();
    if (wordIds.length === 0) return found;
    const pairs = await findCandidatePairs(executor, userId, wordIds);
    if (pairs.length === 0) return found;

    const loaded = await loadBaseForms(executor, [...new Set(pairs.flatMap(({ foreignId, ownId }) => [foreignId, ownId]))]);
    // A word is in many pairs: its shape is built one time.
    const shapes = new Map([...loaded].map(([id, word]) => [id, matchShape(word.partOfSpeech, word.translations, word.meaning)]));

    for (const { foreignId, ownId } of pairs) {
        const foreign = loaded.get(foreignId);
        const own = loaded.get(ownId);
        const foreignShape = shapes.get(foreignId);
        const ownShape = shapes.get(ownId);
        if (!foreign || !own || !foreignShape || !ownShape) continue;
        const result = classifyMatch(foreignShape, ownShape);
        if (result.strength === 'conflict' || result.strength === 'none') continue;
        const entry = found.get(foreignId) ?? { word: foreign, matches: [] };
        entry.matches.push({ word: own, ...result });
        found.set(foreignId, entry);
    }
    for (const { matches } of found.values()) matches.sort(byMatchOrder);
    return found;
}
