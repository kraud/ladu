/**
 * `/merge?a=&b=`: join two of the user's words into the older one, like a tool that resolves a merge
 * conflict (.context/features/word-intake.md, "Merge"). The rows, the defaults and
 * the request are in `../merge/mergeChoices.ts`. Every deletion is listed before the merge; a
 * deletion of practice history asks again.
 * A merge that starts on the merge queue (`from=queue`) merges nothing: it saves the choices as the
 * decision of that pair (`mergeQueueProgress.ts`) and returns there. "Finish merge" on the queue does
 * the merge. Opened again, the screen starts with the saved decision.
 * A merge of a word of a pasted list (`from=list&row=<row id>`) has no second word yet: the screen shows
 * the draft preview, and "Save choices" keeps the choices in the list (`features/intake/rowMerge.ts`).
 * A merge on the clone review (`from=clone&tag=<id>`) has `b`, a word of the tag that is not copied yet:
 * "Save choices" keeps the choices in the review (`features/tags/cloneStorage.ts`).
 */
import { useState } from 'react';
import { getRouteApi, useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ArrowsMergeIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FlagIcon } from '@/components/common/FlagIcon';
import { TagChip } from '@/components/common/TagChip';
import { languageByLabel } from '@/lib/language';
import { useIsMobile } from '@/lib/useMediaQuery';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useAuthStore } from '@/stores/authStore';
import { wordErrorKey } from '../errors';
import { useCloneMergePreview, useDraftMergePreview, useMergePreview, useMergeWords } from '../hooks';
import { read as readCloneForm, saveCloneMerge, storageKey as cloneStorageKey } from '@/features/tags/cloneStorage';
import { mergeHandoff, rowMergeOf, saveRowMerge } from '@/features/intake/rowMerge';
import { choicesFromRequest, planMerge, type Deletion, type LanguageChoice, type MergeChoices, type MergeSide } from '../merge/mergeChoices';
import { MergeRow } from '../merge/MergeRow';
import { isMerge, sidesOfPreference } from '../merge/queueDecision';
import { findPairId, read, storageKey, write } from '../mergeQueueProgress';
import { MergeTranslationCard } from '../merge/MergeTranslationCard';
import { shownForm } from '../merge/translationSummary';
import type { MergePreview, MergeWordBE } from '../types';
import type { Lang } from '@/ts/enums';

const route = getRouteApi('/_protected/merge');
const SIDES: readonly MergeSide[] = ['kept', 'merged'];

export function MergePage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { a, b, from, row, tag } = route.useSearch();
    const userId = useAuthStore((s) => s.user?.id) ?? '';
    // Read once: "Save choices" changes the stored row while the screen is still open.
    const [listRow] = useState(() => (from === 'list' && row ? mergeHandoff(userId, row) : undefined));
    const twoStored = from !== 'list' && from !== 'clone';
    const stored = useMergePreview(twoStored ? a : undefined, twoStored ? b : undefined);
    const drafted = useDraftMergePreview(listRow?.body);
    const cloned = useCloneMergePreview(from === 'clone' ? tag : undefined, b, a);
    const preview = from === 'list' ? drafted : from === 'clone' ? cloned : stored;
    const asked = from === 'list' ? !!listRow : !!(a && b && (from !== 'clone' || tag));

    if (asked && preview.isPending) {
        return (
            <div className="flex flex-col gap-4">
                <Skeleton className="h-8 w-64" />
                <Skeleton className="h-32" />
                <Skeleton className="h-32" />
            </div>
        );
    }

    if (!preview.data) {
        return (
            <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-center" role="alert">
                <p>{t(asked ? wordErrorKey(preview.error) : 'wordRelated:apiErrors.invalidMerge')}</p>
                <Button variant="outline" onClick={() => void navigate({ to: '/words' })}>
                    {t('wordRelated:merge.toWords')}
                </Button>
            </div>
        );
    }

    // Another pair starts with the default choices.
    const list = listRow && row ? { ...listRow, rowId: row } : undefined;
    const clone = from === 'clone' && tag && a && b ? { tagId: tag, wordId: b, ownWordId: a } : undefined;
    return (
        <MergeScreen
            key={`${a}:${b}:${row}`}
            preview={preview.data}
            list={list}
            clone={clone}
            reload={() => void preview.refetch()}
        />
    );
}

function MergeScreen({
    preview,
    list,
    clone,
    reload,
}: {
    preview: MergePreview;
    /** A word of a pasted list: the choices go back to the list. */
    list?: NonNullable<ReturnType<typeof mergeHandoff>> & { rowId: string };
    /** A word of a tag on the clone review: the choices go back to the review. */
    clone?: { tagId: string; wordId: string; ownWordId: string };
    reload: () => void;
}) {
    const { t } = useTranslation();
    const { from, sourceTag } = route.useSearch();
    const navigate = useNavigate();
    const router = useRouter();
    const canGoBack = useCanGoBack();
    const isMobile = useIsMobile();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const userId = useAuthStore((s) => s.user?.id) ?? '';
    const merge = useMergeWords();
    // From the queue: the pair, and what the user saved for it before. A pair that the browser does not know merges at once.
    const [queued] = useState(() => {
        if (from !== 'queue') return null;
        const progress = read(storageKey(userId, sourceTag));
        const pairId = findPairId(progress, preview.words.a.id, preview.words.b.id);
        return pairId ? { pairId, decision: progress.decisions[pairId] } : null;
    });
    /** "Use mine" or "Use tag's" as choices of this screen. */
    function choicesOfPreference(prefer: 'mine' | 'tag'): MergeChoices {
        const { a, b } = preview.words;
        const languages = sidesOfPreference(
            prefer,
            a.translations.map((translation) => translation.language),
            b.translations.map((translation) => translation.language),
        );
        const side = prefer === 'mine' ? 'a' : 'b';
        return choicesFromRequest(preview, { languages, clue: side, origin: side });
    }
    const [choices, setChoices] = useState<MergeChoices>(() => {
        if (list?.saved) return choicesFromRequest(preview, list.saved.choices);
        if (clone) {
            // The saved choice of the card, a preference too, is where the screen starts.
            const form = readCloneForm(cloneStorageKey(userId, clone.tagId));
            const stored = form.merges[clone.wordId];
            const saved = stored?.ownWordId === clone.ownWordId ? stored : undefined;
            if (saved?.kind === 'manual') return choicesFromRequest(preview, saved.merge);
            if (saved) return choicesOfPreference(saved.kind);
        }
        const decision = queued?.decision;
        if (!decision || !isMerge(decision)) return { languages: {} };
        if (decision.kind === 'manual') return choicesFromRequest(preview, decision.merge);
        return choicesOfPreference(decision.kind);
    });
    const [confirming, setConfirming] = useState(false);

    const plan = planMerge(preview, choices, userLanguages ?? []);
    const pos = plan.kept.partOfSpeech;
    const sideName = (side: MergeSide) => t(`wordRelated:merge.${side}`);
    const keepOption = (side: MergeSide) => ({ value: side, label: t(`wordRelated:merge.keep.${side}`) });
    const originText = (creator: string | null) =>
        creator ? t('wordRelated:merge.originFrom', { name: creator }) : t('wordRelated:merge.originUnknown');

    const chooseLanguage = (language: Lang, choice: LanguageChoice) =>
        setChoices((current) => ({ ...current, languages: { ...current.languages, [language]: choice } }));

    function cancel() {
        if (canGoBack) router.history.back();
        else void navigate({ to: '/words' });
    }

    /** From the queue: the choices become the decision of the pair. */
    function saveForQueue() {
        if (!queued) return;
        const key = storageKey(userId, sourceTag);
        const progress = read(key);
        const { languages, clue, origin } = plan.body;
        write(key, {
            ...progress,
            decisions: {
                ...progress.decisions,
                [queued.pairId]: {
                    kind: 'manual',
                    merge: { languages, clue, origin },
                    historyLost: plan.deletions.filter((d) => d.kind === 'translation' && d.hasHistory).length,
                },
            },
        });
        void navigate({ to: '/merge-queue', search: { sourceTag }, replace: true });
    }

    function saveForClone() {
        if (!clone) return;
        const { languages, clue, origin } = plan.body;
        saveCloneMerge(userId, clone.tagId, clone.wordId, {
            ownWordId: clone.ownWordId,
            kind: 'manual',
            merge: { languages, clue, origin },
            historyLost: plan.deletions.filter((d) => d.kind === 'translation' && d.hasHistory).length,
        });
        void navigate({ to: '/tag/$tagId/clone', params: { tagId: clone.tagId }, replace: true });
    }

    function saveForList() {
        if (!list) return;
        saveRowMerge(userId, list.rowId, rowMergeOf(preview.words.a.id, 'manual', plan));
        void navigate({ to: '/add-words', replace: true });
    }

    function send() {
        merge.mutate(plan.body, {
            onSuccess: (word) => {
                toast.success(t('wordRelated:merge.toastSuccess'));
                // `replace`: the Back button must not return to a merge of a word that is gone.
                // From the merge queue: back to the queue, not to the kept word (FC-18).
                if (from === 'queue') void navigate({ to: '/merge-queue', search: { sourceTag }, replace: true });
                else void navigate({ to: '/word/$wordId', params: { wordId: word.id }, replace: true });
            },
            onError: (error) => {
                toast.error(t(wordErrorKey(error)));
                // The words can have changed since the screen read them.
                reload();
            },
        });
    }

    const deletionText = (deletion: Deletion) => {
        const word = sideName(deletion.from);
        if (deletion.kind === 'clue') return t('wordRelated:merge.deleted.clue', { clue: deletion.clue, word });
        if (deletion.kind === 'origin') {
            return t('wordRelated:merge.deleted.origin', { origin: originText(deletion.creator), word });
        }
        const { translation, hasHistory } = deletion;
        return t(`wordRelated:merge.deleted.${hasHistory ? 'translationWithHistory' : 'translation'}`, {
            language: languageByLabel(translation.language)?.native ?? translation.language,
            form: shownForm(pos, translation),
            word,
        });
    };
    const deletionList = (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {plan.deletions.map((deletion, index) => (
                <li key={index} className="break-words">
                    {deletionText(deletion)}
                </li>
            ))}
        </ul>
    );

    const wordCards = (render: (word: MergeWordBE) => string) =>
        Object.fromEntries(
            SIDES.map((side) => [
                side,
                <p key={side} className="rounded-lg border bg-card px-3 py-2 text-sm break-words">
                    {render(plan[side])}
                </p>,
            ]),
        );

    return (
        <div className="flex flex-col gap-4">
            <header className="flex flex-col gap-1">
                <p className="meta">{t(partOfSpeechLabelKey(pos))}</p>
                <h1 className="h1 flex items-center gap-2">
                    <ArrowsMergeIcon size={22} aria-hidden="true" className="text-primary" />
                    {t('wordRelated:merge.title')}
                </h1>
                <p className="meta">{t('wordRelated:merge.subtitle')}</p>
            </header>

            {!isMobile && (
                <div className="grid grid-cols-2 gap-3">
                    {SIDES.map((side) => (
                        <span key={side} className="eyebrow">
                            {sideName(side)}
                        </span>
                    ))}
                </div>
            )}

            {plan.rows.map((row) => {
                const language = languageByLabel(row.language);
                const name = language?.native ?? row.language;
                const present = SIDES.filter((side) => row[side]);
                return (
                    <MergeRow
                        key={row.language}
                        label={name}
                        title={
                            <>
                                <FlagIcon lang={row.language} title={name} />
                                {name}
                                {row.choice === 'drop' && (
                                    <span className="font-normal text-muted-foreground">
                                        ({t('wordRelated:merge.languageDropped')})
                                    </span>
                                )}
                            </>
                        }
                        cards={Object.fromEntries(
                            present.map((side) => [
                                side,
                                <MergeTranslationCard
                                    key={row[side]!.id}
                                    pos={pos}
                                    translation={row[side]!}
                                    practice={plan[side].practice[row[side]!.id]}
                                    kept={row.choice === side}
                                    keepLabel={t(`wordRelated:merge.keep.${present.length > 1 ? side : 'only'}`)}
                                    // A second press on the kept translation drops the language.
                                    onToggle={() => chooseLanguage(row.language, row.choice === side ? 'drop' : side)}
                                />,
                            ]),
                        )}
                    />
                );
            })}

            {plan.clueChoice && (
                <MergeRow
                    label={t('wordRelated:merge.clue')}
                    title={t('wordRelated:merge.clue')}
                    cards={wordCards((word) => word.clue ?? '')}
                    radios={{
                        choice: plan.clueChoice,
                        options: [...SIDES.map(keepOption), { value: 'none' as const, label: t('wordRelated:merge.noClue') }],
                        onChoose: (clue) => setChoices((current) => ({ ...current, clue })),
                    }}
                />
            )}

            {plan.originChoice && (
                <MergeRow
                    label={t('wordRelated:merge.origin')}
                    title={t('wordRelated:merge.origin')}
                    cards={wordCards((word) => originText(word.origin?.originalCreatorName ?? null))}
                    radios={{
                        choice: plan.originChoice,
                        options: SIDES.map(keepOption),
                        onChoose: (origin) => setChoices((current) => ({ ...current, origin })),
                    }}
                />
            )}

            {preview.tags.length > 0 && (
                <section className="flex flex-col gap-2 border-t border-border pt-3">
                    <h2 className="text-sm font-semibold">{t('wordRelated:merge.tags')}</h2>
                    <div className="flex flex-wrap gap-1.5">
                        {preview.tags.map((tag) => (
                            <TagChip key={tag.id} label={tag.label} locked={tag.visibility === 'Private'} />
                        ))}
                    </div>
                    <p className="meta">{t('wordRelated:merge.tagsHint')}</p>
                </section>
            )}

            <section className="card card-pad flex flex-col gap-2" data-testid="merge-summary">
                <h2 className="text-sm font-semibold">{t('wordRelated:merge.summary')}</h2>
                {plan.deletions.length > 0 ? deletionList : <p className="meta">{t('wordRelated:merge.nothingDeleted')}</p>}
            </section>

            <div className="flex flex-wrap items-center justify-end gap-3">
                {!plan.canMerge && (
                    <p className="meta mr-auto" role="status">
                        {t('wordRelated:apiErrors.notEnoughTranslations')}
                    </p>
                )}
                <Button type="button" variant="outline" onClick={cancel}>
                    {t('common:buttons.cancel')}
                </Button>
                <Button
                    type="button"
                    disabled={!plan.canMerge || merge.isPending || merge.isSuccess}
                    onClick={() =>
                        clone
                            ? saveForClone()
                            : list
                              ? saveForList()
                              : queued
                                ? saveForQueue()
                                : plan.losesHistory
                                  ? setConfirming(true)
                                  : send()
                    }
                >
                    <ArrowsMergeIcon size={16} weight="bold" aria-hidden="true" />
                    {t(queued || list || clone ? 'wordRelated:merge.saveForQueue' : 'wordRelated:merge.confirm')}
                </Button>
            </div>

            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={t('wordRelated:merge.confirmTitle')}
                description={t('wordRelated:merge.confirmDescription')}
                confirmLabel={t('wordRelated:merge.confirm')}
                onConfirm={() => {
                    setConfirming(false);
                    send();
                }}
            >
                <div className="max-h-[40dvh] overflow-y-auto">{deletionList}</div>
            </ConfirmDialog>
        </div>
    );
}
