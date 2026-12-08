/**
 * The screen of the automatic run of a pasted text: `LoadingStory` with a line that changes, in a random order.
 * `step` is the part that waits for the server; a screen reader gets it as the name.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadingStory } from '@/components/common/LoadingStory';
import { pickRandom } from '@/lib/pickRandom';
import { AUTO_RUN_LINES, autoRunTiming } from '../autoRunTiming';

export function AutoRunScreen({ step }: { step: string }) {
    const { t } = useTranslation();
    const [lines] = useState(() => pickRandom(AUTO_RUN_LINES, AUTO_RUN_LINES.length));
    const [index, setIndex] = useState(0);

    useEffect(() => {
        const id = window.setInterval(() => setIndex((i) => i + 1), autoRunTiming.lineMs);
        return () => window.clearInterval(id);
    }, []);

    return (
        <LoadingStory
            label={step}
            progressLabel={step}
            line={t(`wordRelated:addWordsPage.auto.lines.${lines[index % lines.length]}`)}
            barMs={autoRunTiming.minMs}
            endless
        />
    );
}
