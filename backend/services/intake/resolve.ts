/**
 * Word intake, "resolve": for each pasted word, the parts of speech, the sense groups, the best
 * guess and its confidence (contract in ./types.ts). Reads `lexeme_forms`, `lexeme_translations`
 * and `lexemes`; it never asks Ekilex.
 *
 * Set-based: four queries for the whole batch, not one `translate()` per word. The senses are in
 * the order of `translate()` (the same `senseSortKey`).
 *
 * A pasted word is looked up as itself and as the base forms that `lexeme_forms` gives for it
 * ("wrote" → "write"), each base form only for the part of speech of its form row. The word itself
 * comes first: its senses and parts of speech keep the order and the confidence that they have
 * without the forms, and the meanings through a form follow them. One exception, for German, which
 * writes each noun with a capital: a word pasted in lower case that is also a form of a word that is
 * not a noun ("schrieb") puts the noun ("Schrieb") after that meaning.
 *
 * A base form that is a last choice (an imperative, a subjunctive; lib/lexicon/formKeys.ts) goes after
 * the other base forms, and does not move a German noun.
 */

import type { LanguageName } from '../../lib/languages';
import type { TranslationWord } from '../dictionary/translate';
import type { Confidence, IntakeItem, ResolvedItem, SenseGroup } from './types';

const { and, asc, eq, inArray, min, ne, or, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { lexemeForms, lexemes, lexemeTranslations }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { searchKey }: typeof import('../../lib/lexicon/searchKey') = require('../../lib/lexicon/searchKey');
const { HUB_LANGUAGE }: typeof import('../../lib/languages') = require('../../lib/languages');
const { TRANSLATE_PARTS_OF_SPEECH, compareOrder, senseId, senseSortKey }: typeof import('../dictionary/translate') = require('../dictionary/translate');
const { meaningId }: typeof import('./types') = require('./types');

type Words = SenseGroup['words'];

/** One sense that lists a pasted word. */
interface Sense {
    lemma: string;
    sense: string;
    entryOrder: number;
    senseOrder: number;
    /** The register tags of the English sense ("slang"). */
    senseTags: string[];
    /** The place of the pasted word in the sense (0 = listed first); 0 for an English list. */
    ownOrder: number;
    source: TranslationWord;
    /** The sense lists a base form of the pasted word, not the pasted word. */
    viaForm: boolean;
    /** That base form is a last choice (lib/lexicon/formKeys.ts, LAST_CHOICE_CASES). */
    lastChoice: boolean;
}

/** One base form of a pasted word, in one part of speech. */
interface FormPair {
    lemmaKey: string;
    partOfSpeech: string;
    rank: number | null;
    lastChoice: boolean;
}

interface Group {
    group: SenseGroup;
    /** The meaning ids of every sense in the group: a hint can name any of them. */
    members: Set<string>;
    /** The first sense lists the pasted word first. */
    firstListed: boolean;
    /** The first sense came through a form. */
    viaForm: boolean;
}

/**
 * The rule that marks a row `check` (PL-15 of .context/features/word-intake.md), in this one place. Both must be
 * true: 2 or more groups list the pasted word first, and the English word of the second one is almost
 * as frequent as the first one's (its rank is less than 2 times the first rank). For an English list
 * the two are the same word, so the frequency part only drops the words with no rank.
 *
 * `groups` are in `translate()` order; `rankOf` answers the English frequency rank of a group.
 */
export function confidenceOf(groups: SenseGroup[], firstListed: Set<string>, rankOf: (group: SenseGroup) => number | undefined): Confidence {
    const [first, second] = groups.filter((group) => firstListed.has(group.id));
    const secondRank = second && rankOf(second);
    if (secondRank === undefined) return 'sure';
    return secondRank < 2 * (rankOf(first) ?? Number.MAX_SAFE_INTEGER) ? 'check' : 'sure';
}

/** The word starts with a lower case letter. */
const startsLowerCase = (text: string): boolean => {
    const first = text.trim().charAt(0);
    return first !== first.toUpperCase();
};

const join = (...parts: string[]): string => parts.join('\u0000');

/** Query 0: the base forms of the pasted words, by the key of the pasted word. */
async function formLemmas(language: LanguageName, keys: string[]): Promise<Map<string, FormPair[]>> {
    const t = lexemeForms;
    const rows = await db
        .select({ formKey: t.formKey, lemmaKey: t.lemmaKey, partOfSpeech: t.partOfSpeech, rank: min(t.frequencyRank), lastChoice: sql<boolean>`bool_and(${t.lastChoice})` })
        .from(t)
        .where(and(eq(t.language, language), inArray(t.formKey, keys), ne(t.lemmaKey, t.formKey)))
        .groupBy(t.formKey, t.lemmaKey, t.partOfSpeech);

    const pairs = new Map<string, FormPair[]>();
    for (const { formKey, ...pair } of rows) {
        const list = pairs.get(formKey);
        if (list) list.push(pair);
        else pairs.set(formKey, [pair]);
    }
    return pairs;
}

/** Query 1: the senses that list the pasted words, for every part of speech at once. */
async function listedSenses(language: LanguageName, keys: string[]) {
    const t = lexemeTranslations;
    const partsOfSpeech = [...TRANSLATE_PARTS_OF_SPEECH];
    const sense = {
        partOfSpeech: t.partOfSpeech, lemma: t.englishLemma, englishKey: t.englishSearchKey,
        entryOrder: t.entryOrder, sense: t.sense, senseOrder: t.senseOrder, senseTags: t.senseTags,
    };
    const order = [asc(t.entryOrder), asc(t.senseOrder), asc(t.englishLemma)];

    // An English list: the pasted word is the entry itself, and each sense has many rows.
    if (language === HUB_LANGUAGE) {
        const rows = await db
            .selectDistinct(sense)
            .from(t)
            .where(and(inArray(t.partOfSpeech, partsOfSpeech), inArray(t.englishSearchKey, keys)))
            .orderBy(...order);
        return rows.map((row) => ({ ...row, key: row.englishKey, word: row.lemma, gender: null, wordOrder: 0 }));
    }
    return db
        .select({ ...sense, key: t.searchKey, word: t.word, gender: t.gender, wordOrder: t.wordOrder })
        .from(t)
        .where(and(eq(t.language, language), inArray(t.partOfSpeech, partsOfSpeech), inArray(t.searchKey, keys)))
        .orderBy(...order, asc(t.wordOrder));
}

/** Query 2: the words of those senses in the target languages, by (part of speech, sense). */
async function targetWords(targetLanguages: LanguageName[], partsOfSpeech: string[], englishKeys: string[]) {
    const t = lexemeTranslations;
    const rows = await db
        .select({
            partOfSpeech: t.partOfSpeech, englishLemma: t.englishLemma, entryOrder: t.entryOrder, senseOrder: t.senseOrder,
            language: t.language, word: t.word, gender: t.gender,
        })
        .from(t)
        .where(and(inArray(t.partOfSpeech, partsOfSpeech), inArray(t.englishSearchKey, englishKeys), inArray(t.language, targetLanguages)))
        .orderBy(asc(t.entryOrder), asc(t.senseOrder), asc(t.wordOrder));

    const bySense = new Map<string, Words>();
    for (const row of rows) {
        const id = join(row.partOfSpeech, senseId(row));
        const words = bySense.get(id) ?? {};
        const list = words[row.language as LanguageName] ?? [];
        list.push(row.gender ? { word: row.word, gender: row.gender } : { word: row.word });
        words[row.language as LanguageName] = list;
        bySense.set(id, words);
    }
    return bySense;
}

/**
 * Query 3: frequency ranks, of the pasted words in the list language (the order of the parts of
 * speech) and of the English words of the senses (the order of the senses and the confidence).
 */
async function frequencyRanks(language: LanguageName, keys: string[], englishKeys: string[]) {
    const own = and(eq(lexemes.language, language), inArray(lexemes.searchKey, keys));
    const rows = await db
        .select({ language: lexemes.language, partOfSpeech: lexemes.partOfSpeech, searchKey: lexemes.searchKey, rank: min(lexemes.frequencyRank) })
        .from(lexemes)
        .where(language === HUB_LANGUAGE ? own : or(own, and(eq(lexemes.language, HUB_LANGUAGE), inArray(lexemes.searchKey, englishKeys))))
        .groupBy(lexemes.language, lexemes.partOfSpeech, lexemes.searchKey);

    const ranks = new Map<string, number>();
    for (const row of rows) if (row.rank !== null) ranks.set(join(row.language, row.partOfSpeech, row.searchKey), row.rank);
    return (of: LanguageName, partOfSpeech: string, key: string) => ranks.get(join(of, partOfSpeech, key));
}

/** A sense joins a group when every target language that both have gives the same first word, and one or more has. */
function sameWords(a: Words, b: Words, targetLanguages: LanguageName[]): boolean {
    const shared = targetLanguages.filter((language) => a[language]?.length && b[language]?.length);
    return shared.length > 0 && shared.every((language) => a[language]?.[0].word === b[language]?.[0].word);
}

/** The groups of one word in one part of speech, from its senses in `translate()` order. */
function groupSenses(
    partOfSpeech: string,
    senses: (Sense & { words: Words })[],
    targetLanguages: LanguageName[],
): Group[] {
    // A sense with no word in any target language gives nothing to choose. It stays only when no sense has one.
    // The senses of the word itself decide this for themselves, so that a form never removes them.
    const hasWords = (sense: { words: Words }) => targetLanguages.some((language) => sense.words[language]?.length);
    const usable = (list: typeof senses) => (list.some(hasWords) ? list.filter(hasWords) : list.slice(0, 1));
    const direct = senses.filter((sense) => !sense.viaForm);
    const kept = direct.length > 0 ? [...usable(direct), ...senses.filter((sense) => sense.viaForm && hasWords(sense))] : usable(senses);
    const groups: Group[] = [];
    const seen = new Set<string>();

    for (const sense of kept) {
        const id = meaningId(partOfSpeech, sense.lemma, sense.sense);
        if (seen.has(id)) continue; // M-2: two senses with one meaning key are one candidate.
        seen.add(id);

        const same = groups.find(({ group }) => sameWords(group.words, sense.words, targetLanguages));
        if (same) {
            same.members.add(id);
            same.group.senseCount += 1;
            continue;
        }
        const words: Words = Object.fromEntries(targetLanguages.map((language) => [language, sense.words[language] ?? []]));
        groups.push({
            group: {
                id, partOfSpeech, lemma: sense.lemma, sense: sense.sense, senseCount: 1, source: sense.source, words,
                ...(words.Estonian && words.Estonian.length === 0 ? { ekilexNeeded: true as const } : {}),
            },
            members: new Set([id]),
            firstListed: sense.ownOrder === 0,
            viaForm: sense.viaForm,
        });
    }
    return groups;
}

export async function resolveItems(language: LanguageName, targetLanguages: LanguageName[], items: IntakeItem[]): Promise<ResolvedItem[]> {
    const ownKeys = [...new Set(items.map((item) => searchKey(item.text)))];
    // An item with `baseForm` is already a base form: it needs no form mapping.
    const mappedKeys = [...new Set(items.filter((item) => !item.baseForm).map((item) => searchKey(item.text)))];
    const formsByKey = mappedKeys.length === 0 ? new Map<string, FormPair[]>() : await formLemmas(language, mappedKeys);
    const keys = [...new Set([...ownKeys, ...[...formsByKey.values()].flat().map((pair) => pair.lemmaKey)])];
    const rows = await listedSenses(language, keys);

    const englishKeys = [...new Set(rows.map((row) => row.englishKey))];
    const [wordsBySense, rankOf] = rows.length === 0
        ? [new Map<string, Words>(), () => undefined]
        : await Promise.all([
            targetWords(targetLanguages, [...new Set(rows.map((row) => row.partOfSpeech))], englishKeys),
            frequencyRanks(language, keys, englishKeys),
        ]);

    const rowsByKey = new Map<string, typeof rows>();
    for (const row of rows) {
        const list = rowsByKey.get(row.key);
        if (list) list.push(row);
        else rowsByKey.set(row.key, [row]);
    }

    /** The parts of speech of one pasted word, best first, each with its groups. */
    const candidatesOf = (text: string, baseForm: boolean) => {
        const key = searchKey(text);
        const forms = baseForm ? [] : formsByKey.get(key) ?? [];
        const listed = [
            ...(rowsByKey.get(key) ?? []).map((row) => ({ row, viaForm: false, lastChoice: false })),
            ...forms.flatMap((pair) => (rowsByKey.get(pair.lemmaKey) ?? [])
                .filter((row) => row.partOfSpeech === pair.partOfSpeech)
                .map((row) => ({ row, viaForm: true, lastChoice: pair.lastChoice }))),
        ];

        const byPartOfSpeech = new Map<string, Map<string, Sense>>();
        for (const { row, viaForm, lastChoice } of listed) {
            const senses = byPartOfSpeech.get(row.partOfSpeech) ?? new Map<string, Sense>();
            const id = senseId({ englishLemma: row.lemma, entryOrder: row.entryOrder, senseOrder: row.senseOrder });
            const known = senses.get(id);
            // The direct rows come first, so a sense that comes both ways stays direct.
            if (!known || (known.viaForm === viaForm && row.wordOrder < known.ownOrder)) {
                senses.set(id, {
                    lemma: row.lemma, sense: row.sense, entryOrder: row.entryOrder, senseOrder: row.senseOrder, senseTags: row.senseTags, ownOrder: row.wordOrder,
                    source: row.gender ? { word: row.word, gender: row.gender } : { word: row.word },
                    viaForm,
                    lastChoice,
                });
            }
            byPartOfSpeech.set(row.partOfSpeech, senses);
        }

        // German writes a noun with a capital, so "schrieb" is not first the noun "Schrieb".
        const nounGoesLast = language === 'German' && startsLowerCase(text)
            && [...byPartOfSpeech].some(([partOfSpeech, senses]) => partOfSpeech !== 'Noun' && [...senses.values()].some((sense) => sense.viaForm && !sense.lastChoice));

        return [...byPartOfSpeech]
            .map(([partOfSpeech, senses]) => {
                const ordered = [...senses]
                    .map(([id, sense]) => ({
                        ...sense,
                        words: {
                            ...wordsBySense.get(join(partOfSpeech, id)),
                            ...(targetLanguages.includes(HUB_LANGUAGE) ? { [HUB_LANGUAGE]: [{ word: sense.lemma }] } : {}),
                        } as Words,
                        // The word itself first; then as translate(): from English, the order is Wiktionary's own.
                        order: [Number(sense.viaForm), Number(sense.lastChoice), ...senseSortKey(
                            sense.senseTags,
                            sense.ownOrder,
                            language === HUB_LANGUAGE ? undefined : rankOf(HUB_LANGUAGE, partOfSpeech, searchKey(sense.lemma)),
                            sense.entryOrder,
                            sense.senseOrder,
                        )],
                    }))
                    .sort((a, b) => compareOrder(a.order, b.order));
                const groups = groupSenses(partOfSpeech, ordered, targetLanguages);
                for (const { group, viaForm } of groups) if (viaForm) group.fromForm = text;

                // A part of speech of the word itself is ordered by the word alone, as without the forms.
                const directSenses = ordered.filter((sense) => !sense.viaForm).length;
                const ranks = [
                    rankOf(language, partOfSpeech, key),
                    ...(directSenses > 0 ? [] : forms.filter((pair) => pair.partOfSpeech === partOfSpeech).map((pair) => pair.rank)),
                ].filter((rank): rank is number => typeof rank === 'number');
                return {
                    partOfSpeech,
                    groups,
                    // The groups that decide "check": the word's own, when it has one.
                    deciding: directSenses > 0 ? groups.filter((g) => !g.viaForm) : groups,
                    // Best first: the word itself, then a base form (then a German noun that the lower case speaks
                    // against), then the more frequent use, more senses and the fixed order.
                    order: [
                        nounGoesLast && partOfSpeech === 'Noun' ? 2 : Number(directSenses === 0),
                        // Then a part of speech that has only last choices.
                        Number(ordered.every((sense) => sense.lastChoice)),
                        Math.min(Number.MAX_SAFE_INTEGER, ...ranks),
                        -(directSenses || ordered.length),
                        (TRANSLATE_PARTS_OF_SPEECH as readonly string[]).indexOf(partOfSpeech),
                    ],
                };
            })
            .sort((a, b) => compareOrder(a.order, b.order));
    };

    return items.map((item) => {
        const candidates = candidatesOf(item.text, item.baseForm === true);
        if (candidates.length === 0) {
            return {
                text: item.text, status: 'not-found', partsOfSpeech: [], partOfSpeech: item.partOfSpeech ?? null,
                groups: [], chosen: null, confidence: 'check', confidenceByPartOfSpeech: {},
            };
        }

        const chosenPart = candidates.find((candidate) => candidate.partOfSpeech === item.partOfSpeech) ?? candidates[0];
        const confidenceByPartOfSpeech: Record<string, Confidence> = Object.fromEntries(candidates.map(({ partOfSpeech, deciding }) => [
            partOfSpeech,
            confidenceOf(
                deciding.map(({ group }) => group),
                new Set(deciding.filter((g) => g.firstListed).map((g) => g.group.id)),
                (group) => rankOf(HUB_LANGUAGE, partOfSpeech, searchKey(group.lemma)),
            ),
        ]));

        let chosen = chosenPart.groups[0];
        if (item.meaning) {
            const hinted = meaningId(chosenPart.partOfSpeech, item.meaning.lemma, item.meaning.sense);
            const found = chosenPart.groups.find((group) => group.members.has(hinted));
            if (found) {
                chosen = found;
                confidenceByPartOfSpeech[chosenPart.partOfSpeech] = 'sure';
            }
        }

        return {
            text: item.text,
            status: 'found',
            partsOfSpeech: candidates.map((candidate) => candidate.partOfSpeech),
            partOfSpeech: chosenPart.partOfSpeech,
            groups: candidates.flatMap((candidate) => candidate.groups.map(({ group }) => group)),
            chosen: chosen.group.id,
            confidence: confidenceByPartOfSpeech[chosenPart.partOfSpeech],
            confidenceByPartOfSpeech,
        };
    });
}
