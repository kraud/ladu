import { cn } from '@/lib/utils';
import { BrandLogo } from './BrandLogo';

/**
 * A screen (or, `inline`, a page area) while something runs: the bubble logo, a loading bar and one line at a time. The bar fills to 90%
 * in `barMs` and stays there. It shows time, not an amount of work. The demo start (`DemoTransition`) and the
 * automatic run of a pasted text (`AutoRunScreen`) use it.
 */
export function LoadingStory({
    label,
    progressLabel,
    line,
    barMs,
    endless,
    inline,
    phase = 'showing',
    fadeMs = 0,
}: {
    /** The name of the screen, for a screen reader. */
    label: string;
    progressLabel: string;
    line?: string;
    barMs: number;
    /** A light moves over the bar all the time, so that a long run does not look stuck. */
    endless?: boolean;
    /** It covers only its parent (which is `relative`), so the app header, the page title and the bottom bar stay. */
    inline?: boolean;
    /** `leaving`: the bar fills up and the screen fades out in `fadeMs`. */
    phase?: 'showing' | 'leaving';
    fadeMs?: number;
}) {
    return (
        <div
            className={cn('loading-story', inline && 'loading-story-inline')}
            data-phase={phase}
            style={{ transitionDuration: `${fadeMs}ms` }}
            role="status"
            aria-live="polite"
            aria-label={label}
        >
            <div className="loading-story-body">
                <BrandLogo variant="outline" height={112} />
                {/* No value: the bar shows time passing, not a measured amount of work. */}
                <div className="loading-story-bar" data-endless={endless || undefined} role="progressbar" aria-label={progressLabel}>
                    <span style={{ animationDuration: `${barMs}ms` }} />
                </div>
                {line && (
                    <p key={line} className="loading-story-line">
                        {line}
                    </p>
                )}
            </div>
        </div>
    );
}
