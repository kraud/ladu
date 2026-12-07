/**
 * The legend of the text panel: one chip for each mark that the words have, with its swatch (colour and line style)
 * and its name. The names are text, so the legend does not rely on colour. The parts of speech (stage 3) and the
 * statuses (the other stages) use it.
 */
import { markLook, type MarkShape } from '../markLook';
import { cn } from '@/lib/utils';

export interface LegendItem extends MarkShape {
    key: string;
    label: string;
}

export function MarkLegend({ label, items }: { label: string; items: LegendItem[] }) {
    return (
        <ul aria-label={label} className="flex flex-wrap gap-x-3 gap-y-1.5 text-[13px]">
            {items.map(({ key, label: name, ...shape }) => {
                const { className, style } = markLook(shape);
                return (
                    <li key={key} className="flex items-center gap-1.5">
                        <span aria-hidden className={cn('size-3', className)} style={style} />
                        {name}
                    </li>
                );
            })}
        </ul>
    );
}
