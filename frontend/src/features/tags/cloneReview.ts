/**
 * The choices of the clone review page (`pages/CloneReviewPage.tsx`; .context/plans/
 * word-intake-2-follow-clone.md, FC-13 and FC-14). Pure. The page keeps only the choices that the user
 * made: a row with no choice has the default, and the request carries no default (the server has the
 * same one).
 */
import type { CloneChoice, ClonePreview, ClonePreviewMatch, CloneTagBody, TagVisibility } from './types';

export const CLONE_CHOICES: readonly CloneChoice[] = ['skip', 'clone', 'merge'];

/** The choices that the user made, by tag word id. */
export type CloneChoices = Record<string, CloneChoice>;

/** Skip a duplicate; clone a weak match, which is a possible duplicate only. */
export const defaultChoice = ({ strength }: ClonePreviewMatch): CloneChoice => (strength === 'weak' ? 'clone' : 'skip');

export const choiceOf = (match: ClonePreviewMatch, choices: CloneChoices): CloneChoice =>
    choices[match.word.id] ?? defaultChoice(match);

/** "Set all to". */
export const setAll = (matches: ClonePreviewMatch[], choice: CloneChoice): CloneChoices =>
    Object.fromEntries(matches.map(({ word }) => [word.id, choice]));

/**
 * `copyCount`: the words that the clone copies. `linkCount`: the own words that can join the new tag,
 * those of the skipped rows, each one time.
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
}

/** The body of the clone request. `choices` is always sent: without it the server copies every word. */
export function cloneBody(matches: ClonePreviewMatch[], form: CloneReviewForm): CloneTagBody {
    const choices = Object.fromEntries(
        matches.flatMap((match) => {
            const choice = choiceOf(match, form.choices);
            return choice === defaultChoice(match) ? [] : [[match.word.id, choice]];
        }),
    );
    return form.keepTag
        ? { visibility: form.visibility, choices, linkMatches: form.linkMatches }
        : { keepTag: false, choices };
}
