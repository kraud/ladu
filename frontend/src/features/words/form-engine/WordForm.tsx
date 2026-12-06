/**
 * The word compose/edit orchestrator: PoS gate -> `WordEditorLayout` (a
 * collapsible left sidebar of clue/tags, the translation grid and a sticky
 * bottom bar with the actions and the reason Save is disabled; the grid ends in the "+ Add translation" tile — one chip per
 * still-free language, so a click adds it with no dialog; the tile is not
 * rendered once nothing more can be added). Shared by `AddWordPage`
 * (create) and `WordPage` (edit); `initialWord`/`onDelete`/`cancelAction`
 * exist so each call site can add its own actions (Cancel, Delete) without
 * this component learning about navigation.
 *
 * All state lives in `useWordFormState`; this component only renders it and
 * forwards events. No toasts, no navigation — those are call-site concerns
 * (`AddWordPage`'s `onSubmit`).
 *
 * Tags (D4, revised 2026-09-28): picks are always staged locally, in *both*
 * modes — never applied until Save, and Cancel (unmounting this component)
 * discards them for free, same as an abandoned translation edit. Create mode
 * has no word yet, so its picks ride along as `tagIds` on the create request;
 * edit mode's picks are diffed against `initialWord.tags` at Save time into
 * one `linkTagsToWords`/`unlinkTagsFromWords` call each (not one call per
 * pick — the user may add and remove several before ever pressing Save).
 * Picking or un-picking a tag alone is enough to enable Save, even with
 * nothing else changed (`tagsChanged` below, alongside `useWordFormState`'s
 * own `hasChanges`).
 */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FlagIcon } from '@/components/common/FlagIcon';
import { languageByLabel } from '@/lib/language';
import { PartOfSpeechSelector } from '@/components/common/PartOfSpeechSelector';
import type { WordDraft } from '@/features/autocomplete/types';
import { StartFromWord } from '../start-from-word/StartFromWord';
import { ArrowsClockwiseIcon, FloppyDiskIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';
import { useLinkTagsToWords, useUnlinkTagsFromWords } from '@/features/tags/hooks';
import { tagErrorKey } from '@/features/tags/errors';
import type { TagComboboxItem } from '@/features/tags/components/TagCombobox';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import { PageColumn } from '@/components/layout/PageColumn';
import { DuplicateNote } from '../components/DuplicateNote';
import { useWordMatches } from '../hooks';
import { useWordSidebarSections } from '../layout/SidebarFields';
import type { EditorAction } from '../layout/WordEditorBar';
import { WordEditorLayout } from '../layout/WordEditorLayout';
import { TranslationCard, translationGridClass } from './TranslationCard';
import { translationHasData, useWordFormState, type WordFormValues } from './useWordFormState';
import type { CreateWordBody, UpdateWordBody, WordBE } from '../types';

export interface WordFormProps {
    mode: 'create' | 'edit';
    /** Edit mode: the word being edited. */
    initialWord?: WordBE;
    /** Create mode: pre-seeds the PoS gate from the route param. */
    defaultPartOfSpeech?: PartOfSpeech;
    onSubmit: (body: CreateWordBody | UpdateWordBody) => void;
    onDelete?: () => void;
    submitting?: boolean;
    /** Create mode only: "Save and merge" in the duplicate note, with the body that "Save word" would send. */
    onSaveAndMerge?: (body: CreateWordBody, wordId: string) => void;
    /**
     * Create mode only: lets the user pick a different part of speech before
     * the first save, discarding whatever is in the form. Absent in edit mode
     * — `partOfSpeech` is immutable after creation.
     */
    onChangePartOfSpeech?: () => void;
    /**
     * Create mode only: fires the moment a part of speech is picked on the
     * gate, so `AddWordPage`'s title (D38) can react live — the pick itself
     * lives in `useWordFormState`'s own state, not a prop this component
     * receives back.
     */
    onPartOfSpeechChange?: (pos: PartOfSpeech) => void;
    /**
     * Create mode only: shows "Start from a word" above the part-of-speech list on the gate (Slice G).
     * Fires when the user presses "Create draft" in its preview, with the looked-up words.
     */
    onStartDraft?: (draft: WordDraft) => void;
    /** More ways to start, shown in the "Start from a word" section (a slot: this form needs no router). */
    startAction?: ReactNode;
    /** Another card next to "Start from a word" (a slot: this form needs no router). */
    startAside?: ReactNode;
    /** Create mode (Slice G): start with one card per word of this draft, already filled. Read once, at mount. */
    initialDraft?: WordDraft;
    /** Create mode: start from a word that was filled in before and not saved. */
    initialValues?: WordFormValues;
    /**
     * Add word for a word of a pasted list (`/add-words`): `onSubmit` gives the word back to the list,
     * so there are no tags and no duplicate note, and the button says "Add to list". `onLeave` goes back
     * to the list; the form asks first when there is something to lose.
     */
    listMode?: { onLeave: () => void };
    /** The page title block: first in the content column (or above the PoS gate). */
    /**
     * The page title. A function receives `requestChangePartOfSpeech` — the same
     * confirm-if-content "Change word type" action as the bar's (undefined at the
     * PoS gate, where there is nothing to change back from).
     */
    header?: ReactNode | ((api: { requestChangePartOfSpeech?: () => void; requestLeave?: () => void }) => ReactNode);
    /**
     * Edit mode only: lets `WordPage` inject its own Cancel action, rendered
     * next to (left of) the primary Save button on desktop, without this
     * component learning anything about navigation.
     */
    cancelAction?: EditorAction;
}

export function WordForm({
    mode,
    initialWord,
    defaultPartOfSpeech,
    onSubmit,
    onDelete,
    onSaveAndMerge,
    onChangePartOfSpeech,
    onPartOfSpeechChange,
    onStartDraft,
    startAction,
    startAside,
    initialDraft,
    initialValues,
    listMode,
    header,
    submitting,
    cancelAction,
}: WordFormProps) {
    const { t } = useTranslation();
    const state = useWordFormState({ initialWord, defaultPartOfSpeech, initialDraft, initialValues });
    const pickedMeaning = initialDraft?.meaning ?? initialValues?.meaning;
    // Which action asked to leave the form with content in it: the arrow next to the title ('back') or the
    // bar's "Change word type" ('type'). Both go to the part-of-speech gate; the dialog words follow the action.
    const [confirmChangeType, setConfirmChangeType] = useState<'back' | 'type' | 'leave' | null>(null);
    // The language whose Remove is waiting for a confirmation (by language, not index, so it stays right if the list changes).
    const [removeCandidate, setRemoveCandidate] = useState<Lang | null>(null);

    // Tags: staged locally in both modes, never applied until Save (see the
    // file header comment) — seeded once from `initialWord.tags` in edit
    // mode, same "hydrate once at mount" convention `useWordFormState` uses
    // for translations/clue (a remount via `key`, not a live re-hydrate, is
    // how `WordPage` reflects a save back into a fresh edit session).
    const [selectedTags, setSelectedTags] = useState<TagComboboxItem[]>(() =>
        mode === 'edit' && initialWord ? initialWord.tags : [],
    );
    const initialTagIds = useState(() => new Set(selectedTags.map((tag) => tag.id)))[0];
    const linkTagsToWords = useLinkTagsToWords();
    const unlinkTagsFromWords = useUnlinkTagsFromWords();

    const tagsChanged =
        selectedTags.length !== initialTagIds.size || selectedTags.some((tag) => !initialTagIds.has(tag.id));

    function handleTagsChange(next: TagComboboxItem[]) {
        const previousIds = new Set(selectedTags.map((tag) => tag.id));
        const addedCount = next.filter((tag) => !previousIds.has(tag.id)).length;
        setSelectedTags(next);
        // Only additions get a toast (matches the old create-mode-only staging
        // toast) — a removal is visible immediately as the chip disappearing.
        if (addedCount > 0) {
            resolveLoadingToastSuccess(
                startLoadingToast(t('common:status.saving')),
                t('wordRelated:wordForm.sidebar.tagsStagedToast', { count: addedCount }),
            );
        }
    }

    function pickPartOfSpeech(pos: PartOfSpeech) {
        state.setPartOfSpeech(pos);
        onPartOfSpeechChange?.(pos);
    }

    // Called before the gate's early return below: hooks must run on every render.
    const sidebarSections = useWordSidebarSections({
        clue: state.clue,
        onClueChange: state.setClue,
        // A "Start from a word" draft shows its picked sense; the server checks it against the words at the save.
        meaning:
            mode === 'edit'
                ? initialWord?.meaning
                : pickedMeaning && { ...pickedMeaning, status: 'chosen' },
        tagPicker: listMode ? undefined : { selected: selectedTags, onSelectedChange: handleTagsChange },
        hideTags: !!listMode,
    });

    // A new word only: an edit of a saved word asks nothing. Before the early return, as every hook.
    const duplicates = useWordMatches(
        state.partOfSpeech ? { ...state.buildPayload(), meaning: pickedMeaning } : undefined,
        { enabled: mode === 'create' && !listMode },
    );

    // Create-mode PoS gate: nothing else renders until a part of speech is picked.
    // No sidebar yet, so the gate brings its own centered column.
    if (mode === 'create' && !state.partOfSpeech) {
        return (
            <PageColumn wide>
                <div className="flex flex-col gap-4">
                    {onStartDraft ? (
                        // The start section brings the page header with it: its preview replaces the header.
                        <StartFromWord onDraft={onStartDraft} header={typeof header === 'function' ? header({}) : header} action={startAction} aside={startAside}>
                            <PartOfSpeechSelector value={state.partOfSpeech} onChange={pickPartOfSpeech} />
                        </StartFromWord>
                    ) : (
                        <>
                            {typeof header === 'function' ? header({}) : header}
                            <PartOfSpeechSelector value={state.partOfSpeech} onChange={pickPartOfSpeech} />
                        </>
                    )}
                </div>
            </PageColumn>
        );
    }
    // Unreachable in practice: create is gated above, edit always hydrates
    // `partOfSpeech` from `initialWord` (a required field on `WordBE`).
    if (!state.partOfSpeech) return null;
    const partOfSpeech = state.partOfSpeech;

    function handleChangePartOfSpeechClick(action: 'back' | 'type') {
        if (state.hasContent) {
            setConfirmChangeType(action);
        } else {
            onChangePartOfSpeech?.();
        }
    }

    // An empty card goes at once; one holding anything (saved or not) asks first.
    function handleRemove(index: number) {
        const translation = state.translations[index];
        if (!translation) return;
        if (translationHasData(translation)) setRemoveCandidate(translation.language);
        else state.removeTranslation(index);
    }

    function confirmRemove() {
        const index = state.translations.findIndex((translation) => translation.language === removeCandidate);
        if (index !== -1) state.removeTranslation(index);
        setRemoveCandidate(null);
    }

    // D4: tags picked before the word exists ride along on the create request.
    function createBody(): CreateWordBody {
        const payload = state.buildPayload();
        return selectedTags.length > 0 ? { ...payload, tagIds: selectedTags.map((tag) => tag.id) } : payload;
    }

    function handleSave() {
        const payload = state.buildPayload();
        if (mode === 'edit' && initialWord) {
            const word = initialWord;
            const nextIds = new Set(selectedTags.map((tag) => tag.id));
            const addedIds = selectedTags.filter((tag) => !initialTagIds.has(tag.id)).map((tag) => tag.id);
            const removedIds = word.tags.filter((tag) => !nextIds.has(tag.id)).map((tag) => tag.id);
            // Fired alongside the word update below, not gated on its result —
            // tag membership has always been independent of the word's own PUT
            // (Slice 8's Risks note); only a failure here gets its own toast,
            // to avoid piling a success toast on top of the save's own.
            if (addedIds.length > 0) {
                linkTagsToWords.mutate(
                    { tagIds: addedIds, wordIds: [word.id] },
                    { onError: (error) => toast.error(t(tagErrorKey(error))) },
                );
            }
            if (removedIds.length > 0) {
                unlinkTagsFromWords.mutate(
                    { tagIds: removedIds, wordIds: [word.id] },
                    { onError: (error) => toast.error(t(tagErrorKey(error))) },
                );
            }
            onSubmit({ ...payload, id: word.id });
            return;
        }
        onSubmit(createBody());
    }

    const actions: EditorAction[] = [
        ...(mode === 'create' && onChangePartOfSpeech
            ? [
                  {
                      key: 'change-word-type',
                      label: t('wordRelated:wordForm.buttons.changeWordType'),
                      icon: <ArrowsClockwiseIcon size={18} />,
                      onClick: () => handleChangePartOfSpeechClick('type'),
                  },
              ]
            : []),
        ...(mode === 'edit' && onDelete
            ? [
                  {
                      key: 'delete',
                      label: t('common:buttons.delete'),
                      icon: <TrashIcon size={18} />,
                      variant: 'destructive' as const,
                      onClick: onDelete,
                  },
              ]
            : []),
    ];

    // Picking/removing a tag alone is enough to enable Save (as long as the
    // word is otherwise valid) — `useWordFormState` only knows about
    // translations/clue, so its own gates (too few translations, a field
    // still incomplete) still take priority over `tagsChanged` widening
    // `hasChanges`.
    const blockedByContent = state.saveBlockReason === 'minTranslations' || state.saveBlockReason === 'incomplete';
    const canSave = !blockedByContent && (state.canSave || tagsChanged);
    const saveBlockReason = canSave ? null : state.saveBlockReason;

    // Save's "why not" message; nothing is shown once Save is enabled.
    const statusText =
        submitting || !saveBlockReason ? undefined : t(`wordRelated:wordForm.hints.${saveBlockReason}`);

    return (
        <WordEditorLayout
            sections={sidebarSections}
            header={
                typeof header === 'function'
                    ? header({
                          requestChangePartOfSpeech: onChangePartOfSpeech ? () => handleChangePartOfSpeechClick('back') : undefined,
                          // "Edit" with no change has nothing to lose.
                          requestLeave: listMode
                              ? () => (state.hasContent && state.saveBlockReason !== 'noChanges' ? setConfirmChangeType('leave') : listMode.onLeave())
                              : undefined,
                      })
                    : header
            }
            actions={actions}
            cancelAction={mode === 'edit' ? cancelAction : undefined}
            primary={{
                label: submitting
                    ? t('common:status.saving')
                    : t(listMode ? 'wordRelated:addWordsPage.complete.add' : 'wordRelated:wordForm.buttons.saveWord'),
                shortLabel: submitting
                    ? t('common:status.saving')
                    : t(listMode ? 'wordRelated:addWordsPage.complete.add' : 'wordRelated:wordForm.buttons.saveShort'),
                icon: submitting ? <span className="spinner" /> : <FloppyDiskIcon size={18} />,
                onClick: handleSave,
                disabled: !canSave || submitting,
            }}
            statusText={statusText}
            showRequiredHint
            notice={
                duplicates.length > 0 ? (
                    <DuplicateNote
                        matches={duplicates}
                        saveDisabled={!canSave || !!submitting}
                        onSaveAndMerge={(wordId) => onSaveAndMerge?.(createBody(), wordId)}
                    />
                ) : undefined
            }
        >
            <div className="flex flex-col gap-5">
                <div className={translationGridClass(partOfSpeech)}>
                    {state.translations.map((translation, index) => (
                        <TranslationCard
                            key={translation.language}
                            lang={translation.language}
                            pos={partOfSpeech}
                            initialCases={translation.cases}
                            draft={state.drafts[translation.language]}
                            onChange={(next) => state.updateTranslation(index, next)}
                            onRemove={() => handleRemove(index)}
                            onClear={() => state.clearTranslation(index)}
                            resetKey={state.resetTokens[translation.language] ?? 0}
                            // Never disabled — Remove is always available; the < 2 translations
                            // case is surfaced instead as the reason in the bottom bar.
                            removeDisabled={false}
                        />
                    ))}
                    {state.canAddMore && (
                        <div
                            role="group"
                            aria-label={t('common:buttons.addAnotherTranslation')}
                            className="flex min-h-28 flex-col items-center justify-center gap-4 rounded-lg border border-dashed bg-card/60 p-5 text-sm font-medium text-muted-foreground transition-colors hover:border-(--accent) hover:bg-(--accent-soft) hover:text-(--accent-strong)"
                        >
                            <span className="flex items-center gap-2" aria-hidden="true">
                                <PlusIcon size={16} />
                                {t('common:buttons.addAnotherTranslation')}
                            </span>
                            <div className="flex flex-wrap justify-center gap-3">
                                {state.availableLanguages.map((lang) => (
                                    <button
                                        key={lang.key}
                                        type="button"
                                        className="chip"
                                        onClick={() => state.addTranslation(lang.label as Lang)}
                                    >
                                        <FlagIcon lang={lang.key} />
                                        {lang.native}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <ConfirmDialog
                    open={removeCandidate !== null}
                    onOpenChange={(open) => {
                        if (!open) setRemoveCandidate(null);
                    }}
                    title={t('wordRelated:wordForm.confirmRemoveTranslation.title')}
                    description={t('wordRelated:wordForm.confirmRemoveTranslation.description', {
                        language: languageByLabel(removeCandidate)?.native ?? removeCandidate ?? '',
                    })}
                    confirmLabel={t('common:buttons.remove')}
                    onConfirm={confirmRemove}
                />

                <ConfirmDialog
                    open={confirmChangeType === 'leave'}
                    onOpenChange={(open) => !open && setConfirmChangeType(null)}
                    title={t('wordRelated:addWordsPage.complete.leaveTitle')}
                    description={t('wordRelated:addWordsPage.complete.leaveText')}
                    confirmLabel={t('wordRelated:addWordsPage.complete.leave')}
                    onConfirm={() => {
                        setConfirmChangeType(null);
                        listMode?.onLeave();
                    }}
                />

                <ConfirmDialog
                    open={confirmChangeType === 'back' || confirmChangeType === 'type'}
                    onOpenChange={(open) => !open && setConfirmChangeType(null)}
                    title={t(confirmChangeType === 'back' ? 'wordRelated:wordForm.confirmGoBack.title' : 'wordRelated:wordForm.confirmChangeType.title')}
                    description={t('wordRelated:wordForm.confirmChangeType.description')}
                    confirmLabel={t(confirmChangeType === 'back' ? 'wordRelated:wordForm.confirmGoBack.confirm' : 'wordRelated:wordForm.buttons.changeWordType')}
                    onConfirm={() => {
                        setConfirmChangeType(null);
                        onChangePartOfSpeech?.();
                    }}
                />
            </div>
        </WordEditorLayout>
    );
}
