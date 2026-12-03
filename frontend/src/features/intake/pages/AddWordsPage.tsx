/**
 * `/add-words`, "Add all words from a list" (.context/plans/word-intake-3-paste-list.md): a wizard with
 * one stage on the screen. Its state is in the browser (`intakeState.ts`).
 */
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowCounterClockwiseIcon, ListPlusIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageTitle } from '@/components/common/PageTitle';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { SUPPORTED_LANGUAGE_LABELS } from '@/lib/language';
import { useAuthStore } from '@/stores/authStore';
import { IntakeStepper } from '../components/IntakeStepper';
import { useBuildDrafts, useResolveIntake } from '../hooks';
import { AUTO, draftRequest, initialState, isEmpty, useIntakeState } from '../intakeState';
import { parseList } from '../parseList';
import { MeaningStage } from '../stages/MeaningStage';
import { PartOfSpeechStage } from '../stages/PartOfSpeechStage';
import { PasteStage } from '../stages/PasteStage';

export function AddWordsPage() {
    const { t } = useTranslation();
    const user = useAuthStore((s) => s.user);
    const accountLanguages = (user?.languages ?? []).filter((label) => SUPPORTED_LANGUAGE_LABELS.includes(label));
    const [state, dispatch] = useIntakeState(user?.id ?? '', accountLanguages);
    const resolve = useResolveIntake();
    const build = useBuildDrafts();
    const [confirming, setConfirming] = useState(false);
    const pending = resolve.isPending || build.isPending;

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

    function startOver() {
        resolve.reset();
        build.reset();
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
            {/* The summary stage is the next slice (3a-6): for now only the way back. */}
            {state.stage === 'summary' && (
                <StickyFooter>
                    <Button type="button" variant="outline" onClick={() => dispatch({ type: 'goTo', stage: 'meaning' })}>
                        {t('wordRelated:addWordsPage.previous')}
                    </Button>
                </StickyFooter>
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
