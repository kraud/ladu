/**
 * Stage 2 of `/add-words` in text mode ("Choose words"): the new words of the pasted text, one box for each
 * base form, each with a checkbox. Every new word is ticked at first. "Look up N words" sends the ticked words
 * to `resolve` (the page makes the call); the step list then goes on as with a word list.
 * The words are in a grid, like the part-of-speech stage: 3 columns on a large screen, fewer when a word wraps.
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { lemmaOf, selectedKeys } from '../chooseWords';
import type { IntakeAction } from '../intakeState';
import { searchKey } from '../parseList';
import type { IntakeState } from '../types';
import { useWordColumns } from './useWordColumns';

export function ChooseWordsStage({
    state,
    dispatch,
    pending,
    onLookUp,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    pending: boolean;
    onLookUp: () => void;
}) {
    const { t } = useTranslation();
    const container = useRef<HTMLDivElement>(null);
    const columns = useWordColumns(container);
    const { rows = [], ticked = [], choices = {} } = state.extract ?? {};
    const fresh = rows.filter((row) => row.group === 'new');
    const count = selectedKeys(state).length;

    return (
        <>
            <section className="flex flex-col gap-3">
                <h2 className="h2">{t('wordRelated:addWordsPage.choose.title')}</h2>
                <p className="text-sm text-(--muted)">
                    {fresh.length === 0 ? t('wordRelated:addWordsPage.choose.none') : t('wordRelated:addWordsPage.choose.hint')}
                </p>
                <div ref={container}>
                    <ul className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                        {fresh.map((row) => {
                            const lemma = lemmaOf(row, choices) ?? row.forms[0];
                            // The spellings of the text that are not the base form itself.
                            const others = row.forms.filter((form) => searchKey(form) !== searchKey(lemma));
                            return (
                                <li key={row.id} data-testid="choose-row" className="card flex items-center gap-3 py-2 pr-3 pl-3">
                                    <Checkbox
                                        aria-label={lemma}
                                        checked={ticked.includes(row.id)}
                                        disabled={pending}
                                        onCheckedChange={() => dispatch({ type: 'toggleTick', rowId: row.id })}
                                    />
                                    <div data-word-box className="min-w-0 flex-1 break-words">
                                        <span data-word className="font-medium">{lemma}</span>
                                        {others.length > 0 && <span className="ml-2 text-sm text-(--muted)">{others.join(', ')}</span>}
                                    </div>
                                    {row.count > 1 && (
                                        <span className="hint shrink-0 font-mono">{t('wordRelated:addWordsPage.choose.times', { count: row.count })}</span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </section>

            <StickyFooter>
                <Button type="button" variant="outline" disabled={pending} onClick={() => dispatch({ type: 'goTo', stage: 'paste' })}>
                    {t('wordRelated:addWordsPage.choose.back')}
                </Button>
                <Button type="button" className="ml-auto" disabled={count === 0 || pending} onClick={onLookUp}>
                    {t('wordRelated:addWordsPage.choose.lookUp', { count })}
                </Button>
            </StickyFooter>
        </>
    );
}
