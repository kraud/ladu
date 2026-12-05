/**
 * The card of the tag of a copy or of a saved list (`KeepTagSection`, `IntakeTagPicker`): a large tag icon
 * (blue while there will be a tag, grey while not) with the choice next to it, and an optional second part for
 * the visibility. `columns`: that part is in the right half of the card (a page). `stacked`: it is under the
 * choice (a narrow dialog).
 */
import type { ReactNode } from 'react';
import { TagIcon } from '@phosphor-icons/react';

export function TagSectionCard({
    testId,
    active,
    layout,
    side,
    note,
    children,
}: {
    /** Test ids: `<testId>-section` and `<testId>-icon`. */
    testId: string;
    active: boolean;
    layout: 'columns' | 'stacked';
    /** The second part; none: the choice has the whole width. */
    side?: ReactNode;
    /** A note at the bottom of the card. */
    note?: ReactNode;
    children: ReactNode;
}) {
    const columns = layout === 'columns';
    return (
        <section className="card overflow-hidden" data-testid={`${testId}-section`}>
            <div className={columns ? 'flex flex-col sm:flex-row' : 'flex flex-col'}>
                <div className="flex min-w-0 flex-1 items-center gap-4 p-4">
                    <TagIcon
                        size={56}
                        weight="duotone"
                        aria-hidden="true"
                        data-testid={`${testId}-icon`}
                        className={`shrink-0 transition-colors ${active ? 'text-primary' : 'text-(--muted)'}`}
                    />
                    {children}
                </div>
                {side && (
                    <div
                        className={`flex shrink-0 flex-col justify-center gap-2 border-t border-(--border) p-3 ${
                            columns ? 'sm:w-1/2 sm:border-t-0 sm:border-l' : ''
                        }`}
                    >
                        {side}
                    </div>
                )}
            </div>
            {note}
        </section>
    );
}
