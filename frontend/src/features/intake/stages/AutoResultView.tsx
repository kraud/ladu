/**
 * The automatic result of the text page (view 2): what the save of the automatic choices does. From 921 px, two
 * columns (60% and 40%): the marked text on the left (`AutoTextPanel`), the counts on the right (split `StatCard`s of `autoSummary`); no
 * side panel. On a phone, one column: the counts first, then the text. The bottom bar has the tag of the list
 * (`FooterTagPicker`), "Go through the steps" (the summary with the step list, where every choice can change) and
 * "Save N words": the save, the tag rules and the merge confirm of the summary (the page gives `onSave`), and the one
 * rule of "Save" (`saveGate`, `saveWaitReason`). On a phone the tag control has its own row, and the two buttons share
 * the next one.
 */
import { CheckCircleIcon, FloppyDiskIcon, FunnelXIcon, QuotesIcon, TranslateIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';
import { StatCard } from '@/components/common/StatCard';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { partOfSpeechLabelKey } from '@/lib/words';
import { useElementWidth } from '@/lib/useElementWidth';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import type { PartOfSpeech } from '@/ts/enums';
import { AutoTextPanel } from '../components/AutoTextPanel';
import { FooterTagPicker } from '../components/FooterTagPicker';
import { MAX_SELECTED } from '../chooseWords';
import type { IntakeAction } from '../intakeState';
import { markLook } from '../markLook';
import { partOfSpeechColor } from '../partOfSpeechColor';
import { autoSummary, saveGate, saveWaitReason, type Summary } from '../summary';
import type { IntakeState, TagChoice } from '../types';

export function AutoResultView({
    state,
    summary,
    dispatch,
    onTagChange,
    labelError,
    saving,
    onSave,
}: {
    state: IntakeState;
    summary: Summary;
    dispatch: (action: IntakeAction) => void;
    onTagChange: (tag: TagChoice) => void;
    /** The server refused the label of the new tag. */
    labelError?: string;
    /** A save runs, or is done and the next page loads. */
    saving: boolean;
    onSave: () => void;
}) {
    const { t } = useTranslation();
    const phone = useIsMobile();
    // With no room for the sentence, the reason of "Save" is an icon (as on the summary). A width of 0 is unknown.
    const { ref: footer, width: footerWidth } = useElementWidth();
    const short = phone || (footerWidth > 0 && footerWidth < 800);
    const { tag, linkMatches } = state;
    const counts = autoSummary(state, summary);
    const gate = saveGate(summary, state);
    const reason = saveWaitReason(gate, tag);
    const waits = reason && t(`wordRelated:addWordsPage.${reason.key}`, { count: reason.count });
    const key = (name: string) => `wordRelated:addWordsPage.auto.${name}`;
    const { notFound, fewLanguages, leftOut, overLimit } = counts.more;
    const incomplete = fewLanguages + leftOut;
    /** A bar for each part of speech, as long as its share of the largest one, marked as its words in the text. */
    const most = Math.max(1, ...counts.byPartOfSpeech.map(({ count }) => count));
    const bars = (
        <ul className="flex w-full flex-col gap-1">
            {counts.byPartOfSpeech.map(({ partOfSpeech, count }) => {
                const mark = markLook({ color: partOfSpeechColor(partOfSpeech) });
                return (
                    <li
                        key={partOfSpeech}
                        // Never shorter than its text: the name and the number stay inside.
                        className={cn('flex min-w-fit items-center justify-between gap-2 px-2 py-0.5', mark.className)}
                        style={{ ...mark.style, width: `${(count / most) * 100}%` }}
                    >
                        <span>{t(partOfSpeechLabelKey(partOfSpeech as PartOfSpeech))}</span>{' '}
                        <span className="tabular-nums">{count}</span>
                    </li>
                );
            })}
        </ul>
    );

    return (
        <>
            <h2 className="sr-only">{t(key('title'))}</h2>
            {/* The negative margin: a smaller space above the bottom bar, so the text card can be higher. */}
            <div className="grid items-start gap-4 min-[921px]:-mb-5 min-[921px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                {/* The counts first in the page order: on a phone they come before the text. */}
                <div className="flex min-w-0 flex-col gap-4" data-testid="auto-counts">
                    <StatCard
                        split
                        value={String(counts.toAdd)}
                        icon={<TranslateIcon />}
                        label={t(key('toAdd'), { count: counts.toAdd })}
                        sub={counts.toAdd === 0 ? t(key('none')) : bars}
                    />
                    {counts.guesses > 0 && (
                        <StatCard
                            split
                            value={String(counts.guesses)}
                            icon={<QuotesIcon />}
                            label={t(key('guesses'), { count: counts.guesses })}
                            // The dashed line of a guess in the text.
                            mainClassName="w-fit border-b-2 border-dashed border-(--muted) pb-1"
                            sub={<span className="italic">{t(key('guessesWhy'), { count: counts.guesses })}</span>}
                        />
                    )}
                    {counts.have > 0 && (
                        <StatCard
                            split
                            value={String(counts.have)}
                            icon={<CheckCircleIcon />}
                            label={t(key('have'), { count: counts.have })}
                            sub={t(key(tag.kind !== 'none' && linkMatches ? 'haveTag' : 'haveNoTag'))}
                        />
                    )}
                    {notFound + incomplete + overLimit > 0 && (
                        <StatCard
                            split
                            value={String(notFound)}
                            icon={<FunnelXIcon />}
                            label={t(key('discarded'), { count: notFound })}
                            sub={
                                // One column: the lines of a card do not stand side by side (R-13). The line of the limit
                                // says "Go through the steps" itself, so the hint shows only with no other line.
                                <span className="flex flex-col gap-1 italic">
                                    {incomplete > 0 && <span>{t(key('moreIncomplete'), { count: incomplete })}</span>}
                                    {overLimit > 0 && <span>{t(key('overLimit'), { count: overLimit, max: MAX_SELECTED })}</span>}
                                    {incomplete + overLimit === 0 && <span>{t(key('moreHint'))}</span>}
                                </span>
                            }
                        />
                    )}
                </div>
                <div className="min-w-0 min-[921px]:order-first">
                    <AutoTextPanel
                        state={state}
                        summary={summary}
                        disabled={saving}
                        onEdit={() => {
                            dispatch({ type: 'editText' });
                            window.scrollTo(0, 0);
                        }}
                    />
                </div>
            </div>

            <StickyFooter>
                <div ref={footer} className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 max-sm:-mx-2 max-sm:w-[calc(100%+1rem)] max-sm:gap-x-1.5">
                    {/* On a phone the tag control always has its own row. */}
                    <div className={phone ? 'flex w-full items-center gap-1.5' : 'contents'}>
                        <FooterTagPicker
                            choice={tag}
                            onChange={onTagChange}
                            labelError={labelError}
                            link={gate.skippedOwn > 0
                                ? { checked: linkMatches, onChange: (checked) => dispatch({ type: 'setSaveOptions', options: { linkMatches: checked } }) }
                                : undefined}
                            disabled={saving}
                            phone={phone}
                        />
                    </div>
                    <div className={cn('flex items-center justify-end gap-1 sm:gap-2', phone ? 'w-full' : 'ml-auto')}>
                        {waits &&
                            (short ? (
                                <IconTooltip label={waits} text={waits} className="size-8 shrink-0 text-(--warning) max-sm:w-7">
                                    <WarningCircleIcon size={18} aria-hidden />
                                </IconTooltip>
                            ) : (
                                <span className="text-sm text-(--muted)">{waits}</span>
                            ))}
                        <Button
                            type="button"
                            variant="outline"
                            className={cn(phone && 'flex-1')}
                            disabled={saving}
                            onClick={() => {
                                // The steps start at "Choose words"; stages 3 to 5 stay reached in the step list.
                                dispatch({ type: 'setView', view: 'steps' });
                                dispatch({ type: 'goTo', stage: 'choose' });
                            }}
                        >
                            {t(key('toSteps'))}
                        </Button>
                        <Button type="button" className={cn(phone && 'flex-1')} disabled={gate.blocked || saving} onClick={onSave}>
                            <FloppyDiskIcon weight="bold" />
                            {t('wordRelated:addWordsPage.summary.save', { count: gate.saveCount })}
                        </Button>
                    </div>
                </div>
            </StickyFooter>
        </>
    );
}
