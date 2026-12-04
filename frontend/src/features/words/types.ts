/**
 * Word CRUD wire contracts — re-pinned against the live backend after Phase 2
 * Slice 1's `_id` strip (`backend/services/wordService.ts`,
 * `backend/controllers/wordController.ts`). Word and translation responses are
 * `id`-only.
 *
 * The form-local model — `WordData` / `TranslationItem` / `WordItem` carrying
 * the `InternalStatus` fields (`completionState`, `isDirty`) — lives in
 * `ts/interfaces.ts` and is consumed by the form engine from Slice 3 on. This
 * file is only the shapes that cross the network.
 */
import type { HiddenWordForms } from '@/features/tags/types';
import type { Id } from '@/api/types';
import type { LangKey } from '@/lib/language';
import type { Modifier } from '@/features/practice/types';
import type { TagVisibility } from '@/features/tags/types';
import type { Lang, PartOfSpeech } from '@/ts/enums';

/** One `caseName → word` slot. `caseName` is a verbatim enum string from `ts/enums.ts`. */
export interface WordCaseBE {
    caseName: string;
    word: string;
}

/** One language's translation, as persisted (assembled by `wordService.ts`). */
export interface TranslationBE {
    id: string;
    language: Lang;
    cases: WordCaseBE[];
}

/**
 * A tag as it rides on a word response — slimmed server-side to exactly
 * this shape (`WordTagSummary` in `backend/services/wordService.ts`,
 * .context/features/tags.md Slice 1): enough to render a chip and tell
 * ownership/visibility apart, not a full tag row. The richer shape
 * (`wordCount`, `followerCount`, timestamps, …) is `TagSummary` in
 * `features/tags/types.ts`, used by the tags feature's own endpoints, never
 * embedded in a word response. Also NOT the form-model `TagData` in
 * `ts/interfaces.ts`.
 */
export interface WordTagRef {
    id: string;
    label: string;
    visibility: TagVisibility;
    authorId: string;
}

/** How the meaning of a word was found: picked by the user (or the onboarding pool), or inferred. */
export type MeaningStatus = 'chosen' | 'inferred' | 'inferred_tie';

/**
 * Which dictionary sense a word is (`features/autocomplete.md`, "Meaning key"): the English entry
 * word and the dictionary's own label of the sense (may be `''`).
 */
export interface WordMeaning {
    lemma: string;
    sense: string;
    status: MeaningStatus;
}

/** An edit changed the words so that the stored meaning no longer fits: the user decides. */
export interface MeaningProposal {
    current: WordMeaning;
    /** `null` when no dictionary sense fits the new words. */
    proposed: WordMeaning | null;
}

/**
 * `GET /api/words`, `GET /api/words/:id`, `POST /api/words`, `PUT /api/words/:id`
 * all return this shape (`assembleWord` in `wordService.ts`). Dates are ISO
 * strings over the wire.
 */
export interface WordBE {
    id: string;
    /** Author id (`word.userId`). The ownership check on `GET /:id` compares this to the caller. */
    user: string;
    partOfSpeech: PartOfSpeech;
    translations: TranslationBE[];
    clue: string | null;
    isCloned: boolean;
    originalCreator: string | null;
    /** The owner's meaning of the word, or `null`. */
    meaning: WordMeaning | null;
    /** Only on the answer of `PUT /:id`, when the stored meaning no longer fits. */
    meaningProposal?: MeaningProposal;
    tags: WordTagRef[];
    /**
     * Only on `GET /:id` of a word of someone else: the id of the caller's own copy (clone) of it,
     * or `null` when there is none. The word page then offers "Open your copy" instead of "Clone".
     */
    myCloneId?: string | null;
    createdAt: string;
    updatedAt: string;
}

/** One translation inside a create/update payload — no `id`, cases only. */
export interface TranslationInput {
    language: Lang;
    cases: WordCaseBE[];
}

/**
 * `POST /api/words` body. `partOfSpeech` and >= 2 translations are required
 * (400 otherwise). `tagIds` (.context/features/tags.md D4) is optional and
 * ownership-checked server-side — tags picked before the word has an id yet
 * ride along in this same request rather than waiting for a second call.
 */
export interface CreateWordBody {
    partOfSpeech: PartOfSpeech;
    clue?: string;
    translations: TranslationInput[];
    tagIds?: string[];
    /** The sense picked in "Start from a word". The server keeps it only when it fits the words. */
    meaning?: Pick<WordMeaning, 'lemma' | 'sense'>;
}

/** A word that duplicates a draft, as `POST /api/words/matches` sends it. */
export interface WordMatchSummary {
    id: Id;
    partOfSpeech: PartOfSpeech;
    /** Language name (`Lang` value) → the base form to show. */
    forms: Partial<Record<Lang, string>>;
    meaning: WordMeaning | null;
}

export interface WordMatch {
    word: WordMatchSummary;
    strength: 'meaning' | 'strong' | 'weak';
    matchedLanguages: Lang[];
}

/** `POST /api/words/matches` body: a word that can still be incomplete. */
export interface WordMatchesBody {
    partOfSpeech: PartOfSpeech;
    translations: TranslationInput[];
    /** The sense picked in "Start from a word". */
    meaning?: Pick<WordMeaning, 'lemma' | 'sense'>;
    /** A word that is never an answer. */
    excludeWordId?: Id;
}

export interface WordMatchesResponse {
    /** At most 5, the best match first. */
    matches: WordMatch[];
}

/** This user's practice of one translation, as stored at the last practice. */
export interface MergePractice {
    /** 0–100 */
    knowledge: number | null;
    /** ISO date */
    lastPracticed: string | null;
    modifier: Modifier | null;
}

/** One word of `GET /api/words/merge-preview`. */
export interface MergeWordBE extends WordBE {
    /** `null` for a word that is not a clone. */
    origin: { sourceWordId: Id | null; originalCreatorId: Id | null; originalCreatorName: string | null } | null;
    /** By translation id. A translation that was never practised has no entry. */
    practice: Partial<Record<Id, MergePractice>>;
}

export interface MergePreview {
    /** The word that stays: the older one. */
    keptId: Id;
    /** In the order of the request. */
    words: { a: MergeWordBE; b: MergeWordBE };
    /** The tags of both words, each one time. */
    tags: WordTagRef[];
}

/** Which side of every queued pair wins a bulk merge: the new copy ("the tag's version") or the own word. */
export type MergePreference = 'tag' | 'mine';

/** The choices of a manual merge, as `POST /api/words/merge` takes them. `a` is the own word of the pair. */
export type ManualMergeChoices = Pick<MergeWordsBody, 'languages' | 'clue' | 'origin'>;

/** One pair of a bulk merge: the queue pair, and the side that wins, the choices of a manual merge, or "keep". */
export type QueueMergeItem = { id: Id } & (
    | { prefer: MergePreference }
    | { merge: ManualMergeChoices }
    /** "mine": remove the copy and keep only the own word. "both": remove the pair and keep both words. */
    | { keep: 'mine' | 'both' }
);

/** One pair of `GET /api/words/merge-queue`. */
export interface MergeQueuePair {
    id: Id;
    /** The new copy. */
    word: HiddenWordForms;
    /** The user's word that the copy matched. */
    otherWord: HiddenWordForms;
    /** The name of the user who made the copied word first; null when that user is gone. */
    creatorName: string | null;
    /** The match of the two words now. */
    strength: 'meaning' | 'strong' | 'weak' | 'conflict' | 'none';
    /** Per preference, the translations with practice history that a bulk merge of the listed pairs deletes. */
    historyLost: Record<MergePreference, number>;
}

/** `POST /api/words/merge-preview` body: the user's word `a` and a word that is not saved yet. */
export interface DraftMergeBody {
    a: Id;
    draft: Pick<CreateWordBody, 'partOfSpeech' | 'translations' | 'clue'>;
}

/** `POST /api/words/merge` body. `'a'` means "from the word that the request sends as `a`". */
export interface MergeWordsBody {
    a: Id;
    b: Id;
    /** Every language of either word, one choice each. */
    languages: Partial<Record<Lang, 'a' | 'b' | 'drop'>>;
    /** Only when both words have a clue and the clues differ. */
    clue?: 'a' | 'b' | 'none';
    /** Only when both words are clones. */
    origin?: 'a' | 'b';
}

/**
 * `PUT /api/words/:id` body. The old frontend put the id in the body and its
 * service lifted it into the URL; the controller only reads `req.params.id`, so
 * `api.ts` sends the id in the path and echoes it in the body for shape parity.
 * `partOfSpeech` is immutable after creation but still sent (the controller
 * updates it only when present, and it never changes). `tagIds` is never sent
 * here — the update route dropped tag handling entirely (.context/features/tags.md
 * "Calls made by the agent"); tag membership on an existing word only ever
 * changes via `linkTagsToWords`/`unlinkTagsFromWords`.
 */
export interface UpdateWordBody extends CreateWordBody {
    id: string;
    /**
     * The languages that this edit covers. The server keeps a stored translation of another language,
     * also when `translations` does not have it. Without the field, the edit covers every language.
     */
    languages?: string[];
}

/**
 * `PUT /api/words/:id/meaning` (owner only): the answer to a `meaningProposal`. `accept` makes the
 * server infer again (no key is sent); `lock` means "do not ask again for this word".
 */
export interface SetWordMeaningBody {
    action: 'keep' | 'accept';
    lock: boolean;
}

/** `DELETE /api/words/:id` → 200 (`{ id }` only after Slice 1). */
export interface DeleteWordResponse {
    id: string;
}

/**
 * `GET /api/words/simple` — the Review table's row (`simplifyWord` in
 * `wordController.ts`). Flat and dynamically keyed per language, unlike
 * `WordBE`'s nested `translations[]`: no per-case detail, just one headline
 * word and a case count per language, plus gender for the two languages that
 * carry one.
 *
 * `LangKey` (`lib/language.ts`, the `Lang` enum keys) is not redeclared here — a
 * template-literal mapped type over it (`data${K}`, `registeredCases${K}`) is
 * fully indexable with no `Record<union, T>` collision: unlike `CaseName`
 * (enums sharing string values, which broke `Record` indexing in the
 * autocomplete slice and forced a `Map`), these keys are collision-free
 * literals, so plain property access typechecks.
 */
export type { LangKey };

/**
 * The headline word per language. Optional even when the language IS present
 * in `storedLanguages`: `getRequiredFieldsData` (`wordController.ts`) looks up
 * the one required case via `.find()`; when a translation was persisted
 * without it, the lookup is `undefined` and `res.json` drops the key entirely
 * — a stored translation is not the same fact as "has a headline word".
 */
type SimpleHeadlineFields = { [K in LangKey as `data${K}`]?: string };

/** `translation.cases.length` for the language — a raw stored-case count, not a percentage. */
type SimpleCaseCountFields = { [K in LangKey as `registeredCases${K}`]?: number };

export interface WordSimpleBE extends SimpleHeadlineFields, SimpleCaseCountFields {
    id: string;
    /** Author id. `!== session.user.id` means this row arrived via a followed tag — read-only. */
    user: string;
    partOfSpeech: PartOfSpeech;
    /** Same shape as `WordBE.tags` (`assembleWord`). Typed now, unrendered until Phase 4 (D1). */
    tags: WordTagRef[];
    createdAt: string;
    updatedAt: string;
    /** Full `Lang` labels ("German"), not keys — the authoritative "has a translation" signal. */
    storedLanguages: string[];
    /** Nouns only; only DE/ES/FR carry a gendered case at all. */
    genderES?: string;
    genderDE?: string;
    genderFR?: string;
}

/**
 * `GET /api/words/simple` query filters, shared by the URL search-param layer
 * (`features/words/review/search.ts`) and `useWordsInfinite`. `tag` is
 * declared but never populated in Phase 3 (D1) — Phase 4 fills it in, no
 * shape change needed.
 */
export type SortDirection = 'asc' | 'desc';

/** `me`: only the words you wrote. `others`: only words that belong to someone else (followed tags). */
export type WordOwner = 'me' | 'others';

export interface WordListFilters {
    q?: string;
    owner?: WordOwner;
    /** Sort by this language's column (server side). Without it: newest first. */
    sort?: LangKey;
    dir?: SortDirection;
    pos?: PartOfSpeech[];
    gender?: string[];
    tag?: string[];
}

/** `DELETE /api/words/deleteMany` → 200. */
export interface DeleteManyResponse {
    deletedCount: number;
}
