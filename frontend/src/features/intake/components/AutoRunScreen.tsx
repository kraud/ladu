/**
 * The loading of the automatic run of a pasted text, over the page content: `LoadingStory` with a line that changes, in a random order.
 * `step` is the part that waits for the server; a screen reader gets it as the name. `value` is the bar of the whole
 * run (`autoRunValue`); `note` is a line that stays, the Estonian warning.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadingStory } from '@/components/common/LoadingStory';
import { pickRandom } from '@/lib/pickRandom';
import { AUTO_RUN_LINES, autoRunTiming } from '../autoRunTiming';

export function AutoRunScreen({ step, value, note }: { step: string; value?: number; note?: string }) {
    const { t } = useTranslation();
    const [lines] = useState(() => pickRandom(AUTO_RUN_LINES, AUTO_RUN_LINES.length));
    const [index, setIndex] = useState(0);

    // The page title stays in view above the loading (on a phone the page can be scrolled far down).
    // With braces: a browser can answer a Promise here, and an effect must return nothing.
    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    useEffect(() => {
        const id = window.setInterval(() => setIndex((i) => i + 1), autoRunTiming.lineMs);
        return () => window.clearInterval(id);
    }, []);

    return (
        <LoadingStory
            label={step}
            progressLabel={step}
            line={t(`wordRelated:addWordsPage.auto.lines.${lines[index % lines.length]}`)}
            note={note}
            value={value}
            barMs={autoRunTiming.minMs}
            endless
            inline
        />
    );
}
