/**
 * `/add-words`, "Add all words from a list" (.context/plans/word-intake-3-paste-list.md): a wizard with
 * one stage on the screen. Its state is in the browser (`intakeState.ts`).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowCounterClockwiseIcon, ListPlusIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageTitle } from '@/components/common/PageTitle';
import { Button } from '@/components/ui/button';
import { getApiErrorMessage } from '@/api/types';
import { demoCodeErrorKey } from '@/features/demo/errors';
import { useIsDemo } from '@/features/demo/hooks';
import { GENERIC_ERROR_KEY, tagErrorKey } from '@/features/tags/errors';
import { SUPPORTED_LANGUAGE_LABELS } from '@/lib/language';
import { resolveLoadingToastError, resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';
import { useAuthStore } from '@/stores/authStore';
import { IntakeStepper } from '../components/IntakeStepper';
import { NO_TAG, type TagChoice } from '../components/IntakeTagPicker';
import { useBuildDrafts, useResolveIntake, useSaveBatch } from '../hooks';
import { AUTO, draftRequest, initialState, isEmpty, useIntakeState } from '../intakeState';
import { parseList } from '../parseList';
import { MeaningStage } from '../stages/MeaningStage';
import { PartOfSpeechStage } from '../stages/PartOfSpeechStage';
import { PasteStage } from '../stages/PasteStage';
import { SummaryStage } from '../stages/SummaryStage';
import { batchItem } from '../saveBody';
import { summarize } from '../summary';
import type { BatchBody } from '../types';

const LABEL_USED = 'You already have a tag with this label.';

export function AddWordsPage() {
    const { t } = useTranslation();
    const user = useAuthStore((s) => s.user);
    const accountLanguages = (user?.languages ?? []).filter((label) => SUPPORTED_LANGUAGE_LABELS.includes(label));
    const [state, dispatch] = useIntakeState(user?.id ?? '', accountLanguages);
    const resolve = useResolveIntake();
    const build = useBuildDrafts();
    const save = useSaveBatch(user?.id ?? '');
    const isDemo = useIsDemo();
    const navigate = useNavigate();
    const [tag, setTag] = useState<TagChoice>(NO_TAG);
    const [linkMatches, setLinkMatches] = useState(true);
    const [confirming, setConfirming] = useState(false);
    const pending = resolve.isPending || build.isPending || save.isPending;
    /** A save can end after the user left the page: do not pull them back. */
    const onPage = useRef(true);
    useEffect(() => {
        onPage.current = true;
        return () => {
            onPage.current = false;
        };
    }, []);
    const summary = state.stage === 'summary' ? summarize(state) : undefined;

    function findWords() {
        const fixed = state.listPartOfSpeech === AUTO ? undefined : state.listPartOfSpeech;
        resolve.mutate(
            {
                language: state.language,
                targetLanguages: state.targetLanguages,
                items: parseList(state.text).words.map((text) => ({ text, ...(fixed ? { partOfSpeech: fixed } : {}) })),
            },
            { onSuccess: (items) => dispatch({ type: 'resolved', items }) },
        );
    }

    function buildWords() {
        const { sent, items } = draftRequest(state);
        // Nothing changed since the last build: no call.
        if (items.length === 0) {
            dispatch({ type: 'goTo', stage: 'summary' });
            return;
        }
        build.mutate(items, { onSuccess: (answers) => dispatch({ type: 'drafted', sent, answers }) });
    }

    function saveWords() {
        if (!summary) return;
        const decided = [...summary.fresh, ...summary.have];
        // The skipped words that the user has go too: the server finds them again, to give them the tag.
        const items = state.rows.flatMap((row) => {
            const entry = decided.find((candidate) => candidate.row.id === row.id);
            return entry && (entry.decision === 'add' || entry.match) ? [batchItem(entry)] : [];
        });
        const body: BatchBody = { items };
        if (tag.kind === 'new') body.tag = { label: tag.label.trim(), visibility: isDemo ? 'Private' : tag.visibility };
        if (tag.kind === 'existing' && tag.tag) body.tag = { id: tag.tag.id };
        if (body.tag) body.linkMatches = linkMatches;

        const toastId = startLoadingToast(t('common:status.saving'));
        // The promise, not the callbacks of `mutate`: the toast must end also when the page is gone.
        save.mutateAsync(body).then(
            (result) => {
                resolveLoadingToastSuccess(toastId, t('wordRelated:addWordsPage.summary.saved', { count: result.saved.length }));
                if (!onPage.current) return;
                if (result.tag) void navigate({ to: '/tag/$tagId', params: { tagId: result.tag.id } });
                else void navigate({ to: '/words' });
            },
            (error: unknown) => {
                const key = demoCodeErrorKey(error) ?? tagErrorKey(error);
                resolveLoadingToastError(toastId, t(key === GENERIC_ERROR_KEY ? 'wordRelated:addWordsPage.summary.failed' : key));
            },
        );
    }

    function startOver() {
        resolve.reset();
        build.reset();
        save.reset();
        setTag(NO_TAG);
        dispatch({ type: 'reset', state: initialState(accountLanguages, state.language) });
        setConfirming(false);
    }

    return (
        <div className="flex flex-col gap-4">
            <header className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        to="/addWord/{-$partOfSpeech}"
                        className="icon-btn"
                        aria-label={t('wordRelated:addWordsPage.back')}
                        title={t('wordRelated:addWordsPage.back')}
                    >
                        <ArrowLeftIcon size={18} />
                    </Link>
                    <PageTitle icon={ListPlusIcon} className="flex-1">{t('wordRelated:addWordsPage.title')}</PageTitle>
                    {!isEmpty(state) && (
                        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setConfirming(true)}>
                            <ArrowCounterClockwiseIcon weight="bold" />
                            {t('wordRelated:addWordsPage.startOver')}
                        </Button>
                    )}
                </div>
                <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.subtitle')}</p>
            </header>

            <IntakeStepper stage={state.stage} listPartOfSpeech={state.listPartOfSpeech} />

            {state.stage === 'paste' && (
                <PasteStage
                    state={state}
                    dispatch={dispatch}
                    accountLanguages={accountLanguages}
                    pending={resolve.isPending}
                    failed={resolve.isError}
                    onFind={findWords}
                />
            )}
            {state.stage === 'partOfSpeech' && <PartOfSpeechStage state={state} dispatch={dispatch} />}
            {state.stage === 'meaning' && (
                <MeaningStage state={state} dispatch={dispatch} pending={build.isPending} failed={build.isError} onBuild={buildWords} />
            )}
            {summary && (
                <SummaryStage
                    summary={summary}
                    dispatch={dispatch}
                    tag={tag}
                    onTagChange={(next) => {
                        save.reset();
                        setTag(next);
                    }}
                    labelError={getApiErrorMessage(save.error) === LABEL_USED ? t('tags:apiErrors.labelAlreadyInUse') : undefined}
                    linkMatches={linkMatches}
                    onLinkMatchesChange={setLinkMatches}
                    // `isSuccess`: the page is still on the screen while the next one loads.
                    saving={save.isPending || save.isSuccess}
                    onSave={saveWords}
                />
            )}

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={t('wordRelated:addWordsPage.startOverTitle')}
                description={t('wordRelated:addWordsPage.startOverText')}
                confirmLabel={t('wordRelated:addWordsPage.startOverConfirm')}
                onConfirm={startOver}
            />
        </div>
    );
}
