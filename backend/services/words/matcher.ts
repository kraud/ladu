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
 * `findMatches` compares drafts with the words of one user: one SQL query finds the words that can
 * match (`findCandidates`), then `classifyMatch` decides the strength of each.
 *
 * A key is trusted when its status is `chosen` or `inferred`. `inferred_tie` counts as no key,
 * because a tie can store the wrong sense (.context/plans/word-intake-1-duplicates-merge.md, DM-2).
 */

import type { SQL } from 'drizzle-orm';
import type { MeaningExecutor, MeaningStatus, MeaningTranslation } from '../dictionary/meaning';

const { eq, inArray, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { translationCases, translations: translationsTable, words }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { searchKeysOf, meaningOf }: typeof import('../dictionary/meaning') = require('../dictionary/meaning');
const { BASE_FORM_CASES, plainBaseFormOf }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');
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

export interface WordMatch extends MatchResult {
    word: CandidateWord;
}

export interface MatchOptions {
    /** Words that are never an answer, for example the word that the draft comes from. */
    excludeWordIds?: string[];
}

/**
 * Per draft, the ids of the user's words that can match it: the same trusted meaning key, or a base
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
    const tables: SQL[] = [];
    const branches: SQL[] = [];
    if (keyRows.length > 0) {
        tables.push(sql`key_wanted(draft, part_of_speech, lemma, sense) AS (VALUES ${sql.join(keyRows, sql`, `)})`);
        branches.push(sql`
            SELECT k.draft, w.id FROM key_wanted k
              JOIN ${words} w ON w.user_id = ${userId} AND w.part_of_speech = k.part_of_speech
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
              JOIN ${words} w ON w.id = t.word_id AND w.user_id = ${userId} AND w.part_of_speech = f.part_of_speech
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
const byMatchOrder = (a: WordMatch, b: WordMatch): number =>
    STRENGTH_ORDER[a.strength] - STRENGTH_ORDER[b.strength]
    || b.matchedLanguages.length - a.matchedLanguages.length
    || a.word.createdAt.getTime() - b.word.createdAt.getTime()
    || a.word.id.localeCompare(b.word.id);

/**
 * Per draft, the user's own words that are duplicates of it (`matches`: meaning, strong and weak) and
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
