/**
 * The heading of a card on the start row of `/addWord` ("Start from a word", "Start from a text"): the icon (accent
 * colour) in a left column, and the title and hint in the right one, as the dashboard's greeting has its hand-waving
 * icon: 32 px on a desktop, as tall as the text beside it on a phone (`--start-h`, `useColumnHeightVar`).
 */
import type { Icon } from '@phosphor-icons/react';
import { useColumnHeightVar } from '@/lib/useColumnHeightVar';

export function StartCardHeading({
    icon: CardIcon,
    title,
    description,
    iconTestId = 'start-icon',
}: {
    icon: Icon;
    title: string;
    description: string;
    iconTestId?: string;
}) {
    const { containerRef, columnRef } = useColumnHeightVar<HTMLDivElement>('--start-h');
    return (
        <div ref={containerRef} className="flex items-center gap-3">
            <span aria-hidden data-testid={iconTestId} className="size-8 shrink-0 text-(--accent) max-[920px]:size-[var(--start-h,2rem)]">
                <CardIcon className="size-full" />
            </span>
            <div ref={columnRef} className="flex min-w-0 flex-col gap-1">
                <h2 className="h2">{title}</h2>
                <p className="text-sm text-muted-foreground">{description}</p>
            </div>
        </div>
    );
}
