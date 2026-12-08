/**
 * The legend of the text panel: one chip for each mark that the words have, with its swatch (colour and line style)
 * and its name. The names are text, so the legend does not rely on colour. The parts of speech (stage 3) and the
 * statuses (the other stages) use it. An item with `onToggle` is a button (the automatic result).
 */
import { markLook, type MarkShape } from '../markLook';
import { cn } from '@/lib/utils';

export interface LegendItem extends MarkShape {
    key: string;
    label: string;
    /** With `onToggle`: the item is a button that shows or hides its mark in the text. */
    pressed?: boolean;
    onToggle?: () => void;
}

export function MarkLegend({ label, items }: { label: string; items: LegendItem[] }) {
    return (
        <ul aria-label={label} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
            {items.map(({ key, label: name, pressed, onToggle, ...shape }) => {
                const { className, style } = markLook(shape);
                const content = (
                    <>
                        <span aria-hidden className={cn('size-3', className)} style={style} />
                        {name}
                    </>
                );
                return (
                    <li key={key} className="flex items-center gap-1.5">
                        {onToggle ? (
                            <button
                                type="button"
                                aria-pressed={pressed}
                                className={cn(
                                    'flex cursor-pointer items-center gap-1.5 rounded-full border border-(--border) px-2.5 py-0.5 outline-none hover:border-(--muted) focus-visible:ring-3 focus-visible:ring-ring/50',
                                    pressed ? 'border-(--muted) bg-(--fg-soft2)' : 'text-(--muted)',
                                )}
                                onClick={onToggle}
                            >
                                {content}
                            </button>
                        ) : (
                            content
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
