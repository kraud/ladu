/**
 * `/add-words`, "Add all words from a list", and `/add-words-from-text`, "Add all words from a text"
 * (.context/features/word-intake.md, "Paste a list", "Paste a text"): a wizard with one stage on the screen.
 * The two pages are this component with a `mode`; each has its own state in the browser (`intakeState.ts`).
 * The text page has three views (`viewOf`): Input with no step list; the automatic result, after "Get words
 * automatically" ran the whole pipeline (`useAutoFinish`); and the stages with the step list ("Go through the
 * steps", on the result or in the caret of the Input button).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowCounterClockwiseIcon, ListPlusIcon, SparkleIcon, TextAaIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageTitle } from '@/components/common/PageTitle';
import { Button, buttonVariants } from '@/components/ui/button';
import { SidebarLayout, SidebarTrigger, type SidebarSection } from '@/components/layout/sidebar/SidebarLayout';
import { getApiErrorMessage } from '@/api/types';
import { demoCodeErrorKey } from '@/features/demo/errors';
import { useIsDemo } from '@/features/demo/hooks';
import { GENERIC_ERROR_KEY, tagErrorKey } from '@/features/tags/errors';
import { SUPPORTED_LANGUAGE_LABELS } from '@/lib/language';
import { cn } from '@/lib/utils';
import { resolveLoadingToastError, resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';
import { useAuthStore } from '@/stores/authStore';
import { useIsMobile } from '@/lib/useMediaQuery';
import { IntakeStepper } from '../components/IntakeStepper';
import { lookupRequest, selectedKeys } from '../chooseWords';
import { StageTextPanel } from '../components/StageTextPanel';
import { useBuildDrafts, useExtractText, useResolveIntake, useSaveBatch } from '../hooks';
import { IntakeKindContext } from '../intakeKind';
import { AUTO, draftRequest, initialState, isEmpty, lookupCurrent, useIntakeState, canReturnToResult, viewOf } from '../intakeState';
import { parseList } from '../parseList';
import { AutoRunScreen } from '../components/AutoRunScreen';
import { AutoResultView } from '../stages/AutoResultView';
import { MeaningStage } from '../stages/MeaningStage';
import { ChooseWordsStage } from '../stages/ChooseWordsStage';
import { PartOfSpeechStage } from '../stages/PartOfSpeechStage';
import { PasteStage } from '../stages/PasteStage';
import { SummaryStage } from '../stages/SummaryStage';
import { batchItem } from '../saveBody';
import { summarize } from '../summary';
import type { BatchBody, IntakeMode, TagChoice } from '../types';
import { autoRunValue, useAutoFinish } from '../useAutoFinish';

const LABEL_USED = 'You already have a tag with this label.';

/** `/add-words`: the words of a list. */
export const AddWordsPage = () => <IntakePage mode="list" />;

/** `/add-words-from-text`: the words of a pasted text. */
export const AddWordsFromTextPage = () => <IntakePage mode="text" />;

function IntakePage({ mode }: { mode: IntakeMode }) {
    const { t } = useTranslation();
    const user = useAuthStore((s) => s.user);
    const accountLanguages = (user?.languages ?? []).filter((label) => SUPPORTED_LANGUAGE_LABELS.includes(label));
    const [state, dispatch] = useIntakeState(user?.id ?? '', accountLanguages, mode);
    const phone = useIsMobile();
    const resolve = useResolveIntake();
    const auto = useAutoFinish(state, dispatch);
    const extract = useExtractText();
    const build = useBuildDrafts();
    const save = useSaveBatch(user?.id ?? '', mode);
    const isDemo = useIsDemo();
    const navigate = useNavigate();
    const [confirming, setConfirming] = useState(false);
    const [confirmingMerge, setConfirmingMerge] = useState(false);
    /** A tap on a word of the text panel on the meaning or summary stage: the stage opens the tab of the card or row and shows it. */
    const [focusRequest, setFocusRequest] = useState<{ rowId: string; nonce: number; stage: string }>();
    // A tap on the text counts for its own stage only: the next stage must not jump to that word.
    if (focusRequest && focusRequest.stage !== state.stage) setFocusRequest(undefined);
    const { tag, linkMatches, dismissIncomplete, dismissNotFound } = state;
    const isText = mode === 'text';
    /** The list page always shows the steps. */
    const view = isText ? viewOf(state) : 'steps';
    /** Text mode: the words of the text are on the way, by either path. */
    const finding = auto.running || extract.isPending;
    const pending = resolve.isPending || finding || build.isPending || save.isPending;
    /** A save can end after the user left the page: do not pull them back. */
    const onPage = useRef(true);
    useEffect(() => {
        onPage.current = true;
        return () => {
            onPage.current = false;
        };
    }, []);
    const summary = state.stage === 'summary' ? summarize(state) : undefined;
    /** The translations with practice history that the merges delete. */
    const historyLost = summary
        ? [...summary.fresh, ...summary.have].reduce((sum, entry) => sum + (entry.merge?.historyLost ?? 0), 0)
        : 0;

    function findWords() {
        // The text page runs the whole pipeline and opens the automatic result.
        if (isText) {
            extract.reset();
            auto.run('paste');
            return;
        }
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

    /** Text mode, the manual path: find the words only, then "Choose words" with the step list. */
    function findByHand() {
        auto.reset();
        const { language, pasteText: text } = state;
        extract.mutate(
            { language, text },
            {
                onSuccess: ({ rows, tokens }) => {
                    dispatch({ type: 'extracted', rows, tokens, text });
                    // Kept also on stage 1, so that a way back there still has the step list.
                    dispatch({ type: 'setView', view: 'steps' });
                },
            },
        );
    }

    /** Text mode: the ticked words of "Choose words" go to `resolve` as base forms. */
    function lookUp() {
        // No tick and no base form changed since the last lookup: its answers, and the words built from them, stay.
        if (lookupCurrent(state)) {
            dispatch({ type: 'goTo', stage: state.listPartOfSpeech === AUTO ? 'partOfSpeech' : 'meaning' });
            return;
        }
        const { items, forms } = lookupRequest(state);
        resolve.mutate(
            { language: state.language, targetLanguages: state.targetLanguages, items },
            { onSuccess: (answers) => dispatch({ type: 'resolved', items: answers, forms }) },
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
            return entry && (entry.decision !== 'skip' || entry.match) ? [batchItem(entry)] : [];
        });
        const body: BatchBody = { items };
        if (tag.kind === 'new') body.tag = { label: tag.label.trim(), visibility: isDemo ? 'Private' : tag.visibility };
        if (tag.kind === 'existing' && tag.tag) body.tag = { id: tag.tag.id };
        if (body.tag) body.linkMatches = linkMatches;

        const toastId = startLoadingToast(t('common:status.saving'));
        // The promise, not the callbacks of `mutate`: the toast must end also when the page is gone.
        save.mutateAsync(body).then(
            (result) => {
                resolveLoadingToastSuccess(toastId, t('wordRelated:addWordsPage.summary.saved', { count: result.saved.length + result.mergedCount }));
                if (!onPage.current) return;
                if (result.tag) void navigate({ to: '/tag/$tagId', params: { tagId: result.tag.id } });
                else void navigate({ to: '/words' });
            },
            (error: unknown) => {
                // "Item <n>: …" of a merge: the own word changed. Its choices go, and the user makes them again.
                const index = /^Item (\d+):/.exec(getApiErrorMessage(error) ?? '')?.[1];
                const refused = index === undefined ? undefined : body.items[Number(index)];
                if (refused?.decision === 'merge') {
                    const entry = decided.find((candidate) => candidate.match?.word.id === refused.mergeWith && candidate.merge);
                    if (entry) dispatch({ type: 'setMerge', rowId: entry.row.id, version: entry.row.version, merge: undefined });
                    resolveLoadingToastError(toastId, t('wordRelated:addWordsPage.merge.refused'));
                    return;
                }
                const key = demoCodeErrorKey(error) ?? tagErrorKey(error);
                resolveLoadingToastError(toastId, t(key === GENERIC_ERROR_KEY ? 'wordRelated:addWordsPage.summary.failed' : key));
            },
        );
    }

    /** The save of the summary and of the automatic result: one rule for both. */
    const onTagChange = (next: TagChoice) => {
        save.reset();
        dispatch({ type: 'setSaveOptions', options: { tag: next } });
    };
    const labelError = getApiErrorMessage(save.error) === LABEL_USED ? t('tags:apiErrors.labelAlreadyInUse') : undefined;
    // `isSuccess`: the page is still on the screen while the next one loads.
    const saving = save.isPending || save.isSuccess;
    const onSave = () => (historyLost > 0 ? setConfirmingMerge(true) : saveWords());

    function startOver() {
        resolve.reset();
        auto.reset();
        extract.reset();
        build.reset();
        save.reset();
        dispatch({ type: 'reset', state: initialState(accountLanguages, state.language, mode) });
        setConfirming(false);
    }

    // The text panel: the pasted text, next to the stage. Only the text page has it, and only on the stages that use it.
    const panelSections: SidebarSection[] = [];
    const hasPanel = state.stage !== 'paste' && view === 'steps';
    if (isText && hasPanel && state.extract?.text !== undefined && state.extract.tokens) {
        panelSections.push({
            id: 'text',
            label: t('wordRelated:textPanel.title'),
            icon: <TextAaIcon size={16} />,
            count: selectedKeys(state).length,
            content: (
                <StageTextPanel
                    state={state}
                    dispatch={dispatch}
                    pending={resolve.isPending || auto.running}
                    summary={summary}
                    onShow={(rowId) => setFocusRequest({ rowId, nonce: Date.now(), stage: state.stage })}
                />
            ),
        });
    }

    const title = t(`wordRelated:addWordsPage.${isText ? 'titleText' : 'title'}`);
    // On a phone the header buttons have a row of their own, so the title keeps the width.
    const buttonRow = phone && (panelSections.length > 0 || !isEmpty(state));
    /** The steps view of a text, after stage 1: "Finish automatically" runs the pipeline from the current stage (stage 1 has its own button). */
    const canFinish = isText && view === 'steps' && state.stage !== 'paste';
    const part = extract.isPending ? 'extract' : auto.part;
    // With 2 or more groups, the line counts the words ("Building words: 100 of 250").
    const group = auto.progress?.group;
    const progress = part && (group && group.groups > 1 && part !== 'extract'
        ? t(`wordRelated:addWordsPage.auto.step.${part}Count`, { done: group.done, total: group.total })
        : t(`wordRelated:addWordsPage.auto.step.${part}`));
    const header = (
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
                {/* A minimum width: in a narrow column (the text panel docked) the buttons go under the title. */}
                <PageTitle icon={isText ? TextAaIcon : ListPlusIcon} className="min-w-[min(100%,20rem)] flex-1">
                    {title}
                </PageTitle>
                {/* On a phone it has its own full-width row under the title. */}
                {canFinish && (
                    <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className={cn(phone && 'w-full')}
                        disabled={pending}
                        aria-busy={auto.running || undefined}
                        onClick={() => auto.run(state.stage)}
                    >
                        <SparkleIcon weight="bold" />
                        {t('wordRelated:addWordsPage.auto.finish')}
                    </Button>
                )}
                {/* On a phone: "Start over" takes the row, or shares it with the text button, half each. */}
                <div className={buttonRow ? 'flex w-full gap-2 *:flex-1' : 'contents'}>
                    {panelSections.length > 0 && (
                        <SidebarTrigger label={t('wordRelated:textPanel.show')} className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'gap-1.5')}>
                            <TextAaIcon weight="bold" />
                            {t('wordRelated:textPanel.show')}
                        </SidebarTrigger>
                    )}
                    {!isEmpty(state) && (
                        <Button
                            type="button"
                            variant={buttonRow ? 'outline' : 'ghost'}
                            size={buttonRow ? 'lg' : 'sm'}
                            disabled={pending}
                            onClick={() => setConfirming(true)}
                        >
                            <ArrowCounterClockwiseIcon weight="bold" />
                            {t('wordRelated:addWordsPage.startOver')}
                        </Button>
                    )}
                </div>
            </div>
            {/* The part of the run that works now; hidden, but still in the page, while nothing runs. */}
            {canFinish && <p role="status" className={cn('hint text-sm', !progress && 'sr-only')}>{progress}</p>}
        </header>
    );
    const pasteStage = (
        <PasteStage
            state={state}
            dispatch={dispatch}
            accountLanguages={accountLanguages}
            pending={isText ? finding : resolve.isPending}
            failed={isText ? auto.from === 'paste' || extract.isError : resolve.isError}
            onFind={findWords}
            onSteps={isText ? findByHand : undefined}
            // The path that failed. The list page has one only.
            onRetry={!isText ? findWords : extract.isError ? findByHand : auto.retry}
            progress={progress}
            onReturn={isText && canReturnToResult(state) ? () => {
                auto.reset();
                dispatch({ type: 'goTo', stage: 'summary' });
            } : undefined}
        />
    );
    const steps = (
        <>
            {/* Not inside the fieldset below: there, Chromium gives the step list (a size container) no box after
                every second change of the stage. It is off during a run through `pending`. */}
            <IntakeStepper
                stage={state.stage}
                reached={state.reached ?? state.stage}
                listPartOfSpeech={state.listPartOfSpeech}
                mode={mode}
                // `isSuccess`: the save is done and the next page is not there yet.
                disabled={pending || save.isSuccess}
                onGo={(stage) => dispatch({ type: 'goTo', stage })}
            />
            {/* A run of "Finish automatically" failed: nothing changed. (Stage 1 shows its own alert.) */}
            {auto.from !== undefined && auto.from !== 'paste' && (
                <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-(--danger)">
                    {t('wordRelated:addWordsPage.auto.failed')}
                    <Button type="button" variant="outline" size="sm" onClick={auto.retry}>
                        {t('wordRelated:addWordsPage.auto.retry')}
                    </Button>
                </div>
            )}

            {/* While the words are found no control of a stage works: the answer replaces the state. */}
            <fieldset disabled={finding} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                {state.stage === 'paste' && pasteStage}
                {state.stage === 'choose' && <ChooseWordsStage state={state} dispatch={dispatch} pending={resolve.isPending} failed={resolve.isError} onLookUp={lookUp} />}
                {state.stage === 'partOfSpeech' && <PartOfSpeechStage state={state} dispatch={dispatch} focusRequest={focusRequest} />}
                {state.stage === 'meaning' && (
                    <MeaningStage
                        state={state}
                        dispatch={dispatch}
                        pending={build.isPending}
                        progress={build.progress}
                        slow={build.slow}
                        failed={build.isError}
                        onBuild={buildWords}
                        focusRequest={focusRequest}
                    />
                )}
                {summary && (
                    <SummaryStage
                        summary={summary}
                        language={state.language}
                        targetLanguages={state.targetLanguages}
                        dispatch={dispatch}
                        tag={tag}
                        onTagChange={onTagChange}
                        labelError={labelError}
                        linkMatches={linkMatches}
                        dismissIncomplete={dismissIncomplete}
                        dismissNotFound={dismissNotFound}
                        summaryTab={state.summaryTab}
                        choosePartOfSpeech={state.listPartOfSpeech === AUTO}
                        saving={saving}
                        onSave={onSave}
                        focusRequest={focusRequest}
                        marked={state.mode === 'text'}
                    />
                )}
            </fieldset>
        </>
    );
    const content = (
        // `relative`: the loading of the automatic run covers this area only, not the page title.
        <div className={cn('relative flex flex-col gap-4', auto.running && 'min-h-[60dvh]')}>
            {auto.running && (
                <AutoRunScreen
                    step={progress ?? t('wordRelated:addWordsPage.paste.finding')}
                    value={auto.progress && autoRunValue(auto.progress)}
                    note={auto.progress?.slow ? t('wordRelated:addWordsPage.auto.estonianSlow') : undefined}
                />
            )}
            {view === 'input' && pasteStage}
            {view === 'auto' && summary && (
                <AutoResultView
                    state={state}
                    summary={summary}
                    dispatch={dispatch}
                    onTagChange={onTagChange}
                    labelError={labelError}
                    saving={saving}
                    onSave={onSave}
                />
            )}
            {view === 'steps' && steps}

            <ConfirmDialog
                open={confirmingMerge}
                onOpenChange={setConfirmingMerge}
                title={t('wordRelated:merge.confirmTitle')}
                description={t('wordRelated:compare.historyLost', { count: historyLost })}
                confirmLabel={t('wordRelated:addWordsPage.merge.saveAndMerge')}
                onConfirm={() => {
                    setConfirmingMerge(false);
                    saveWords();
                }}
            />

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

    return (
        <IntakeKindContext.Provider value={mode}>
            {isText ? (
                <SidebarLayout
                    id="intakeText"
                    width="fluid"
                    label={t('wordRelated:textPanel.title')}
                    labelIcon={<TextAaIcon size={18} />}
                    sections={panelSections}
                    header={header}
                >
                    {content}
                </SidebarLayout>
            ) : (
                <div className="flex flex-col gap-4">
                    {header}
                    {content}
                </div>
            )}
        </IntakeKindContext.Provider>
    );
}
