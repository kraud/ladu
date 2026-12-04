/**
 * The choices of the clone review page (`pages/CloneReviewPage.tsx`; .context/features/word-intake.md,
 * FC-13 and FC-14). Pure. The page keeps only the choices that the user made: a row with no choice has
 * the default, and the request carries no default (the server has the same one). A "Merge" row also
 * needs its merge ("Use mine", "Use tag's" or the merge screen) before the clone; one own word takes one
 * merge only.
 */
import { sidesOfPreference, type LanguageSide } from '@/features/words/merge/queueDecision';
import type { Lang } from '@/ts/enums';
import type { CloneChoice, ClonePreview, ClonePreviewMatch, CloneTagBody, ManualCloneMerge, TagVisibility } from './types';

export const CLONE_CHOICES: readonly CloneChoice[] = ['skip', 'clone', 'merge'];

/** The choices that the user made, by tag word id. */
export type CloneChoices = Record<string, CloneChoice>;

/** The merge of one "Merge" row, with the own word that the card showed. */
export type CardMerge = { ownWordId: string } & (
    | { kind: 'mine' | 'tag' }
    /** The choices of the merge screen, and how many translations with practice history they delete. */
    | { kind: 'manual'; merge: ManualCloneMerge; historyLost: number }
);

/** The merges that the user chose, by tag word id. */
export type CloneMerges = Record<string, CardMerge>;

/** Skip a duplicate; clone a weak match, which is a possible duplicate only. */
export const defaultChoice = ({ strength }: ClonePreviewMatch): CloneChoice => (strength === 'weak' ? 'clone' : 'skip');

export const choiceOf = (match: ClonePreviewMatch, choices: CloneChoices): CloneChoice =>
    choices[match.word.id] ?? defaultChoice(match);

/** The merge of a row; none when it was made for another own word. */
export const mergeOf = (match: ClonePreviewMatch, merges: CloneMerges): CardMerge | undefined => {
    const merge = merges[match.word.id];
    return merge?.ownWordId === match.ownWord.id ? merge : undefined;
};

/** Another row merges into the same own word. */
export const mergeTaken = (matches: ClonePreviewMatch[], choices: CloneChoices, match: ClonePreviewMatch): boolean =>
    matches.some(
        (other) => other !== match && other.ownWord.id === match.ownWord.id && choiceOf(other, choices) === 'merge',
    );

/** A copy whose part of speech the user changed cannot be merged. */
const samePartOfSpeech = ({ word, ownWord }: ClonePreviewMatch) => word.partOfSpeech === ownWord.partOfSpeech;

export const mergeDisabled = (matches: ClonePreviewMatch[], choices: CloneChoices, match: ClonePreviewMatch): boolean =>
    !samePartOfSpeech(match) || (choiceOf(match, choices) !== 'merge' && mergeTaken(matches, choices, match));

/** "Set all to". "Merge" takes one row for each own word; a row that cannot merge keeps its choice. */
export function setAll(matches: ClonePreviewMatch[], choice: CloneChoice, choices: CloneChoices = {}): CloneChoices {
    if (choice !== 'merge') return Object.fromEntries(matches.map(({ word }) => [word.id, choice]));
    // The rows that merge now keep their own word.
    const taken = new Set(matches.filter((m) => choiceOf(m, choices) === 'merge').map((m) => m.ownWord.id));
    const next = { ...choices };
    for (const match of matches) {
        if (taken.has(match.ownWord.id) || !samePartOfSpeech(match)) continue;
        taken.add(match.ownWord.id);
        next[match.word.id] = 'merge';
    }
    return next;
}

/** "Set all to Merge" with "My version" or "Tag's version". A manual merge stays. */
export function preferAll(matches: ClonePreviewMatch[], choices: CloneChoices, merges: CloneMerges, prefer: 'mine' | 'tag') {
    const nextChoices = setAll(matches, 'merge', choices);
    const nextMerges = { ...merges };
    for (const match of matches) {
        if (choiceOf(match, nextChoices) !== 'merge' || mergeOf(match, merges)?.kind === 'manual') continue;
        nextMerges[match.word.id] = { ownWordId: match.ownWord.id, kind: prefer };
    }
    return { choices: nextChoices, merges: nextMerges };
}

/** The side of each language in the result of a merge (`a`: the own word), for the result row of a card. */
export function mergeSides(match: ClonePreviewMatch, merge: CardMerge): Partial<Record<Lang, LanguageSide>> {
    if (merge.kind === 'manual') return merge.merge.languages;
    return sidesOfPreference(merge.kind, Object.keys(match.ownWord.forms), Object.keys(match.word.forms)) as Partial<
        Record<Lang, LanguageSide>
    >;
}

/** A "Merge" row with no merge yet: the clone waits for it. */
export const hasOpenMerge = (matches: ClonePreviewMatch[], choices: CloneChoices, merges: CloneMerges): boolean =>
    matches.some((match) => choiceOf(match, choices) === 'merge' && !mergeOf(match, merges));

/** The translations with practice history that the merges delete. */
export function historyLost(matches: ClonePreviewMatch[], choices: CloneChoices, merges: CloneMerges): number {
    return matches.reduce((sum, match) => {
        const merge = choiceOf(match, choices) === 'merge' ? mergeOf(match, merges) : undefined;
        if (!merge) return sum;
        return sum + (merge.kind === 'manual' ? merge.historyLost : match.historyLost[merge.kind]);
    }, 0);
}

/**
 * `copyCount`: the words that the clone copies (a merged word is copied, then merged). `linkCount`: the
 * own words that can join the new tag, those of the skipped rows, each one time.
 */
export function cloneCounts({ wordCount, matches }: ClonePreview, choices: CloneChoices) {
    const skipped = matches.filter((match) => choiceOf(match, choices) === 'skip');
    return {
        copyCount: wordCount - skipped.length,
        linkCount: new Set(skipped.map(({ ownWord }) => ownWord.id)).size,
    };
}

export interface CloneReviewForm {
    keepTag: boolean;
    visibility: TagVisibility;
    linkMatches: boolean;
    choices: CloneChoices;
    merges: CloneMerges;
}

/** The body of the clone request. `choices` is always sent: without it the server copies every word. */
export function cloneBody(matches: ClonePreviewMatch[], form: CloneReviewForm): CloneTagBody {
    const choices: NonNullable<CloneTagBody['choices']> = {};
    for (const match of matches) {
        const choice = choiceOf(match, form.choices);
        if (choice === 'merge') {
            const merge = mergeOf(match, form.merges);
            // The page does not send while a merge is open.
            if (!merge) continue;
            const { ownWordId } = merge;
            choices[match.word.id] =
                merge.kind === 'manual' ? { ownWordId, merge: merge.merge } : { ownWordId, prefer: merge.kind };
        } else if (choice !== defaultChoice(match)) choices[match.word.id] = choice;
    }
    return form.keepTag
        ? { visibility: form.visibility, choices, linkMatches: form.linkMatches }
        : { keepTag: false, choices };
}
