/**
 * Stage 2 of `/add-words` in text mode ("Choose words"): the words of the pasted text, one box for each base
 * form, each with a checkbox. Four tabs: New (ticked at first), Existing, Common and Not in the dictionary
 * (not ticked: the user can tick them). At most 100 different base forms. A form that can come from more than
 * one word has a caret select of its base forms. "Look up N words" sends the ticked words to `resolve` (the
 * page makes the call); the step list then goes on as with a word list.
 * The words are in a grid, like the part-of-speech stage: 3 columns on a large screen, fewer when a word wraps.
 * A Shift+click on a checkbox or a box changes every box of the open tab from the last clicked one, with the new
 * state of the clicked box (QOL-1, `lib/shiftRange.ts`); a range that ticks keeps the limit, as "Select all".
 */
import { useRef, useState } from 'react';
import { ChecksIcon, PlusCircleIcon, QuestionIcon, StackIcon, UserIcon, WarningCircleIcon, type Icon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { TextWordButton } from '../components/TextWordButton';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { isShiftEvent, preventShiftTextSelection, useShiftRange } from '@/lib/shiftRange';
import { isPlainRowClick } from '@/features/words/review/rowClick';
import { CountTabsList } from '../components/CountTabsList';
import { CHOOSE_MARKS } from '../markLook';
import { blockedRows, candidateOf, lemmaOf, MAX_SELECTED, selectedKeys, tickAllIds } from '../chooseWords';
import type { IntakeAction } from '../intakeState';
import { searchKey } from '../parseList';
import type { ExtractGroup, ExtractRow, IntakeState } from '../types';
import { useWordColumns } from './useWordColumns';

const TABS: { group: ExtractGroup; name: string; icon: Icon }[] = [
    { group: 'new', name: 'tabNew', icon: PlusCircleIcon },
    { group: 'owned', name: 'tabHave', icon: UserIcon },
    { group: 'common', name: 'tabCommon', icon: StackIcon },
    { group: 'not-found', name: 'tabNotFound', icon: QuestionIcon },
];
const HINT: Record<ExtractGroup, string> = { new: 'new', owned: 'have', common: 'common', 'not-found': 'notFound' };

export function ChooseWordsStage({
    state,
    dispatch,
    pending,
    failed,
    onLookUp,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    pending: boolean;
    failed: boolean;
    onLookUp: () => void;
}) {
    const { t } = useTranslation();
    const container = useRef<HTMLDivElement>(null);
    const [tab, setTab] = useState<ExtractGroup>('new');
    const { rows = [], ticked = [], choices = {} } = state.extract ?? {};
    // Measure again when the words of the open tab change (a tab, a new text, another base form), not on a tick.
    const columns = useWordColumns(container, `${tab}|${state.extract?.text ?? ''}|${JSON.stringify(choices)}`);
    const selected = selectedKeys(state);
    const full = selected.length >= MAX_SELECTED;
    const isBlocked = blockedRows(state);
    const inTab = (group: ExtractGroup) => rows.filter((row) => row.group === group);
    const range = useShiftRange<string>();

    /**
     * A click that ticks (`on`) or clears a box. Without Shift (or with no anchor in the tab) it changes this box
     * only; with Shift, every box of its tab from the anchor. A tick goes through `tickAllIds`: the limit holds.
     */
    function tick(row: ExtractRow, on: boolean, shift: boolean) {
        const list = inTab(row.group);
        const ids = range.pick(list.map((candidate) => candidate.id), row.id, shift);
        if (ids.length === 1) {
            dispatch({ type: 'toggleTick', rowId: row.id });
            return;
        }
        dispatch(on
            ? { type: 'setTicks', rowIds: tickAllIds(state, list.filter((candidate) => ids.includes(candidate.id))), on: true }
            : { type: 'setTicks', rowIds: ids, on: false });
    }
    const tabs = TABS.map(({ group, name, icon }) => ({ value: group, label: t(`wordRelated:addWordsPage.choose.${name}`), count: inTab(group).length, icon, mark: CHOOSE_MARKS[group] }));

    const card = (row: ExtractRow) => {
        const lemma = lemmaOf(row, choices) ?? row.forms[0];
        // The spellings of the text that are not the base form itself.
        const others = row.forms.filter((form) => searchKey(form) !== searchKey(lemma));
        const isTicked = ticked.includes(row.id);
        // At the limit, a word with a new base form cannot be added; a word with a selected base form can.
        const blocked = isBlocked(row);
        return (
            <li
                key={row.id}
                data-testid="choose-row"
                className="card flex min-h-11 items-center gap-1 py-1.5 pr-1.5 pl-3"
                // Shift+click on the box itself (not on its checkbox, word or select): a range (QOL-1).
                onMouseDown={preventShiftTextSelection}
                onClick={(event) => {
                    if (event.shiftKey && !pending && !(blocked && !isTicked) && isPlainRowClick(event)) tick(row, !isTicked, true);
                }}
            >
                <Checkbox
                    aria-label={lemma}
                    checked={isTicked}
                    disabled={pending || blocked}
                    onCheckedChange={(checked, details) => tick(row, checked, isShiftEvent(details.event))}
                />
                <div data-word-box className="ml-2 min-w-0 flex-1 break-words">
                    <span data-word className="font-medium"><TextWordButton rowId={row.id}>{lemma}</TextWordButton></span>
                    {others.length > 0 && <span className="ml-2 text-sm text-(--muted)">{others.join(', ')}</span>}
                </div>
                {row.count > 1 && <span className="hint shrink-0 font-mono">{t('wordRelated:addWordsPage.choose.times', { count: row.count })}</span>}
                {candidateOf(row, choices)?.owned && row.group !== 'owned' && (
                    <IconTooltip
                        label={t('wordRelated:addWordsPage.choose.owned')}
                        text={t('wordRelated:addWordsPage.choose.owned')}
                        className="size-8 shrink-0 text-(--accent-strong)"
                    >
                        <UserIcon size={16} weight="bold" aria-hidden />
                    </IconTooltip>
                )}
                {row.candidates.length > 1 && (
                    <>
                        <IconTooltip
                            label={t('wordRelated:addWordsPage.choose.ambiguous')}
                            text={t('wordRelated:addWordsPage.choose.ambiguous')}
                            className="size-8 shrink-0 text-(--warning)"
                        >
                            <QuestionIcon size={16} weight="bold" aria-hidden />
                        </IconTooltip>
                        <Select<string>
                            value={lemma}
                            onValueChange={(value) => value && dispatch({ type: 'chooseCandidate', rowId: row.id, lemma: value })}
                        >
                            {/* Only the caret: the box shows the chosen base form. */}
                            <SelectTrigger
                                aria-label={t('wordRelated:addWordsPage.choose.chooseBase', { word: row.forms[0] })}
                                disabled={pending}
                                className="size-8 shrink-0 cursor-pointer justify-center border-transparent p-0 hover:bg-muted data-[size=default]:h-8"
                            />
                            <SelectContent alignItemWithTrigger={false} align="end">
                                {row.candidates.map((candidate) => (
                                    <SelectItem key={candidate.lemma} value={candidate.lemma}>{candidate.lemma}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </>
                )}
            </li>
        );
    };

    return (
        <>
            <section className="flex flex-col gap-3">
                {/* The step list shows the stage; the heading is for a screen reader. */}
                <h2 className="sr-only">{t('wordRelated:addWordsPage.choose.title')}</h2>
                {rows.length === 0 ? (
                    <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.choose.noWords')}</p>
                ) : (
                    <Tabs value={tab} onValueChange={(next) => setTab(next as ExtractGroup)}>
                        <CountTabsList tabs={tabs} label={t('wordRelated:addWordsPage.choose.tabsLabel')} />
                        {TABS.map(({ group }) => {
                            const list = inTab(group);
                            const allTicked = list.length > 0 && list.every((row) => ticked.includes(row.id));
                            return (
                                <TabsContent key={group} value={group} className="mt-3 flex flex-col gap-3">
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                        <p className="min-w-48 flex-1 text-sm text-(--muted)">
                                            {t(`wordRelated:addWordsPage.choose.tabHint.${HINT[group]}`)}
                                        </p>
                                        {list.length > 0 && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                // A toggle, like "Confirm all" of the Meaning stage.
                                                aria-pressed={allTicked}
                                                disabled={pending}
                                                className="ml-auto aria-pressed:border-(--accent-soft2) aria-pressed:bg-(--accent-soft) aria-pressed:text-(--accent-strong)"
                                                onClick={() => dispatch(allTicked
                                                    ? { type: 'setTicks', rowIds: list.map((row) => row.id), on: false }
                                                    : { type: 'setTicks', rowIds: tickAllIds(state, list), on: true })}
                                            >
                                                <ChecksIcon weight="bold" />
                                                {t('wordRelated:addWordsPage.choose.selectAll')}
                                            </Button>
                                        )}
                                    </div>
                                    {list.length > 0 ? (
                                        <div ref={group === tab ? container : undefined}>
                                            <ul className="grid auto-rows-fr gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                                                {list.map(card)}
                                            </ul>
                                        </div>
                                    ) : (
                                        <p className="hint">{t('wordRelated:addWordsPage.choose.emptyTab')}</p>
                                    )}
                                </TabsContent>
                            );
                        })}
                    </Tabs>
                )}
                {failed && !pending && (
                    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-(--danger)">
                        {t('wordRelated:addWordsPage.choose.failed')}
                        <Button type="button" variant="outline" size="sm" onClick={onLookUp} disabled={selected.length === 0}>
                            {t('wordRelated:addWordsPage.choose.retry')}
                        </Button>
                    </div>
                )}
            </section>

            <StickyFooter>
                <Button type="button" variant="outline" disabled={pending} onClick={() => dispatch({ type: 'goTo', stage: 'paste' })}>
                    {t('wordRelated:addWordsPage.choose.back')}
                </Button>
                <div className="ml-auto flex items-center gap-2">
                    {/* At the limit, the icon says why a box is off. */}
                    {full && (
                        <IconTooltip
                            label={t('wordRelated:addWordsPage.choose.limit')}
                            text={t('wordRelated:addWordsPage.choose.limit')}
                            className="size-8 shrink-0 text-(--warning)"
                        >
                            <WarningCircleIcon size={18} aria-hidden />
                        </IconTooltip>
                    )}
                    <span className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.choose.max', { max: MAX_SELECTED })}</span>
                    <Button type="button" disabled={selected.length === 0 || pending} onClick={onLookUp}>
                        {pending ? t('wordRelated:addWordsPage.paste.finding') : t('wordRelated:addWordsPage.choose.lookUp', { count: selected.length })}
                    </Button>
                </div>
            </StickyFooter>
        </>
    );
}
