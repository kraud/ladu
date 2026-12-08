/**
 * New-word entry (`/addWord/{-$partOfSpeech}`) — a thin wrapper around
 * `WordForm` in create mode. Owns the create lifecycle the hooks
 * deliberately don't: the "Saving…" -> success/error toast morph, the
 * "See details" navigation, and resetting the form so the user stays on this
 * page for the next word (the old app did the same).
 * With `?intake=<row id>` the page is the list mode of word intake (`CompleteWordPage`).
 */
import { useState } from 'react';
import { getRouteApi, Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, ListPlusIcon } from '@phosphor-icons/react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { handoffOf } from '@/features/intake/handoff';
import { StartFromTextCard } from '../start-from-word/StartFromTextCard';
import { kindOfSearch } from '@/features/intake/intakeKind';
import type { IntakeMode } from '@/features/intake/types';
import { CompleteWordPage } from '@/features/intake/pages/CompleteWordPage';
import { useAuthStore } from '@/stores/authStore';
import { WordForm } from '../form-engine/WordForm';
import { useCreateWord } from '../hooks';
import { wordErrorKey } from '../errors';
import type { WordDraft } from '@/features/autocomplete/types';
import type { CreateWordBody, UpdateWordBody } from '../types';
import { partOfSpeechFromRouteParam, partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { resolveLoadingToastError, resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';

const route = getRouteApi('/_protected/addWord/{-$partOfSpeech}');

export function AddWordPage() {
    const { intake, kind } = route.useSearch();
    // The key: another row, or no row, starts a new form.
    return <AddWordOrListWord key={`${kind ?? ''}:${intake ?? ''}`} intake={intake} kind={kindOfSearch(kind)} />;
}

function AddWordOrListWord({ intake, kind }: { intake: string | undefined; kind: IntakeMode }) {
    const userId = useAuthStore((s) => s.user?.id) ?? '';
    // Read once: "Add to list" changes the stored row while the form is still on the screen.
    // A row that is gone, dropped or complete: the normal page.
    const [handoff] = useState(() => (intake ? handoffOf(userId, intake, kind) : undefined));
    return handoff ? <CompleteWordPage handoff={handoff} /> : <NewWordPage />;
}

function NewWordPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const router = useRouter();
    const { partOfSpeech: posParam } = route.useParams();

    // Seeded once from the route param; cleared after a successful create, or
    // when the user changes their mind via "Change word type" (D39), so the
    // next word starts back at the PoS gate — the old app's `resetAll`
    // (`WordForm.tsx:291-305`) cleared the picked PoS too, not just the cards.
    const [partOfSpeech, setPartOfSpeech] = useState(() => partOfSpeechFromRouteParam(posParam));
    const [formKey, setFormKey] = useState(0);
    const [draft, setDraft] = useState<WordDraft | undefined>();

    const createWord = useCreateWord();

    // D37/D38: one heading, tracking the picked type rather than only the
    // route param — before a PoS is picked this doubles as the gate's own
    // title (`PartOfSpeechSelector` renders no heading of its own). No
    // subtitle: the page matches Tags and Review (a title only).
    const title = partOfSpeech
        ? t('wordRelated:addWordPage.title', { currentPoS: t(partOfSpeechLabelKey(partOfSpeech)) })
        : t('wordRelated:addWordPage.titleDefault');

    function resetToGate() {
        setPartOfSpeech(undefined);
        setDraft(undefined);
        setFormKey((key) => key + 1);
    }

    // "Create draft" in the start section (Slice G): the form opens on the draft's part of speech with one
    // filled card per chosen word. Cleared with the form (`resetToGate`).
    function handleDraft(next: WordDraft) {
        setDraft(next);
        setPartOfSpeech(next.partOfSpeech as PartOfSpeech);
        setFormKey((key) => key + 1);
    }

    function save(body: CreateWordBody | UpdateWordBody, onSaved: (wordId: string, toastId: ReturnType<typeof startLoadingToast>) => void) {
        const toastId = startLoadingToast(t('common:status.saving'));
        createWord.mutate(draft?.meaning ? { ...body, meaning: draft.meaning } : body, {
            onSuccess: (word) => onSaved(word.id, toastId),
            onError: (error) => {
                resolveLoadingToastError(toastId, t(wordErrorKey(error)));
            },
        });
    }

    function handleSubmit(body: CreateWordBody | UpdateWordBody) {
        save(body, (wordId, toastId) => {
            resolveLoadingToastSuccess(toastId, t('wordRelated:addWordPage.toastCreateSuccess'), {
                label: t('common:buttons.clickToSeeDetailsWord'),
                onClick: () => void navigate({ to: '/word/$wordId', params: { wordId } }),
            });
            resetToGate();
        });
    }

    function handleSaveAndMerge(body: CreateWordBody, matchId: string) {
        save(body, async (wordId, toastId) => {
            resolveLoadingToastSuccess(toastId, t('wordRelated:addWordPage.toastCreateSuccess'));
            // The new word's page takes the place of the form, under the merge screen: "Cancel" and the
            // Back button show the saved word, not an empty form. `router`: this page is gone after the
            // first step.
            await router.navigate({ to: '/word/$wordId', params: { wordId }, replace: true });
            await router.navigate({ to: '/merge', search: { a: matchId, b: wordId } });
        });
    }

    return (
        <WordForm
            key={formKey}
            mode="create"
            defaultPartOfSpeech={partOfSpeech}
            onSubmit={handleSubmit}
            onSaveAndMerge={handleSaveAndMerge}
            onChangePartOfSpeech={resetToGate}
            onPartOfSpeechChange={setPartOfSpeech}
            onStartDraft={handleDraft}
            startAction={
                <Link to="/add-words" className={cn(buttonVariants({ variant: 'link' }), 'h-auto self-start p-0')}>
                    <ListPlusIcon weight="bold" />
                    {t('wordRelated:addWordsPage.link')}
                </Link>
            }
            startAside={<StartFromTextCard />}
            initialDraft={draft}
            submitting={createWord.isPending}
            header={({ requestChangePartOfSpeech }) => (
                <div className="flex items-center gap-2">
                    {/* A picked-but-unsaved word goes back to the type gate; at the gate, back to Words. */}
                    {requestChangePartOfSpeech ? (
                        <button
                            type="button"
                            className="icon-btn"
                            aria-label={t('wordRelated:addWordPage.backToType')}
                            title={t('wordRelated:addWordPage.backToType')}
                            onClick={requestChangePartOfSpeech}
                        >
                            <ArrowLeftIcon size={18} />
                        </button>
                    ) : (
                        <Link
                            to="/words"
                            className="icon-btn"
                            aria-label={t('wordRelated:addWordPage.back')}
                            title={t('wordRelated:addWordPage.back')}
                        >
                            <ArrowLeftIcon size={18} />
                        </Link>
                    )}
                    <h1 className="h1">{title}</h1>
                </div>
            )}
        />
    );
}
