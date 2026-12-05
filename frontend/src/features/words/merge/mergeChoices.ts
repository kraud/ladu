/**
 * The logic of the merge screen (.context/features/word-intake.md, DM-14): its rows,
 * the default choices, what a merge deletes, and the request. Pure; no React.
 *
 * The screen speaks of the **kept** word (the older one, it stays) and the **merged** word (it goes
 * into the kept one). The server speaks of `a` and `b`, the order of the request.
 */
import { UI_LANGUAGES } from '@/lib/language';
import { initialOrder } from '../review/languageOrder';
import { accountLanguageOrder } from '../review/search';
import type { MergePreview, MergeWordBE, MergeWordsBody, TranslationBE } from '../types';
import type { Lang } from '@/ts/enums';

export type MergeSide = 'kept' | 'merged';
export type LanguageChoice = MergeSide | 'drop';
export type ClueChoice = MergeSide | 'none';

/** What the user changed. A row with no entry has its default. */
export interface MergeChoices {
    languages: Partial<Record<Lang, LanguageChoice>>;
    clue?: ClueChoice;
    origin?: MergeSide;
}

export interface MergeRowData {
    language: Lang;
    kept?: TranslationBE;
    merged?: TranslationBE;
    choice: LanguageChoice;
}

/** One thing that the merge removes. */
export type Deletion =
    | { kind: 'translation'; from: MergeSide; translation: TranslationBE; hasHistory: boolean }
    | { kind: 'clue'; from: MergeSide; clue: string }
    | { kind: 'origin'; from: MergeSide; creator: string | null };

export interface MergePlan {
    kept: MergeWordBE;
    merged: MergeWordBE;
    /** The languages of either word: the account's languages first. */
    rows: MergeRowData[];
    /** Set only when both words have a clue and the clues differ. */
    clueChoice?: ClueChoice;
    /** Set only when both words are clones. */
    originChoice?: MergeSide;
    deletions: Deletion[];
    /** 2 or more languages stay. */
    canMerge: boolean;
    /** A deleted translation has practice history of this user. */
    losesHistory: boolean;
    body: MergeWordsBody;
}

/**
 * The choices of the screen for choices that came as a request: `a` and `b` are the sides of the request.
 * Used when a merge from the queue is opened again with what the user saved.
 */
export function choicesFromRequest(
    preview: MergePreview,
    saved: { languages: Partial<Record<Lang, 'a' | 'b' | 'drop'>>; clue?: 'a' | 'b' | 'none'; origin?: 'a' | 'b' },
): MergeChoices {
    const side = (value: 'a' | 'b'): MergeSide => ((value === 'a') === (preview.words.a.id === preview.keptId) ? 'kept' : 'merged');
    return {
        languages: Object.fromEntries(
            Object.entries(saved.languages).map(([language, value]) => [language, value === 'drop' ? 'drop' : side(value!)]),
        ),
        ...(saved.clue && { clue: saved.clue === 'none' ? 'none' : side(saved.clue) }),
        ...(saved.origin && { origin: side(saved.origin) }),
    };
}

const SIDES: readonly MergeSide[] = ['kept', 'merged'];
const MIN_LANGUAGES = 2;

export function planMerge(preview: MergePreview, choices: MergeChoices, userLanguages: readonly string[]): MergePlan {
    const { a, b } = preview.words;
    const keptIsA = a.id === preview.keptId;
    const words: Record<MergeSide, MergeWordBE> = keptIsA ? { kept: a, merged: b } : { kept: b, merged: a };
    const serverSide: Record<MergeSide, 'a' | 'b'> = keptIsA ? { kept: 'a', merged: 'b' } : { kept: 'b', merged: 'a' };

    const order = initialOrder(accountLanguageOrder(userLanguages), UI_LANGUAGES.map((language) => language.key));
    const rows: MergeRowData[] = order.flatMap((key) => {
        const language = UI_LANGUAGES.find((entry) => entry.key === key)!.label as Lang;
        const kept = words.kept.translations.find((t) => t.language === language);
        const merged = words.merged.translations.find((t) => t.language === language);
        if (!kept && !merged) return [];
        const sides = { kept, merged };
        const chosen = choices.languages[language];
        // A choice for a translation that is gone (the preview was read again) falls back to the default.
        const choice = chosen && (chosen === 'drop' || sides[chosen]) ? chosen : kept ? 'kept' : 'merged';
        return [{ language, kept, merged, choice }];
    });

    const clueOf = (side: MergeSide) => words[side].clue?.trim() ?? '';
    const clueChoice =
        clueOf('kept') && clueOf('merged') && clueOf('kept') !== clueOf('merged') ? (choices.clue ?? 'kept') : undefined;
    const originChoice = words.kept.origin && words.merged.origin ? (choices.origin ?? 'kept') : undefined;

    const deletions: Deletion[] = rows.flatMap((row) =>
        SIDES.flatMap((side): Deletion[] => {
            const translation = row[side];
            if (!translation || row.choice === side) return [];
            return [{ kind: 'translation', from: side, translation, hasHistory: !!words[side].practice[translation.id] }];
        }),
    );
    for (const side of SIDES) {
        if (clueChoice && clueChoice !== side) deletions.push({ kind: 'clue', from: side, clue: clueOf(side) });
        const origin = words[side].origin;
        if (originChoice && originChoice !== side && origin) {
            deletions.push({ kind: 'origin', from: side, creator: origin.originalCreatorName });
        }
    }

    return {
        ...words,
        rows,
        clueChoice,
        originChoice,
        deletions,
        canMerge: rows.filter((row) => row.choice !== 'drop').length >= MIN_LANGUAGES,
        losesHistory: deletions.some((deletion) => deletion.kind === 'translation' && deletion.hasHistory),
        body: {
            a: a.id,
            b: b.id,
            languages: Object.fromEntries(
                rows.map((row) => [row.language, row.choice === 'drop' ? 'drop' : serverSide[row.choice]]),
            ),
            ...(clueChoice && { clue: clueChoice === 'none' ? 'none' : serverSide[clueChoice] }),
            ...(originChoice && { origin: serverSide[originChoice] }),
        },
    };
}

export type LanguageSide = 'a' | 'b' | 'drop';

/** For each language of either word, the side of "Use mine" or "Use new"/"Use tag's": the preferred word when it has the language. */
export function sidesOfPreference(
    prefer: 'mine' | 'tag',
    aLanguages: Iterable<string>,
    bLanguages: Iterable<string>,
): Record<string, 'a' | 'b'> {
    const [a, b] = [new Set(aLanguages), new Set(bLanguages)];
    const preferred = prefer === 'mine' ? 'a' : 'b';
    const [first, other] = preferred === 'a' ? [a, 'b' as const] : [b, 'a' as const];
    return Object.fromEntries([...new Set([...a, ...b])].map((language) => [language, first.has(language) ? preferred : other]));
}
