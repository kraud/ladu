/**
 * The colours of the text panel on the part-of-speech stage: one chip for each part of speech that the words have,
 * with its swatch and name, and "No part of speech" (dashed) when a word has none. The names are text, so the legend
 * does not rely on colour.
 */
import { useTranslation } from 'react-i18next';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { partOfSpeechColor } from '../partOfSpeechColor';

export function PartOfSpeechLegend({ partsOfSpeech, hasNone }: { partsOfSpeech: string[]; hasNone: boolean }) {
    const { t } = useTranslation();
    return (
        <ul aria-label={t('wordRelated:textPanel.legend')} className="flex flex-wrap gap-x-3 gap-y-1.5 text-[13px]">
            {partsOfSpeech.map((partOfSpeech) => (
                <li key={partOfSpeech} className="flex items-center gap-1.5">
                    <span
                        aria-hidden
                        className="size-3 rounded-[3px] border-b-2"
                        style={{
                            backgroundColor: `color-mix(in oklch, ${partOfSpeechColor(partOfSpeech)} 26%, transparent)`,
                            borderColor: partOfSpeechColor(partOfSpeech),
                        }}
                    />
                    {t(partOfSpeechLabelKey(partOfSpeech as PartOfSpeech))}
                </li>
            ))}
            {hasNone && (
                <li className="flex items-center gap-1.5">
                    <span aria-hidden className="size-3 rounded-[3px] border-b-2 border-dashed border-(--muted) bg-(--fg-soft2)" />
                    {t('wordRelated:addWordsPage.partOfSpeech.unassigned')}
                </li>
            )}
        </ul>
    );
}
