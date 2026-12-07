/**
 * The automatic result of the text page (view 2): what the save of the automatic choices does, as counts
 * (`autoSummary`). "Go through the steps" opens the summary with the step list, where every choice can change.
 * First version (word intake 4b, slice A2): a plain list; slice A3 adds the marked text, the cards and the save.
 */
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { MAX_SELECTED } from '../chooseWords';
import type { IntakeAction } from '../intakeState';
import { autoSummary, type Summary } from '../summary';
import type { IntakeState } from '../types';

export function AutoResultView({ state, summary, dispatch }: { state: IntakeState; summary: Summary; dispatch: (action: IntakeAction) => void }) {
    const { t } = useTranslation();
    const counts = autoSummary(state, summary);
    const { more } = counts;
    const moreLines = [
        ['moreNotFound', more.notFound],
        ['moreFewLanguages', more.fewLanguages],
        ['moreLeftOut', more.leftOut],
        ['moreOverLimit', more.overLimit],
    ] as const;
    const moreTotal = more.notFound + more.fewLanguages + more.leftOut + more.overLimit;
    const key = (name: string) => `wordRelated:addWordsPage.auto.${name}`;

    return (
        <section className="flex flex-col gap-4">
            <h2 className="sr-only">{t(key('title'))}</h2>
            <div className="card card-pad flex flex-col gap-3">
                {counts.toAdd === 0 ? <p>{t(key('none'))}</p> : <p className="font-semibold">{t(key('toAdd'), { count: counts.toAdd })}</p>}
                <ul className="flex flex-col gap-1 text-sm">
                    {counts.guesses > 0 && <li>{t(key('guesses'), { count: counts.guesses })}</li>}
                    {counts.have > 0 && <li>{t(key('have'), { count: counts.have })}</li>}
                </ul>
                {moreTotal > 0 && (
                    <div className="flex flex-col gap-1 text-sm">
                        <p className="font-semibold">{t(key('more'))}</p>
                        <ul className="flex flex-col gap-1">
                            {moreLines.map(([name, count]) => count > 0 && <li key={name}>{t(key(name), { count, max: MAX_SELECTED })}</li>)}
                        </ul>
                        <p className="hint">{t(key('moreHint'))}</p>
                    </div>
                )}
            </div>
            <Button type="button" variant="outline" className="self-start" onClick={() => dispatch({ type: 'setView', view: 'steps' })}>
                {t(key('toSteps'))}
            </Button>
        </section>
    );
}
