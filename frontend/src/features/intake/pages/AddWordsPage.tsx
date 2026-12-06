/**
 * `/add-words`, "Add all words from a list", and `/add-words-from-text`, "Add all words from a text"
 * (.context/features/word-intake.md, "Paste a list", "Paste a text"): a wizard with one stage on the screen.
 * The two pages are this component with a `mode`; each has its own state in the browser (`intakeState.ts`).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowCounterClockwiseIcon, ListPlusIcon, TextAaIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageTitle } from '@/components/common/PageTitle';
import { Button, buttonVariants } from '@/components/ui/button';
import { SidebarLayout, SidebarTrigger, type SidebarSection } from '@/components/layout/sidebar/SidebarLayout';
import { getApiErrorMessage } from '@/api/types';
import { demoCodeErrorKey } from '@/features/demo/errors';
import { useIsDemo } from '@/features/demo/hooks';
import { GENERIC_ERROR_KEY, tagErrorKey } from '@/features/tags/errors';
import { SUPPORTED_LANGUAGE_LABELS, htmlLangByI18nCode, languageByLabel } from '@/lib/language';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { resolveLoadingToastError, resolveLoadingToastSuccess, startLoadingToast } from '@/lib/toast';
import { useAuthStore } from '@/stores/authStore';
import { IntakeStepper } from '../components/IntakeStepper';
import { baseKeyOf, blockedRows, lookupRequest, selectedKeys } from '../chooseWords';
import { PartOfSpeechLegend } from '../components/PartOfSpeechLegend';
import { TextPanel, type WordMark } from '../components/TextPanel';
import { TextPanelBody } from '../components/TextPanelBody';
import { partOfSpeechColor, partOfSpeechRank } from '../partOfSpeechColor';
import { useBuildDrafts, useExtractText, useResolveIntake, useSaveBatch } from '../hooks';
import { IntakeKindContext } from '../intakeKind';
import { AUTO, draftRequest, initialState, isEmpty, useIntakeState } from '../intakeState';
import { parseList } from '../parseList';
import { MeaningStage } from '../stages/MeaningStage';
import { ChooseWordsStage } from '../stages/ChooseWordsStage';
import { PartOfSpeechStage } from '../stages/PartOfSpeechStage';
import { PasteStage } from '../stages/PasteStage';
import { SummaryStage } from '../stages/SummaryStage';
import { batchItem } from '../saveBody';
import { summarize } from '../summary';
import type { BatchBody, IntakeMode } from '../types';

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
    const resolve = useResolveIntake();
    const extract = useExtractText();
    const build = useBuildDrafts();
    const save = useSaveBatch(user?.id ?? '', mode);
    const isDemo = useIsDemo();
    const navigate = useNavigate();
    const [confirming, setConfirming] = useState(false);
    const [confirmingMerge, setConfirmingMerge] = useState(false);
    const { tag, linkMatches, dismissIncomplete, dismissNotFound } = state;
    const isText = mode === 'text';
    const pending = resolve.isPending || extract.isPending || build.isPending || save.isPending;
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
        if (isText) {
            const text = state.pasteText;
            extract.mutate({ language: state.language, text }, { onSuccess: ({ rows, tokens }) => dispatch({ type: 'extracted', rows, tokens, text }) });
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

    /** Text mode: the ticked words of "Choose words" go to `resolve` as base forms. */
    function lookUp() {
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

    function startOver() {
        resolve.reset();
        extract.reset();
        build.reset();
        save.reset();
        dispatch({ type: 'reset', state: initialState(accountLanguages, state.language, mode) });
        setConfirming(false);
    }

    // The text panel: the pasted text, next to the stage. Only the text page has it, and only on the stages that use it.
    const extractState = state.extract;
    const panelSections: SidebarSection[] = [];
    const panelStage = state.stage === 'choose' || state.stage === 'partOfSpeech';
    if (isText && panelStage && extractState?.text !== undefined && extractState.tokens) {
        const rows = new Map(extractState.rows.map((row) => [row.id, row]));
        const ticked = new Set(extractState.ticked);
        const choices = extractState.choices;
        const intakeRows = new Map(state.rows.map((row) => [row.id, row]));
        /** The card of the stage that a word of the text leads to: its row, when the row is ticked and was looked up. */
        const cardOf = (rowId: string) => {
            const row = rows.get(rowId);
            return row && ticked.has(rowId) ? intakeRows.get(baseKeyOf(row, choices)) : undefined;
        };
        const onChoose = state.stage === 'choose';
        const marks = {
            // "Choose words": the ticks.
            choose: (rowId: string): WordMark =>
                ticked.has(rowId) ? 'selected' : rows.get(rowId)?.group === 'common' ? 'common' : 'plain',
            // "Part of speech": the colour of the part of speech of the card.
            partOfSpeech: (rowId: string): WordMark => {
                const card = cardOf(rowId);
                if (!card) return rows.get(rowId)?.group === 'common' ? 'common' : 'plain';
                const name = card.partOfSpeech ? t(partOfSpeechLabelKey(card.partOfSpeech as PartOfSpeech)) : t('wordRelated:addWordsPage.partOfSpeech.unassigned');
                return {
                    color: partOfSpeechColor(card.partOfSpeech),
                    label: card.dropped ? `${name}, ${t('wordRelated:addWordsPage.partOfSpeech.dropped')}` : name,
                    struck: card.dropped,
                };
            },
        };
        const blocked = blockedRows(state);
        const present = [...new Set(state.rows.flatMap((row) => (row.partOfSpeech ? [row.partOfSpeech] : [])))]
            .sort((a, b) => partOfSpeechRank(a) - partOfSpeechRank(b));
        panelSections.push({
            id: 'text',
            label: t('wordRelated:textPanel.title'),
            icon: <TextAaIcon size={16} />,
            count: selectedKeys(state).length,
            content: (
                <TextPanelBody
                    hint={t(`wordRelated:textPanel.hint.${onChoose ? 'choose' : 'partOfSpeech'}`)}
                    legend={onChoose ? undefined : <PartOfSpeechLegend partsOfSpeech={present} hasNone={state.rows.some((row) => !row.partOfSpeech)} />}
                >
                    {(go) => (
                        <TextPanel
                            text={extractState.text!}
                            tokens={extractState.tokens!}
                            lang={htmlLangByI18nCode(languageByLabel(state.language)?.i18n)}
                            markOf={onChoose ? marks.choose : marks.partOfSpeech}
                            disabledOf={onChoose ? (rowId) => resolve.isPending || blocked(rows.get(rowId)!) : undefined}
                            interactiveOf={onChoose ? undefined : (rowId) => cardOf(rowId) !== undefined}
                            onWord={onChoose ? (rowId) => dispatch({ type: 'toggleTick', rowId }) : (rowId) => go(cardOf(rowId)?.id)}
                        />
                    )}
                </TextPanelBody>
            ),
        });
    }

    const title = t(`wordRelated:addWordsPage.${isText ? 'titleText' : 'title'}`);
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
                <PageTitle icon={isText ? TextAaIcon : ListPlusIcon} className="flex-1">
                    {title}
                </PageTitle>
                {panelSections.length > 0 && (
                    <SidebarTrigger label={t('wordRelated:textPanel.title')} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}>
                        <TextAaIcon weight="bold" />
                        {t('wordRelated:textPanel.title')}
                    </SidebarTrigger>
                )}
                {!isEmpty(state) && (
                    <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setConfirming(true)}>
                        <ArrowCounterClockwiseIcon weight="bold" />
                        {t('wordRelated:addWordsPage.startOver')}
                    </Button>
                )}
            </div>
        </header>
    );
    const content = (
        <>

            <IntakeStepper
                stage={state.stage}
                reached={state.reached ?? state.stage}
                listPartOfSpeech={state.listPartOfSpeech}
                mode={mode}
                // `isSuccess`: the save is done and the next page is not there yet.
                disabled={pending || save.isSuccess}
                onGo={(stage) => dispatch({ type: 'goTo', stage })}
            />

            {state.stage === 'paste' && (
                <PasteStage
                    state={state}
                    dispatch={dispatch}
                    accountLanguages={accountLanguages}
                    pending={isText ? extract.isPending : resolve.isPending}
                    failed={isText ? extract.isError : resolve.isError}
                    onFind={findWords}
                />
            )}
            {state.stage === 'choose' && <ChooseWordsStage state={state} dispatch={dispatch} pending={resolve.isPending} failed={resolve.isError} onLookUp={lookUp} />}
            {state.stage === 'partOfSpeech' && <PartOfSpeechStage state={state} dispatch={dispatch} />}
            {state.stage === 'meaning' && (
                <MeaningStage state={state} dispatch={dispatch} pending={build.isPending} failed={build.isError} onBuild={buildWords} />
            )}
            {summary && (
                <SummaryStage
                    summary={summary}
                    language={state.language}
                    targetLanguages={state.targetLanguages}
                    dispatch={dispatch}
                    tag={tag}
                    onTagChange={(next) => {
                        save.reset();
                        dispatch({ type: 'setSaveOptions', options: { tag: next } });
                    }}
                    labelError={getApiErrorMessage(save.error) === LABEL_USED ? t('tags:apiErrors.labelAlreadyInUse') : undefined}
                    linkMatches={linkMatches}
                    dismissIncomplete={dismissIncomplete}
                    dismissNotFound={dismissNotFound}
                    summaryTab={state.summaryTab}
                    choosePartOfSpeech={state.listPartOfSpeech === AUTO}
                    // `isSuccess`: the page is still on the screen while the next one loads.
                    saving={save.isPending || save.isSuccess}
                    onSave={() => (historyLost > 0 ? setConfirmingMerge(true) : saveWords())}
                />
            )}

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
        </>
    );

    return (
        <IntakeKindContext.Provider value={mode}>
            {isText ? (
                <SidebarLayout
                    id="intakeText"
                    width="wide"
                    label={t('wordRelated:textPanel.title')}
                    labelIcon={<TextAaIcon size={18} />}
                    sections={panelSections}
                    header={header}
                >
                    <div className="flex flex-col gap-4">{content}</div>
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
