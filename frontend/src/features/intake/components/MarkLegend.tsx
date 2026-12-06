/**
 * The legend of the text panel: one chip for each mark that the words have, with its swatch (colour and line style)
 * and its name. The names are text, so the legend does not rely on colour. The parts of speech (stage 3) and the
 * statuses (stage 4) use it.
 */
export interface LegendItem {
    key: string;
    label: string;
    /** A CSS colour; none: the neutral mark. */
    color?: string;
    border?: 'solid' | 'dashed' | 'dotted' | 'double';
}

export function MarkLegend({ label, items }: { label: string; items: LegendItem[] }) {
    return (
        <ul aria-label={label} className="flex flex-wrap gap-x-3 gap-y-1.5 text-[13px]">
            {items.map(({ key, label: name, color, border = color ? 'solid' : 'dashed' }) => (
                <li key={key} className="flex items-center gap-1.5">
                    <span
                        aria-hidden
                        className="size-3 rounded-[3px] border-b-2"
                        style={{
                            backgroundColor: color ? `color-mix(in oklch, ${color} 26%, transparent)` : 'var(--fg-soft2)',
                            borderColor: color ?? 'var(--muted)',
                            borderBottomStyle: border,
                            borderBottomWidth: border === 'double' ? 3 : undefined,
                        }}
                    />
                    {name}
                </li>
            ))}
        </ul>
    );
}
