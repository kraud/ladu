/**
 * Word intake: the API types (mirrors of backend/services/intake/types.ts and drafts.ts) and the
 * state of the `/add-words` wizard.
 */
import type { DraftPick, DraftTranslation } from '@/features/autocomplete/types';
import type { TagComboboxItem } from '@/features/tags/components/TagCombobox';
import type { TagVisibility } from '@/features/tags/types';
import type { ManualMergeChoices, TranslationInput, WordMatch, WordMatchSummary } from '@/features/words/types';

/** One word that comes into Ladu from outside. A part of speech or meaning is a hint, checked by the server. */
export interface IntakeItem {
    text: string;
    partOfSpeech?: string;
    meaning?: { lemma: string; sense: string };
    context?: string;
    /** The text is already a base form (text mode chose it): the server does not map it to another word. */
    baseForm?: true;
}

export interface ExtractBody {
    language: string;
    text: string;
}

/** One base form that a word of a text can come from (mirror of backend/services/intake/types.ts). */
export interface ExtractCandidate {
    lemma: string;
    partsOfSpeech: string[];
    /** What every form of the text can be, as this base form. Missing in a state that was stored before. */
    formPartsOfSpeech?: string[];
    rank: number | null;
    owned: boolean;
    /** The user's word with this base form, when `owned`. Missing in a state that was stored before. */
    own?: WordMatchSummary;
}

export type ExtractGroup = 'common' | 'not-found' | 'owned' | 'new';

/** One base form of a text (`lemma:<key>`), or one form with 2 or more base forms or none (`form:<key>`). */
export interface ExtractRow {
    id: string;
    forms: string[];
    count: number;
    firstIndex: number;
    context: string;
    candidates: ExtractCandidate[];
    group: ExtractGroup;
}

/** The place of one word of the text: `start` to `end` (not included) in the text that was sent, and the row that owns it. */
export interface ExtractToken {
    start: number;
    end: number;
    rowId: string;
}

/** The answer of `extract`. */
export interface ExtractAnswer {
    rows: ExtractRow[];
    tokens: ExtractToken[];
}

/** The "Choose words" stage: the answer of `extract`, what the user ticked and the base forms chosen for ambiguous rows. */
export interface ExtractState {
    rows: ExtractRow[];
    /** The place of every word, and the text that `extract` got (the places are in that text). Missing in an older stored state. */
    tokens?: ExtractToken[];
    text?: string;
    /** Ids of the ticked rows. */
    ticked: string[];
    /** Row id → the lemma of the chosen candidate; no entry: the first candidate. */
    choices: Record<string, string>;
}

export interface ResolveBody {
    language: string;
    targetLanguages: string[];
    items: IntakeItem[];
}

export interface SenseWord {
    word: string;
    gender?: string;
}

/** Senses that give the same words in the target languages. */
export interface SenseGroup {
    /** The meaning key of the first sense: `Noun|house|human abode`. */
    id: string;
    partOfSpeech: string;
    lemma: string;
    sense: string;
    senseCount: number;
    /** The dictionary spelling of the pasted word; its base form when the group came through a form. */
    source: SenseWord;
    /** The pasted text, when the group came through a form ("wrote" for "write"). */
    fromForm?: string;
    words: Partial<Record<string, SenseWord[]>>;
    ekilexNeeded?: true;
}

export type Confidence = 'sure' | 'check';

export interface ResolvedItem {
    text: string;
    status: 'found' | 'not-found';
    partsOfSpeech: string[];
    partOfSpeech: string | null;
    groups: SenseGroup[];
    chosen: string | null;
    confidence: Confidence;
    confidenceByPartOfSpeech: Partial<Record<string, Confidence>>;
}

/** One row of `intake/drafts`: the chosen meaning and the word of each language. */
export interface DraftRequestItem {
    partOfSpeech: string;
    meaning: { lemma: string; sense: string };
    picks: DraftPick[];
    /** The dictionary has no Estonian word for the meaning: the server asks Ekilex for one first. */
    ekilexFor?: 'Estonian';
}

export interface DraftedItem {
    translations: DraftTranslation[];
    problems: Partial<Record<string, string[]>>;
    complete: boolean;
    /** The user's own words that the row duplicates (the shape of `POST /api/words/matches`). */
    matches: WordMatch[];
}

/** A word that the user completed in Add word, list mode. It is saved only by the batch save (PL-21). */
export interface CompletedWord {
    partOfSpeech: string;
    /** Form output: saved as it is. */
    translations: TranslationInput[];
    clue?: string;
    meaning?: { lemma: string; sense: string };
    /** The user's own words that it duplicates, asked at "Add to list". */
    matches: WordMatch[];
}

/** How a "Merge" row is merged into the user's own word, chosen before the save (PL-24). */
export interface RowMerge {
    /** The own word that the choices were made for. */
    matchId: string;
    /** "Use mine", "Use new" or the merge screen. */
    kind: 'mine' | 'tag' | 'manual';
    /** The choices of `POST /api/words/merge`; `a` is the own word, `b` the new word. */
    choices: ManualMergeChoices;
    /** The translations with practice history that the merge deletes. */
    historyLost: number;
}

export interface BatchItem {
    partOfSpeech: string;
    translations: TranslationInput[];
    meaning?: { lemma: string; sense: string };
    clue?: string;
    /** `skip`: the user has the word; it is sent only so that the tag can go on the user's own word. */
    decision: 'add' | 'skip' | 'merge';
    /** Only for `merge`. */
    mergeWith?: string;
    merge?: ManualMergeChoices;
}

/** `POST /api/words/batch`. */
export interface BatchBody {
    tag?: { id: string } | { label: string; visibility: string };
    linkMatches?: boolean;
    items: BatchItem[];
}

export interface BatchResult {
    saved: { index: number; wordId: string }[];
    skipped: number;
    mergedCount: number;
    linkedCount: number;
    tag: { id: string; label: string } | null;
}

/** `choose` is only in text mode. */
export type Stage = 'paste' | 'choose' | 'partOfSpeech' | 'meaning' | 'summary';

export type IntakeMode = 'list' | 'text';

/** The tag of a saved list: a new one (made by the save itself), one of the user's own, or none. */
export interface TagChoice {
    kind: 'new' | 'existing' | 'none';
    label: string;
    visibility: TagVisibility;
    tag?: TagComboboxItem;
}

export interface IntakeRow {
    /** The search key of the word: one row for each. */
    id: string;
    text: string;
    /** Grows with each change of the part of speech or meaning: a late answer is then ignored. */
    version: number;
    draftedVersion?: number;
    dropped?: boolean;
    resolved?: ResolvedItem;
    /** Text mode: the spellings from the text that gave this base form. */
    textForms?: string[];
    partOfSpeech?: string;
    chosen?: string;
    /** The user confirmed the meaning of a doubtful word, or chose another one. */
    confirmed?: boolean;
    /**
     * The automatic run confirmed the meaning (a guess): nobody looked at it. A user action on the row
     * (confirm, choose another meaning, set the part of speech) removes it.
     */
    autoConfirmed?: true;
    drafted?: DraftedItem;
    /** "Keep as is": an incomplete word is saved without the languages that have a problem. */
    asIs?: boolean;
    /** The toast of a corrected word that is on "Existing" was shown. */
    movedSeen?: boolean;
    completed?: CompletedWord;
    decision?: 'add' | 'skip' | 'merge';
    merge?: RowMerge;
}

export type SummaryTab = 'new' | 'have' | 'incomplete' | 'notFound';

export interface IntakeState {
    v: 1;
    stage: Stage;
    /** The furthest stage that the step list can open: a change on a stage brings it back to that stage. */
    reached?: Stage;
    /** What the Input stage takes: a word list (`text`) or a pasted text (`pasteText`). */
    mode: IntakeMode;
    text: string;
    /** The text of text mode. */
    pasteText: string;
    /** Text mode: the answer of `extract`, after "Find words". */
    extract?: ExtractState;
    language: string;
    /** `Auto`, or one part of speech for the whole list. */
    listPartOfSpeech: string;
    targetLanguages: string[];
    rows: IntakeRow[];
    tag: TagChoice;
    /** Add the tag to the words that the user already has (the skipped rows). */
    linkMatches: boolean;
    /** "Dismiss all" of "Incomplete": the save leaves out every incomplete word. */
    dismissIncomplete: boolean;
    /** "Dismiss all" of "Not found": the save leaves out every not-found word. */
    dismissNotFound: boolean;
    /** The tab of the summary, so that a return from Add word or the merge screen opens it again. */
    summaryTab?: SummaryTab;
    /**
     * Text mode only: what the page shows. `auto`: the automatic result; `steps`: the stages with the step
     * list; none: the Input view (a run sets `auto`, "Go through the steps" sets `steps`, "Start over" clears it).
     */
    view?: 'auto' | 'steps';
    /** Text mode: the input (`inputKey`) that the result was made from, set by the edit button of the result. */
    returnTo?: string;
    savedAt: number;
}
