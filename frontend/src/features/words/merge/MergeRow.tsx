/**
 * One row of the merge screen: the kept word's value and the merged word's value. On a desktop the two
 * cards sit side by side under the column headings; on a phone they stack, each with its heading. A
 * translation row chooses on its cards; the clue and origin rows have radios under theirs.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useIsMobile } from '@/lib/useMediaQuery';
import type { MergeSide } from './mergeChoices';

export interface MergeRowProps<Choice extends string> {
    title: ReactNode;
    /** The accessible name of the row. */
    label: string;
    cards: Partial<Record<MergeSide, ReactNode>>;
    /** Radios under the cards. A translation row has none. */
    radios?: {
        choice: Choice;
        options: { value: Choice; label: string }[];
        onChoose: (choice: Choice) => void;
    };
}

export function MergeRow<Choice extends string>({ title, label, cards, radios }: MergeRowProps<Choice>) {
    const { t } = useTranslation();
    const isMobile = useIsMobile();

    return (
        <section className="flex flex-col gap-2 border-t border-border pt-3" aria-label={label}>
            <h2 className="flex items-center gap-2 text-sm font-semibold">{title}</h2>
            <div className="grid grid-cols-1 items-start gap-3 min-[921px]:grid-cols-2">
                {(['kept', 'merged'] as const).map((side) =>
                    cards[side] ? (
                        <div key={side} className="flex min-w-0 flex-col gap-1" data-testid={`merge-${side}`}>
                            {isMobile && <span className="eyebrow">{t(`wordRelated:merge.${side}`)}</span>}
                            {cards[side]}
                        </div>
                    ) : (
                        // Holds the column, so a lone card stays under its own heading.
                        !isMobile && (
                            <p key={side} className="meta rounded-lg border border-dashed border-border px-3 py-2">
                                {t('wordRelated:merge.absent')}
                            </p>
                        )
                    ),
                )}
            </div>
            {radios && (
                <RadioGroup value={radios.choice} onValueChange={(value) => radios.onChoose(value as Choice)} aria-label={label}>
                    {radios.options.map((option) => (
                        <label key={option.value} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                            <RadioGroupItem value={option.value} />
                            {option.label}
                        </label>
                    ))}
                </RadioGroup>
            )}
        </section>
    );
}
