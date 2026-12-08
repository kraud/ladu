import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Skeleton } from '@/components/ui/skeleton';

interface StatCardProps {
    value: string;
    label: string;
    /** A one-line sub-caption below the number, or below the meter when both are given. */
    sub?: ReactNode;
    /** Renders a filled `.meter` bar between the number and `sub` (0-100, clamped). */
    meterPercent?: number;
    /** Accessible name of the meter, when it measures something other than `label`. */
    meterLabel?: string;
    /** Amber number + amber meter fill (not used by the dashboard cards now). */
    warn?: boolean;
    /** Two columns: a bigger number with its label on the left, the meter and the sub lines on the right. */
    split?: boolean;
    /** With `split`: classes of the number and label block. */
    mainClassName?: string;
    /** With `split`: an icon in the accent colour at the top right of the number, about half its height. */
    icon?: ReactNode;
}

/** Fill width in percent: clamped to 0-100, and at least 2% while there is progress, so a small share is still visible. */
const meterWidth = (percent: number) => (percent <= 0 ? 0 : Math.min(100, Math.max(2, percent)));

/**
 * One `dash-grid` stat tile: a big number, a label, and either a text
 * sub-line or a percent meter. Pure presentation — `UserInfoPanel` derives
 * every value via `selectors.ts` and owns the loading/data split.
 */
export function StatCard({ value, label, sub, meterPercent, meterLabel, warn, split, mainClassName, icon }: StatCardProps) {
    const number = <div className="s-num num">{value}</div>;
    const main = (
        <>
            {split && icon ? (
                <div className="flex items-start gap-1.5">
                    {number}
                    <span aria-hidden className="s-icon">{icon}</span>
                </div>
            ) : (
                number
            )}
            <div className="s-label">{label}</div>
        </>
    );
    return (
        <div className={cn('card stat-card', warn && 'warn', split && 'split')}>
            {split ? <div className={mainClassName}>{main}</div> : main}
            {meterPercent != null && (
                <div
                    className="meter"
                    role="progressbar"
                    aria-label={meterLabel ?? label}
                    aria-valuenow={meterPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                >
                    <span style={{ width: `${meterWidth(meterPercent)}%` }} />
                </div>
            )}
            {sub && <div className="s-sub">{sub}</div>}
        </div>
    );
}

/** Loading placeholder for `StatCard`, matching the mockup's `.sk-num`/`.sk-label` sizes. */
export function StatCardSkeleton() {
    return (
        <div className="card stat-card">
            <Skeleton className="sk-num" />
            <Skeleton className="sk-label" />
        </div>
    );
}
