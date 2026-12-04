/**
 * Word intake, "drafts": for the chosen meaning of each row, the forms in each language (the lookup
 * chain of "Start from a word"), the problems that stop a save (lib/wordRules.ts) and the user's own
 * words that the row duplicates (the matcher, once for the whole batch). Reads only.
 */

import type { DraftPick, DraftTranslation } from '../dictionary/draft';
import type { MeaningKey } from '../dictionary/meaning';
import type { MatchResponse } from '../words/matcher';

const { db }: typeof import('../../src/db') = require('../../src/db');
const { mapLimit }: typeof import('../../lib/mapLimit') = require('../../lib/mapLimit');
const { translationProblems, MIN_TRANSLATIONS }: typeof import('../../lib/wordRules') = require('../../lib/wordRules');
const { draft }: typeof import('../dictionary/draft') = require('../dictionary/draft');
const { draftMeanings, meaningOf }: typeof import('../dictionary/meaning') = require('../dictionary/meaning');
const { ekilexEstonian }: typeof import('../dictionary/translate') = require('../dictionary/translate');
const { findMatches, toMatchResponse, MAX_MATCHES }: typeof import('../words/matcher') = require('../words/matcher');

/** Rows looked up at the same time. A row has up to one lookup per language, so at most 20 lookups run. */
export const DRAFT_CONCURRENCY = 4;

export interface DraftRequestItem {
    partOfSpeech: string;
    meaning?: MeaningKey;
    picks: DraftPick[];
    /** The dictionary has no Estonian word for the meaning: ask Ekilex for one first. */
    ekilexFor?: 'Estonian';
}

export interface DraftedItem {
    translations: DraftTranslation[];
    /** What stops a save, by language; `_word` for a problem of the whole word. */
    problems: Record<string, string[]>;
    complete: boolean;
    matches: MatchResponse[];
}

/** The forms of one row. Ekilex down: an Estonian translation with `error`. Ekilex with no word: no Estonian. */
async function lookUp({ partOfSpeech, meaning, picks, ekilexFor }: DraftRequestItem): Promise<DraftTranslation[]> {
    if (!ekilexFor || !meaning) return draft(partOfSpeech, picks);

    const answer = await ekilexEstonian(meaning.lemma, 'English', partOfSpeech);
    if ('unavailable' in answer) {
        return [...(await draft(partOfSpeech, picks)), { language: ekilexFor, word: '', status: 'error', cases: [] }];
    }
    const [estonian] = answer.estonian;
    return draft(partOfSpeech, estonian ? [...picks, { language: ekilexFor, word: estonian.word }] : picks);
}

function problemsOf(partOfSpeech: string, translations: DraftTranslation[]): Record<string, string[]> {
    const problems: Record<string, string[]> = {};
    for (const { language, status, cases } of translations) {
        const found = status === 'error' ? ['lookup failed']
            : status === 'not-found' ? ['not found']
            : translationProblems(partOfSpeech, { language, cases });
        if (found.length > 0) problems[language] = found;
    }
    if (translations.length < MIN_TRANSLATIONS) problems._word = ['Please add 2 or more translations'];
    return problems;
}

export async function buildDrafts(userId: string, items: DraftRequestItem[]): Promise<DraftedItem[]> {
    const lookedUp = await mapLimit(items, DRAFT_CONCURRENCY, lookUp);

    // A translation with no forms says nothing about the meaning or about a duplicate.
    const rows = items.map((item, index) => ({
        partOfSpeech: item.partOfSpeech,
        picked: item.meaning,
        translations: lookedUp[index].filter(({ cases }) => cases.length > 0),
    }));
    const meanings = await draftMeanings(db, rows);

    const comparable = rows.flatMap((row, index) => (row.translations.length > 0 ? [{ index, row }] : []));
    const matched = await findMatches(db, userId, comparable.map(({ index, row }) => ({
        partOfSpeech: row.partOfSpeech,
        translations: row.translations,
        meaning: meaningOf(meanings[index]),
    })));
    const matchesOf = new Map(comparable.map(({ index }, i) => [index, matched[i].matches]));

    return items.map((item, index) => {
        const translations = lookedUp[index];
        const problems = problemsOf(item.partOfSpeech, translations);
        return {
            translations,
            problems,
            complete: Object.keys(problems).length === 0,
            matches: (matchesOf.get(index) ?? []).slice(0, MAX_MATCHES).map(toMatchResponse),
        };
    });
}
