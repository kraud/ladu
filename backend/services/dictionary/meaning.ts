/**
 * The meaning of a Word: which dictionary sense it is
 * (.context/features/autocomplete.md §6). The one inference of the app (decision M-4): every
 * path that stores or checks a meaning key calls this file.
 *
 * The key is (part of speech, English entry word, Wiktionary sense label). The entry and sense
 * orders are position hints only: a lexicon rebuild can change them.
 *
 * Inference: take the base form of each translation (lib/baseForms.ts) and find the senses of
 * `lexeme_translations` that list it. The sense that matches the most languages wins. When senses
 * tie, the main sense (first in dictionary order) is taken, with the status `inferred_tie`.
 * English is only the hub of the dictionary data: its word counts as one language, like the others.
 */

const { and, asc, eq, inArray }: typeof import('drizzle-orm') = require('drizzle-orm');
const { lexemeTranslations }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { searchKey }: typeof import('../../lib/lexicon/searchKey') = require('../../lib/lexicon/searchKey');
const { baseFormsOf }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');
const { HUB_LANGUAGE }: typeof import('../../lib/languages') = require('../../lib/languages');

/** The database or an open transaction: a caller inside a transaction passes its `tx`. */
export type MeaningExecutor = Db | Parameters<Parameters<Db['transaction']>[0]>[0];
type Db = typeof import('../../src/db').db;

export type MeaningStatus = 'chosen' | 'inferred' | 'inferred_tie';
export interface MeaningKey {
    lemma: string;
    sense: string;
}
export interface SenseRef extends MeaningKey {
    entryOrder: number;
    senseOrder: number;
}
export interface InferredMeaning extends SenseRef {
    status: 'inferred' | 'inferred_tie';
    /** Every sense with the top count, in dictionary order; the first is the result. */
    winners: SenseRef[];
}
export interface MeaningTranslation {
    language: string;
    cases: { caseName: string; word: string }[];
}
export interface MeaningInput {
    partOfSpeech: string;
    translations: MeaningTranslation[];
}

/** Words looked up in one round, so a query stays far below the Postgres limit of bind parameters. */
const CHUNK_SIZE = 500;

const compare = <T extends string | number>(a: T, b: T): number => (a < b ? -1 : a > b ? 1 : 0);

/** Dictionary order; the lemma and the label only make the order of different English words stable. */
const bySenseOrder = (a: SenseRef, b: SenseRef): number =>
    compare(a.entryOrder, b.entryOrder) || compare(a.senseOrder, b.senseOrder) || compare(a.lemma, b.lemma) || compare(a.sense, b.sense);

const senseId = (sense: SenseRef): string => `${sense.lemma}\u0000${sense.entryOrder}\u0000${sense.senseOrder}`;
const formId = (language: string, key: string): string => `${language}\u0000${key}`;

/** Language → the search keys of the word's base form in that language. */
export function searchKeysOf({ partOfSpeech, translations }: MeaningInput): [language: string, keys: string[]][] {
    return translations.flatMap(({ language, cases }) => {
        const keys = baseFormsOf(partOfSpeech, language, cases).map(searchKey);
        return keys.length > 0 ? [[language, keys] as [string, string[]]] : [];
    });
}

/**
 * True when two states of a word have the same base forms in the same languages: nothing that the
 * inference reads has changed. Capital letters do not count, as in the dictionary search.
 */
export function sameBaseForms(a: MeaningInput, b: MeaningInput): boolean {
    const signature = (input: MeaningInput) =>
        JSON.stringify([input.partOfSpeech, searchKeysOf(input).sort(([first], [second]) => compare(first, second))]);
    return signature(a) === signature(b);
}

/** The senses that list any of the forms: `formId(language, search key)` → senses. Two queries. */
async function sensesByForm(executor: MeaningExecutor, partOfSpeech: string, forms: [string, string[]][]): Promise<Map<string, SenseRef[]>> {
    const t = lexemeTranslations;
    const found = new Map<string, SenseRef[]>();
    const add = (id: string, sense: SenseRef) => {
        const list = found.get(id);
        if (list) list.push(sense);
        else found.set(id, [sense]);
    };
    const columns = { lemma: t.englishLemma, sense: t.sense, entryOrder: t.entryOrder, senseOrder: t.senseOrder };

    const hubKeys = [...new Set(forms.filter(([language]) => language === HUB_LANGUAGE).flatMap(([, keys]) => keys))];
    if (hubKeys.length > 0) {
        const rows = await executor
            .selectDistinct({ ...columns, key: t.englishSearchKey })
            .from(t)
            .where(and(eq(t.partOfSpeech, partOfSpeech), inArray(t.englishSearchKey, hubKeys)));
        for (const { key, ...sense } of rows) add(formId(HUB_LANGUAGE, key), sense);
    }

    const others = forms.filter(([language]) => language !== HUB_LANGUAGE);
    if (others.length > 0) {
        const rows = await executor
            .select({ ...columns, language: t.language, key: t.searchKey })
            .from(t)
            .where(and(
                eq(t.partOfSpeech, partOfSpeech),
                inArray(t.language, [...new Set(others.map(([language]) => language))]),
                inArray(t.searchKey, [...new Set(others.flatMap(([, keys]) => keys))]),
            ));
        for (const { language, key, ...sense } of rows) add(formId(language, key), sense);
    }
    return found;
}

/** The winners among the senses that list the word's forms, or null when no sense lists any. */
function rank(forms: [string, string[]][], found: Map<string, SenseRef[]>): InferredMeaning | null {
    const candidates = new Map<string, { sense: SenseRef; languages: Set<string> }>();
    for (const [language, keys] of forms) {
        for (const sense of keys.flatMap((key) => found.get(formId(language, key)) ?? [])) {
            const id = senseId(sense);
            const candidate = candidates.get(id) ?? { sense, languages: new Set<string>() };
            candidate.languages.add(language);
            candidates.set(id, candidate);
        }
    }
    const all = [...candidates.values()];
    const top = all.reduce((max, candidate) => Math.max(max, candidate.languages.size), 0);
    const winners = all.filter((candidate) => candidate.languages.size === top).map((candidate) => candidate.sense).sort(bySenseOrder);
    if (winners.length === 0) return null;
    return { ...winners[0], status: winners.length === 1 ? 'inferred' : 'inferred_tie', winners };
}

/** The meaning of many words, in the order of `items`: two queries per part of speech and chunk. */
export async function inferMeanings(executor: MeaningExecutor, items: MeaningInput[]): Promise<(InferredMeaning | null)[]> {
    const results: (InferredMeaning | null)[] = items.map(() => null);
    const groups = new Map<string, { index: number; forms: [string, string[]][] }[]>();
    items.forEach((item, index) => {
        const group = groups.get(item.partOfSpeech) ?? [];
        group.push({ index, forms: searchKeysOf(item) });
        groups.set(item.partOfSpeech, group);
    });

    for (const [partOfSpeech, group] of groups) {
        for (let start = 0; start < group.length; start += CHUNK_SIZE) {
            const chunk = group.slice(start, start + CHUNK_SIZE);
            const found = await sensesByForm(executor, partOfSpeech, chunk.flatMap((entry) => entry.forms));
            for (const { index, forms } of chunk) results[index] = rank(forms, found);
        }
    }
    return results;
}

export async function inferMeaning(
    executor: MeaningExecutor,
    partOfSpeech: string,
    translations: MeaningTranslation[],
): Promise<InferredMeaning | null> {
    const [result] = await inferMeanings(executor, [{ partOfSpeech, translations }]);
    return result;
}

/** A given key fits a word when it is one of the winners of its inference (decision M-6). */
export function fitsMeaning(result: InferredMeaning | null, key: MeaningKey): boolean {
    return result?.winners.some((winner) => winner.lemma === key.lemma && winner.sense === key.sense) ?? false;
}

/** The dictionary sense of a key, with its position hints; null when the dictionary has no such sense. */
export async function findSense(executor: MeaningExecutor, partOfSpeech: string, key: MeaningKey): Promise<SenseRef | null> {
    const t = lexemeTranslations;
    const [row] = await executor
        .select({ lemma: t.englishLemma, sense: t.sense, entryOrder: t.entryOrder, senseOrder: t.senseOrder })
        .from(t)
        .where(and(
            eq(t.partOfSpeech, partOfSpeech),
            eq(t.englishSearchKey, searchKey(key.lemma)),
            eq(t.englishLemma, key.lemma),
            eq(t.sense, key.sense),
        ))
        .orderBy(asc(t.entryOrder), asc(t.senseOrder))
        .limit(1);
    return row ?? null;
}

/** A sense by its place in the dictionary, as the onboarding pool names it. */
export interface SensePosition {
    partOfSpeech: string;
    lemma: string;
    entryOrder: number;
    senseOrder: number;
}

const positionId = (p: SensePosition): string => `${p.partOfSpeech}\u0000${p.lemma}\u0000${p.entryOrder}\u0000${p.senseOrder}`;

/** The senses at the given places, in the order of `positions`; null where the dictionary has none. One query. */
export async function findSensesAt(executor: MeaningExecutor, positions: SensePosition[]): Promise<(SenseRef | null)[]> {
    if (positions.length === 0) return [];
    const t = lexemeTranslations;
    const rows = await executor
        .selectDistinct({
            partOfSpeech: t.partOfSpeech, lemma: t.englishLemma, sense: t.sense, entryOrder: t.entryOrder, senseOrder: t.senseOrder,
        })
        .from(t)
        .where(and(
            inArray(t.partOfSpeech, [...new Set(positions.map((p) => p.partOfSpeech))]),
            inArray(t.englishSearchKey, [...new Set(positions.map((p) => searchKey(p.lemma)))]),
        ));
    const byPosition = new Map(rows.map(({ partOfSpeech, ...sense }) => [positionId({ partOfSpeech, ...sense }), sense]));
    return positions.map((position) => byPosition.get(positionId(position)) ?? null);
}

/** True when a request value has the shape of a picked sense. The dictionary is not asked. */
export function isPickedMeaning(value: unknown): value is MeaningKey {
    const key = value as Partial<MeaningKey> | null | undefined;
    return typeof key?.lemma === 'string' && key.lemma !== '' && typeof key.sense === 'string';
}

export interface UnsavedWord {
    partOfSpeech: string;
    translations: { language: string; cases?: MeaningTranslation['cases'] }[];
    picked?: MeaningKey;
}

/**
 * The meanings of words that are not saved yet (.context/features/autocomplete.md §6, M-7), in the order of
 * `drafts`: one inference for all of them. The word save, the word matcher and word intake call it, so a
 * duplicate note never promises a key that the save will not store.
 *
 * A sense that the client picked is kept as `chosen` only when the dictionary has it and it fits the
 * translations: the pick can be stale (a lexicon reload) or the user can have changed the words after
 * it. Else the inference decides.
 */
export async function draftMeanings(executor: MeaningExecutor, drafts: UnsavedWord[]) {
    const inferred = await inferMeanings(executor, drafts.map(({ partOfSpeech, translations }) => ({
        partOfSpeech,
        translations: translations.map((t) => ({ language: t.language, cases: t.cases ?? [] })),
    })));
    const meanings: ReturnType<typeof meaningColumns>[] = [];
    // One at a time: the executor can be a transaction, which has one connection.
    for (const [index, { partOfSpeech, picked }] of drafts.entries()) {
        const sense = picked && fitsMeaning(inferred[index], picked) ? await findSense(executor, partOfSpeech, picked) : null;
        meanings.push(meaningColumns(sense ? { ...sense, status: 'chosen' } : inferred[index]));
    }
    return meanings;
}

/** `draftMeanings` for one word. */
export async function draftMeaning(
    executor: MeaningExecutor,
    partOfSpeech: string,
    translations: UnsavedWord['translations'],
    picked?: MeaningKey,
) {
    const [meaning] = await draftMeanings(executor, [{ partOfSpeech, translations, picked }]);
    return meaning;
}

/** The `words` columns of a meaning; all null for no meaning. `meaningLocked` is not touched. */
export function meaningColumns(value: (SenseRef & { status: MeaningStatus }) | null) {
    return {
        meaningLemma: value?.lemma ?? null,
        meaningSense: value?.sense ?? null,
        meaningEntryOrder: value?.entryOrder ?? null,
        meaningSenseOrder: value?.senseOrder ?? null,
        meaningStatus: value?.status ?? null,
    };
}

/** The meaning a word row holds, as the API sends it; null when the row has no key. */
export function meaningOf(row: {
    meaningLemma?: string | null;
    meaningSense?: string | null;
    meaningStatus?: string | null;
}): (MeaningKey & { status: MeaningStatus }) | null {
    // `== null` also covers a row built without the columns.
    if (row.meaningLemma == null || row.meaningSense == null || row.meaningStatus == null) return null;
    return { lemma: row.meaningLemma, sense: row.meaningSense, status: row.meaningStatus as MeaningStatus };
}
