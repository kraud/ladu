/**
 * The tab list of a stage of `/add-words`: each tab has an icon in the accent colour, its name and its count.
 * On a phone the tabs scroll sideways. It goes inside `Tabs`.
 */
import type { Icon } from '@phosphor-icons/react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface CountTab {
    value: string;
    label: string;
    count: number;
    icon: Icon;
}

export function CountTabsList({ tabs, label }: { tabs: CountTab[]; label?: string }) {
    return (
        <TabsList aria-label={label} className="overflow-x-auto overflow-y-hidden">
            {tabs.map(({ value, label: name, count, icon: TabIcon }) => (
                <TabsTrigger key={value} value={value} className="shrink-0 whitespace-nowrap">
                    <TabIcon size={16} className="text-(--accent)" aria-hidden />
                    {name} ({count})
                </TabsTrigger>
            ))}
        </TabsList>
    );
}
