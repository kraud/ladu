/**
 * View / edit / delete for a single word (`/word/$wordId`).
 *
 * `WordForm` has no read-only rendering mode of its own (Phase 2 Slice 4
 * outcome — it always renders the full editable grid). Rather than widen that
 * orchestrator's scope with a `displayOnly` prop, this page owns its two
 * render states directly: a read-only View built from `TranslationCard
 * displayOnly` (the same contract Slice 3 built for exactly this), and an
 * Edit state that mounts `WordForm mode="edit"` unchanged. Cancel just
 * unmounts the form — there is nothing to restore, since the read-only view
 * beneath it already reflects the persisted word.
 *
 * Both states share `WordEditorLayout` (clue/tags sidebar + sticky bottom
 * bar) — the view state passes Return/Delete + Edit as its bar actions,
 * while the edit state's bar is `WordForm`'s own, with Cancel injected via
 * `extraActions` — so toggling Edit never reshuffles the page.
 *
 * `GET /api/words/:id` 403s a caller with no standing at all, but (since
 * .context/features/tags.md Slice 1) succeeds read-only for a word reached via a tag
 * the caller follows and can currently view — `word.user !== session user`
 * marks that case, same convention Review's `isOwn` already uses. Nothing in
 * the app currently links to such a word (a follower only ever sees it
 * inline via `TagWordsTable`/`CellDialog`), so this is reachable only by a
 * direct URL today.
 *
 * Tags are always read-only here (a 2026-09-28 reversal — they used to mutate
 * instantly from this view state, independent of Edit): `isOwn` only changes
 * *why* — the tag owner manages a followed word's tags, while the caller's
 * own word just needs Edit to change its tags — not whether editing is
 * possible, since neither ever is on this page anymore.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getRouteApi, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ArrowLeftIcon, ArrowSquareOutIcon, ArrowsMergeIcon, CopyIcon, PencilSimpleIcon, TrashIcon, XIcon } from '@phosphor-icons/react';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useAuthStore } from '@/stores/authStore';
import { PageColumn } from '@/components/layout/PageColumn';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { PartOfSpeech } from '@/ts/enums';
import { useWordSidebarSections } from '../layout/SidebarFields';
import type { EditorAction, EditorPrimary } from '../layout/WordEditorBar';
import { WordEditorLayout } from '../layout/WordEditorLayout';
import { TranslationCard, translationGridClass } from '../form-engine/TranslationCard';
import { WordForm } from '../form-engine/WordForm';
import { MeaningChangeDialog } from '../components/MeaningChangeDialog';
import { DuplicateNote } from '../components/DuplicateNote';
import { MergeWithDialog } from '../components/MergeWithDialog';
import { useCloneWord, useDeleteWord, useMergedInto, useUpdateWord, useSetWordMeaning, useWord, useWordDuplicates } from '../hooks';
import { wordErrorKey } from '../errors';
import type { CreateWordBody, UpdateWordBody, WordBE, MeaningProposal, SetWordMeaningBody } from '../types';
import type { WordItem } from '@/ts/interfaces';
import { partOfSpeechLabelKey, wordHeadline } from '@/lib/words';
import { resolveLoadingToastError, resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';

const route = getRouteApi('/_protected/word/$wordId');

export function WordPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const router = useRouter();
    const { wordId } = route.useParams();

    // The page of a word that a merge removed (the Back button reaches it): nothing to read.
    const mergedInto = useMergedInto(wordId);
    const wordQuery = useWord(mergedInto ? '' : wordId);
    const updateWord = useUpdateWord();
    const setWordMeaning = useSetWordMeaning();
    const deleteWord = useDeleteWord();
    const cloneWord = useCloneWord();
    const canGoBack = useCanGoBack();
    const isMobile = useIsMobile();
    const user = useAuthStore((s) => s.user);
    const userId = user?.id ?? '';

    const [editing, setEditing] = useState(false);
    const [editKey, setEditKey] = useState(0);
    const [confirmingClone, setConfirmingClone] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [choosingMerge, setChoosingMerge] = useState(false);
    // From the answer of a save, not from the query cache: a refetch of the word has no proposal.
    const [meaningChange, setMeaningChange] = useState<{ wordId: string; proposal: MeaningProposal } | null>(null);

    // A plain `router.history.back()` when there's no client-side history to
    // pop into (a bookmarked/shared `/word/:id` link, or any other direct
    // landing on this route) leaves the SPA runtime entirely — the browser
    // either no-ops or unloads the current document for whatever came before
    // this tab's session, taking the toast with it. `useCanGoBack` tells
    // those two cases apart; falling back to `navigate({ to: '/' })` is a
    // same-document client-side transition, so the toast survives it.
    function goBack() {
        if (canGoBack) router.history.back();
        else void navigate({ to: '/' });
    }

    // D3: the only reachable failures are "not found" and "not the owner" —
    // there is nothing useful to show inline, so bounce back where the user
    // came from rather than growing a dedicated error page for this slice.
    useEffect(() => {
        if (!wordQuery.isError) return;
        toast.error(t(wordErrorKey(wordQuery.error)));
        goBack();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wordQuery.isError, wordQuery.error, t]);

    // Step over the removed word; with no history, open the word that it went into. Once only: React's
    // dev StrictMode runs an effect twice, and two steps back would pass a page.
    const steppedOver = useRef<string | null>(null);
    useEffect(() => {
        if (!mergedInto || steppedOver.current === wordId) return;
        steppedOver.current = wordId;
        if (canGoBack) router.history.back();
        else void navigate({ to: '/word/$wordId', params: { wordId: mergedInto }, replace: true });
    }, [mergedInto, wordId, canGoBack, router, navigate]);

    if (mergedInto) return null;

    if (wordQuery.isPending) {
        return (
            <PageColumn wide>
                <div className="flex flex-col gap-4">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-8 w-64" />
                    <div className={translationGridClass()}>
                        <Skeleton className="h-64" />
                        <Skeleton className="h-64" />
                    </div>
                </div>
            </PageColumn>
        );
    }

    if (wordQuery.isError) {
        // The effect above is already navigating away.
        return null;
    }

    const word = wordQuery.data;
    const headline = wordHeadline(word.partOfSpeech, word.translations, {
        uiLanguage: user?.uiLanguage,
        nativeLanguage: user?.nativeLanguage,
        userLanguages: user?.languages,
    });
    // D10: a followed-tag word only ever carries the tag owner's tags — the
    // viewer never gets add/remove controls for those, just the read-only note.
    const isOwn = word.user === userId;
    const tagsHint = t(
        isOwn ? 'wordRelated:wordForm.sidebar.tagsEditToChange' : 'wordRelated:wordForm.sidebar.tagsManagedByOwner',
    );

    function startEdit() {
        setEditKey((key) => key + 1);
        setEditing(true);
    }

    function handleUpdate(body: CreateWordBody | UpdateWordBody) {
        const toastId = startLoadingToast(t('common:status.saving'));
        updateWord.mutate(body as UpdateWordBody, {
            onSuccess: (saved) => {
                resolveLoadingToastSuccess(toastId, t('wordRelated:displayWord.toastUpdateSuccess'));
                setEditing(false);
                if (saved.meaningProposal) setMeaningChange({ wordId: saved.id, proposal: saved.meaningProposal });
            },
            onError: (error) => {
                resolveLoadingToastError(toastId, t(wordErrorKey(error)));
            },
        });
    }

    // On an error the dialog stays open: the user can try again or close it.
    function answerMeaningChange(action: SetWordMeaningBody['action'], lock: boolean) {
        setWordMeaning.mutate(
            { id: word.id, action, lock },
            {
                onSuccess: () => setMeaningChange(null),
                onError: (error) => void toast.error(t(wordErrorKey(error))),
            },
        );
    }

    // A word of someone else: copy it into the user's words, then open the copy (where Edit and Delete work).
    function handleClone() {
        const toastId = startLoadingToast(t('common:status.saving'));
        cloneWord.mutate(word.id, {
            onSuccess: (copy) => {
                resolveLoadingToastSuccess(toastId, t('wordRelated:displayWord.toastCloned'));
                void navigate({ to: '/word/$wordId', params: { wordId: copy.id } });
            },
            onError: (error) => {
                resolveLoadingToastError(toastId, t(wordErrorKey(error)));
            },
        });
    }

    function handleDelete() {
        const toastId = startLoadingToast(t('common:status.saving'));
        deleteWord.mutate(word.id, {
            onSuccess: () => {
                resolveLoadingToastSuccess(toastId, t('common:status.word.deletedSuccess'));
                void navigate({ to: '/' });
            },
            onError: (error) => {
                resolveLoadingToastError(toastId, t(wordErrorKey(error)));
            },
        });
    }

    const posLabel = t(partOfSpeechLabelKey(word.partOfSpeech));

    // The footer's main button: Edit on your own word. On a word of someone else: "Clone", or "Open your
    // copy" once the user has one (so a second copy is not made).
    const myCloneId = word.myCloneId;
    const primary: EditorPrimary = isOwn
        ? { label: t('common:buttons.edit'), icon: <PencilSimpleIcon size={18} />, onClick: startEdit }
        : myCloneId
          ? {
                label: t('wordRelated:displayWord.openClone'),
                shortLabel: t('wordRelated:displayWord.openCloneShort'),
                icon: <ArrowSquareOutIcon size={18} />,
                onClick: () => void navigate({ to: '/word/$wordId', params: { wordId: myCloneId } }),
            }
          : {
                label: t('wordRelated:displayWord.clone'),
                icon: <CopyIcon size={18} />,
                disabled: cloneWord.isPending,
                onClick: () => setConfirmingClone(true),
            };

    const returnAction: EditorAction = {
        key: 'return',
        label: t('common:buttons.return'),
        icon: <ArrowLeftIcon size={18} />,
        onClick: goBack,
    };
    // A word of someone else (it came through a followed tag) is view only: no Edit, no Delete — in the
    // footer (desktop and phone) and in the phone's side menu. The backend refuses them anyway (403/401).
    const viewActions: EditorAction[] = isOwn
        ? [
              returnAction,
              {
                  key: 'merge',
                  label: t('wordRelated:displayWord.mergeWith'),
                  icon: <ArrowsMergeIcon size={18} />,
                  onClick: () => setChoosingMerge(true),
              },
              {
                  key: 'delete',
                  label: t('common:buttons.delete'),
                  icon: <TrashIcon size={18} />,
                  variant: 'destructive',
                  onClick: () => setConfirmingDelete(true),
              },
          ]
        : [returnAction];

    // The arrow goes back like the browser's Back button. Only in the view state:
    // while editing, leaving would drop unsaved changes without asking (Cancel exists for that).
    const backArrow = editing ? null : (
        <button
            type="button"
            className="icon-btn"
            aria-label={t('wordRelated:displayWord.back')}
            title={t('wordRelated:displayWord.back')}
            onClick={goBack}
        >
            <ArrowLeftIcon size={18} />
        </button>
    );
    const title = (
        <div className="flex items-center gap-2">
            {backArrow}
            <h1 className="h1">{headline || t('wordRelated:displayWord.titleSimple')}</h1>
        </div>
    );

    // Phone: the word, then the "Detailed view" line under it (the subtitle is left out).
    const header = isMobile ? (
        <div className="flex flex-col gap-1">
            {title}
            <p className="meta">{t('wordRelated:displayWord.titlePos', { currentPoS: posLabel })}</p>
        </div>
    ) : (
        <div className="flex flex-col gap-1">
            <p className="meta">{t('wordRelated:displayWord.titlePos', { currentPoS: posLabel })}</p>
            {title}
            <p className="meta">{t('wordRelated:displayWord.subtitle')}</p>
        </div>
    );

    return (
        <>
            {editing ? (
                <WordForm
                    key={editKey}
                    mode="edit"
                    initialWord={word}
                    onSubmit={handleUpdate}
                    onDelete={() => setConfirmingDelete(true)}
                    submitting={updateWord.isPending}
                    header={header}
                    cancelAction={{
                        key: 'cancel',
                        label: t('common:buttons.cancel'),
                        icon: <XIcon size={18} />,
                        onClick: () => setEditing(false),
                    }}
                />
            ) : (
                <WordViewLayout
                    word={word}
                    tagsHint={tagsHint}
                    header={header}
                    actions={viewActions}
                    primary={primary}
                />
            )}

            {meaningChange?.wordId === word.id && (
                <MeaningChangeDialog
                    proposal={meaningChange.proposal}
                    pending={setWordMeaning.isPending}
                    onKeep={(lock) => answerMeaningChange('keep', lock)}
                    onAccept={(lock) => answerMeaningChange('accept', lock)}
                    onClose={() => setMeaningChange(null)}
                />
            )}

            {choosingMerge && (
                <MergeWithDialog
                    word={word}
                    onClose={() => setChoosingMerge(false)}
                    onPick={(otherId) => void navigate({ to: '/merge', search: { a: word.id, b: otherId } })}
                />
            )}

            <CloneWordDialog
                word={word}
                open={confirmingClone}
                onOpenChange={setConfirmingClone}
                onConfirm={() => {
                    setConfirmingClone(false);
                    handleClone();
                }}
            />

            <ConfirmDialog
                open={confirmingDelete}
                onOpenChange={setConfirmingDelete}
                title={t('common:buttons.confirmDelete', { elementType: posLabel })}
                confirmLabel={t('common:buttons.delete')}
                onConfirm={() => {
                    setConfirmingDelete(false);
                    handleDelete();
                }}
            />
        </>
    );
}

/**
 * "Clone this word?" with the user's own words that match it. The check informs only: Clone works
 * while it runs, and a failed check shows nothing. A component of its own, because the check needs the
 * loaded word. It writes no merge queue row; the user can merge later with "Merge with…" (FC-21).
 */
function CloneWordDialog({
    word,
    open,
    onOpenChange,
    onConfirm,
}: {
    word: WordBE;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
}) {
    const { t } = useTranslation();
    // Asked only while the dialog is open.
    const matches = useWordDuplicates(word, { enabled: open }).data?.matches ?? [];

    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('wordRelated:displayWord.cloneConfirmTitle')}
            description={t('wordRelated:displayWord.cloneConfirmDescription')}
            confirmLabel={t('wordRelated:displayWord.clone')}
            destructive={false}
            onConfirm={onConfirm}
        >
            {matches.length > 0 && <DuplicateNote matches={matches} />}
        </ConfirmDialog>
    );
}

/** The read-only view. A component of its own so the sidebar hook runs after `WordPage`'s early returns. */
function WordViewLayout({
    word,
    tagsHint,
    header,
    actions,
    primary,
}: {
    word: WordBE;
    tagsHint: string;
    header: ReactNode;
    actions: EditorAction[];
    primary?: EditorPrimary;
}) {
    const sections = useWordSidebarSections({ clue: word.clue ?? '', meaning: word.meaning, tags: word.tags, tagsHint });
    const isMobile = useIsMobile();
    // A verb has one card per row: on a desktop each card is as wide as its content, aligned to the left.
    const cardsClass =
        word.partOfSpeech === PartOfSpeech.verb && !isMobile
            ? 'flex flex-col items-start gap-4'
            : translationGridClass(word.partOfSpeech);
    return (
        <WordEditorLayout sections={sections} header={header} actions={actions} primary={primary} readOnly>
            <div className={cn(cardsClass, '[&>*]:max-w-full')}>
                {word.translations.map((translation) => (
                    <TranslationCard
                        key={translation.language}
                        lang={translation.language}
                        pos={word.partOfSpeech}
                        // `WordCaseBE.caseName` is `string` over the wire; the backend only
                        // ever persists real case-name strings, so this is a trusted
                        // narrowing (same as `filterTranslationsByUserLanguages`, `lib/words.ts`).
                        initialCases={translation.cases as WordItem[]}
                        displayOnly
                    />
                ))}
            </div>
        </WordEditorLayout>
    );
}
