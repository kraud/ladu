/**
 * "N words to merge", with a link to the merge queue (.context/plans/word-intake-2-follow-clone.md,
 * FC-18 and FC-26): on the page of a new tag for its pairs, and on the word list for the pairs with no
 * tag. Nothing with no pair, or when the request fails.
 */
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowsMergeIcon } from '@phosphor-icons/react';
import { buttonVariants } from '@/components/ui/button';
import { useMergeQueue } from '../hooks';

/** `sourceTag`: a tag id, or `'none'` for the pairs with no tag. */
export function MergeQueueBanner({ sourceTag }: { sourceTag: string }) {
    const { t } = useTranslation();
    const count = useMergeQueue(sourceTag).data?.length ?? 0;
    if (count === 0) return null;

    return (
        <div className="card flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5" data-testid="merge-queue-banner">
            <span className="flex items-center gap-2 text-sm">
                <ArrowsMergeIcon size={16} aria-hidden="true" className="text-primary" />
                {t('wordRelated:mergeQueue.banner', { count })}
            </span>
            <Link to="/merge-queue" search={{ sourceTag }} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                {t('wordRelated:mergeQueue.bannerAction')}
            </Link>
        </div>
    );
}
