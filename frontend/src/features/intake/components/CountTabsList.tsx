/**
 * The tab list of a stage of `/add-words`: each tab has an icon in the accent colour, its name and its count.
 * On a phone the tabs scroll sideways. It goes inside `Tabs`. `checkAtZero` (for the list, or for one tab):
 * a count of 0 shows as a check mark (nothing is left to do); the accessible name keeps the number.
 * `mark`: the bottom line of the open tab has the colour and style of the words of that tab in the text panel (the
 * text page); no marker behind it. An icon is optional.
 */
import type { CSSProperties } from 'react';
import { CheckIcon, type Icon } from '@phosphor-icons/react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { MarkShape } from '../markLook';

export interface CountTab {
    value: string;
    label: string;
    count: number;
    icon?: Icon;
    mark?: MarkShape;
    /** This tab only; the prop of the list is the default. */
    checkAtZero?: boolean;
}

/** The line of a mark, as variables that only the open tab reads. */
function markStyle({ color, border = color ? 'solid' : 'dashed' }: MarkShape): CSSProperties {
    return {
        '--tab-line': color ?? 'var(--muted)',
        '--tab-style': border,
        '--tab-width': border === 'double' ? '3px' : '2px',
    } as CSSProperties;
}

const MARKED = 'aria-selected:border-b-(--tab-line) aria-selected:[border-bottom-style:var(--tab-style)] aria-selected:[border-bottom-width:var(--tab-width)]';

export function CountTabsList({ tabs, label, checkAtZero }: { tabs: CountTab[]; label?: string; checkAtZero?: boolean }) {
    return (
        // `relative`: the hidden "(0)" is absolute, and without it the page gets as wide as the tabs.
        <TabsList aria-label={label} className="relative overflow-x-auto overflow-y-hidden">
            {tabs.map(({ value, label: name, count, icon: TabIcon, mark, checkAtZero: tabCheckAtZero }) => (
                <TabsTrigger
                    key={value}
                    value={value}
                    className={cn('shrink-0 whitespace-nowrap', mark && MARKED)}
                    style={mark && markStyle(mark)}
                >
                    {TabIcon && <TabIcon size={16} className="text-(--accent)" aria-hidden />}
                    {/* One element: the gap of the tab is only between the icon and the text. */}
                    <span>
                        {name}{' '}
                        {(tabCheckAtZero ?? checkAtZero) && count === 0 ? (
                            <>
                                <span aria-hidden="true">
                                    (<CheckIcon size={13} weight="bold" className="inline align-[-1px] text-(--success)" />)
                                </span>
                                <span className="sr-only">(0)</span>
                            </>
                        ) : (
                            `(${count})`
                        )}
                    </span>
                </TabsTrigger>
            ))}
        </TabsList>
    );
}
