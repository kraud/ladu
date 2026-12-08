/**
 * Word intake, "extract": the words of a pasted text, grouped by base form, and the place of each word
 * (contract in ./types.ts).
 * It splits the text, finds the base forms of all its words in one query on `lexeme_forms`, and
 * puts each row in a group: common (a stop word), not-found, owned (the user has the word; the
 * step 1 matcher decides) or new. It chooses no meanings and stores nothing. The browser sends the
 * words that the user keeps to `resolve`, with `baseForm: true`.
 */

import type { LanguageName } from '../../lib/languages';
import type { MatchDraft, MatchResponse } from '../words/matcher';
import type { ExtractAnswer, ExtractCandidate, ExtractGroup, ExtractRow } from './types';

const { and, eq, inArray, min, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
const { db }: typeof import('../../src/db') = require('../../src/db');
const { lexemeForms }: typeof import('../../src/db/schema') = require('../../src/db/schema');
const { splitText, contextOf }: typeof import('../../lib/lexicon/splitText') = require('../../lib/lexicon/splitText');
const { isStopWord }: typeof import('../../lib/lexicon/stopwords') = require('../../lib/lexicon/stopwords');
const { BASE_FORM_CASES }: typeof import('../../lib/baseForms') = require('../../lib/baseForms');
const { findMatches, toMatchResponse }: typeof import('../words/matcher') = require('../words/matcher');

/** A base form of one form key, before the owned check. */
interface Base {
    lemmaKey: string;
    lemma: string;
    partsOfSpeech: Set<string>;
    rank: number | null;
    /** This base form goes after the others (lib/lexicon/formKeys.ts, LAST_CHOICE_CASES). */
    lastChoice: boolean;
}

/** The base forms of each form key: one query for the whole text. */
async function baseFormsOf(language: LanguageName, keys: string[]): Promise<Map<string, Base[]>> {
    const t = lexemeForms;
    const rows = await db
        .select({ formKey: t.formKey, lemmaKey: t.lemmaKey, lemma: t.lemma, partOfSpeech: t.partOfSpeech, rank: min(t.frequencyRank), lastChoice: sql<boolean>`bool_and(${t.lastChoice})` })
        .from(t)
        .where(and(eq(t.language, language), inArray(t.formKey, keys)))
        .groupBy(t.formKey, t.lemmaKey, t.lemma, t.partOfSpeech);

    const byKey = new Map<string, Map<string, Base>>();
    for (const row of rows) {
        const bases = byKey.get(row.formKey) ?? new Map<string, Base>();
        const base = bases.get(row.lemmaKey);
        if (!base) {
            bases.set(row.lemmaKey, { lemmaKey: row.lemmaKey, lemma: row.lemma, partsOfSpeech: new Set([row.partOfSpeech]), rank: row.rank, lastChoice: row.lastChoice });
        } else {
            base.partsOfSpeech.add(row.partOfSpeech);
            base.lastChoice &&= row.lastChoice;
            // The spelling of the best rank stands for the base form.
            if (row.rank !== null && (base.rank === null || row.rank < base.rank)) {
                base.rank = row.rank;
                base.lemma = row.lemma;
            }
        }
        byKey.set(row.formKey, bases);
    }
    return new Map([...byKey].map(([key, bases]) => [
        key,
        [...bases.values()].sort((a, b) => Number(a.lastChoice) - Number(b.lastChoice)
            || (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.lemma.localeCompare(b.lemma)),
    ]));
}

/** The user's word of each base form that they have. One draft for each part of speech, one matcher call. */
async function ownedBases(userId: string, language: LanguageName, bases: Base[]): Promise<Map<string, MatchResponse['word']>> {
    const drafts: MatchDraft[] = [];
    const owners: string[] = [];
    for (const base of bases) {
        for (const partOfSpeech of base.partsOfSpeech) {
            const caseName = BASE_FORM_CASES[partOfSpeech]?.[language]?.[0];
            if (!caseName) continue;
            drafts.push({ partOfSpeech, translations: [{ language, cases: [{ caseName, word: base.lemma }] }], meaning: null });
            owners.push(base.lemmaKey);
        }
    }
    if (drafts.length === 0) return new Map();
    const results = await findMatches(db, userId, drafts);
    const owned = new Map<string, MatchResponse['word']>();
    results.forEach(({ matches }, index) => {
        if (matches[0] && !owned.has(owners[index])) owned.set(owners[index], toMatchResponse(matches[0]).word);
    });
    return owned;
}

export async function extractWords(userId: string, language: LanguageName, text: string): Promise<ExtractAnswer> {
    const split = splitText(language, text);
    if (split.tokens.length === 0) return { rows: [], tokens: [] };

    // The different keys of the text, in text order: the first spelling, the count and the first place.
    const seen = new Map<string, { form: string; count: number; first: (typeof split.tokens)[number] }>();
    for (const token of split.tokens) {
        const known = seen.get(token.key);
        if (known) known.count += 1;
        else seen.set(token.key, { form: token.form, count: 1, first: token });
    }

    const basesByKey = await baseFormsOf(language, [...seen.keys()]);

    interface Draft { id: string; keys: string[]; bases: Base[] }
    const rows = new Map<string, Draft>();
    for (const key of seen.keys()) {
        const bases = basesByKey.get(key) ?? [];
        const id = bases.length === 1 ? `lemma:${bases[0].lemmaKey}` : `form:${key}`;
        const row = rows.get(id);
        if (row) row.keys.push(key);
        else rows.set(id, { id, keys: [key], bases });
    }

    const isCommon = ({ keys, bases }: Draft) =>
        keys.every((key) => isStopWord(language, key)) || (bases.length > 0 && bases.every((base) => isStopWord(language, base.lemmaKey)));
    const toCheck = [...rows.values()].filter((row) => row.bases.length > 0 && !isCommon(row));
    const owned = await ownedBases(userId, language, toCheck.flatMap((row) => row.bases));

    const result = [...rows.values()].map((row): ExtractRow => {
        const places = row.keys.map((key) => seen.get(key)!);
        const first = places.reduce((best, place) => (place.first.index < best.first.index ? place : best)).first;
        const candidates: ExtractCandidate[] = row.bases.map((base) => {
            // A row of one base form joins several forms: keep what all of them can be.
            const perForm = row.keys.map((key) => basesByKey.get(key)!.find((other) => other.lemmaKey === base.lemmaKey)!.partsOfSpeech);
            return {
                lemma: base.lemma,
                partsOfSpeech: [...base.partsOfSpeech],
                formPartsOfSpeech: [...base.partsOfSpeech].filter((partOfSpeech) => perForm.every((parts) => parts.has(partOfSpeech))),
                rank: base.rank,
                owned: owned.has(base.lemmaKey),
                ...(owned.has(base.lemmaKey) ? { own: owned.get(base.lemmaKey) } : {}),
            };
        });
        let group: ExtractGroup = 'new';
        if (isCommon(row)) group = 'common';
        else if (candidates.length === 0) group = 'not-found';
        else if (candidates[0].owned) group = 'owned';
        return {
            id: row.id,
            forms: places.sort((a, b) => a.first.index - b.first.index).map((place) => place.form),
            count: places.reduce((sum, place) => sum + place.count, 0),
            firstIndex: first.index,
            context: contextOf(text, split, first),
            candidates,
            group,
        };
    });
    // The place of every word, with the row that owns its key.
    const rowOfKey = new Map<string, string>();
    for (const row of rows.values()) for (const key of row.keys) rowOfKey.set(key, row.id);
    const tokens = split.tokens.map((token) => ({
        start: token.index,
        end: token.index + token.form.length,
        rowId: rowOfKey.get(token.key)!,
    }));
    return { rows: result.sort((a, b) => a.firstIndex - b.firstIndex), tokens };
}
