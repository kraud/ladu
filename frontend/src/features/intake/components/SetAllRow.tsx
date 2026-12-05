/**
 * "Set all to" of the words that the user already has: Skip, Add or Merge for every card, at the right, each
 * button above its button on the cards. The caret of Merge sets every card to Merge with "My version" or
 * "New version", as on the clone review page: here each word asks for its draft preview, as "Use mine" and
 * "Use new" do on one card. A word with a manual merge keeps it.
 */
import { useMutation } from '@tanstack/react-query';
import { PlusCircleIcon, UserIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { SplitButton } from '@/components/common/SplitButton';
import { Button } from '@/components/ui/button';
import { previewDraftMerge } from '@/features/words/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import type { IntakeAction } from '../intakeState';
import { draftMergeBody, preferredMerge } from '../rowMerge';
import type { SummaryRow } from '../summary';

/** Previews asked at the same time (the server looks up as many rows at once in `drafts`). */
const AT_ONCE = 4;

/** A long label takes two lines, so that the three stay as wide as the buttons below; German needs a smaller text. */
const BUTTON = 'h-auto min-h-7 min-w-0 flex-1 px-0.5 py-1 text-xs leading-tight whitespace-normal hyphens-auto wrap-anywhere [&:lang(de)]:text-[11px]';

export function SetAllRow({ have, dispatch }: { have: SummaryRow[]; dispatch: (action: IntakeAction) => void }) {
    const { t } = useTranslation();
    const user = useAuthStore((s) => s.user);
    const setAll = (decision: 'add' | 'skip' | 'merge') =>
        dispatch({ type: 'decide', rowIds: have.map((entry) => entry.row.id), decision });

    const prefer = useMutation({
        mutationFn: async (side: 'mine' | 'tag') => {
            setAll('merge');
            // One row only merges into one own word: the first one, as `summarize` has it (PL-25).
            const first = new Map(have.map((entry) => [entry.match!.word.id, entry] as const).reverse());
            const open = [...first.values()].filter(({ row, match }) => !(row.merge?.kind === 'manual' && row.merge.matchId === match!.word.id));
            let failed = false;
            for (let start = 0; start < open.length; start += AT_ONCE) {
                await Promise.all(open.slice(start, start + AT_ONCE).map(async (entry) => {
                    try {
                        const preview = await previewDraftMerge(draftMergeBody(entry));
                        const merge = preferredMerge(entry.match!.word.id, preview, side, user?.languages ?? []);
                        dispatch({ type: 'setMerge', rowId: entry.row.id, version: entry.row.version, merge });
                    } catch {
                        // The other words go on; this one waits for a choice on its card.
                        failed = true;
                    }
                }));
            }
            if (failed) toast.error(t('wordRelated:addWordsPage.merge.previewFailed'));
        },
    });

    const button = (decision: 'add' | 'skip') => (
        <Button type="button" size="sm" variant="outline" className={BUTTON} disabled={prefer.isPending} onClick={() => setAll(decision)}>
            {t(`wordRelated:addWordsPage.summary.${decision}`)}
        </Button>
    );

    return (
        // The right part is as wide as the button column of the cards.
        <div className="flex items-center max-[920px]:flex-col max-[920px]:items-stretch">
            <span className="label-n min-w-0 flex-1 px-1 text-right max-[920px]:px-3 max-[920px]:pt-2.5 max-[920px]:text-left">
                {t('tags:cloneReview.setAll')}
            </span>
            <div className="grid w-[272px] shrink-0 grid-cols-3 gap-2 border-l border-transparent px-3 py-2.5 max-[920px]:w-full max-[920px]:border-l-0">
                {button('skip')}
                {button('add')}
                <SplitButton
                    side="bottom"
                    className="min-w-0"
                    buttonClassName={cn(BUTTON, 'px-0')}
                    // Narrow, to leave the label its room.
                    caretClassName="w-[18px] px-0"
                    disabled={prefer.isPending}
                    onClick={() => setAll('merge')}
                    menuLabel={t('tags:cloneReview.setAllMerge.more')}
                    items={[
                        {
                            label: t('tags:cloneReview.setAllMerge.mine'),
                            icon: <UserIcon size={14} aria-hidden />,
                            onSelect: () => prefer.mutate('mine'),
                        },
                        {
                            label: t('wordRelated:addWordsPage.merge.newVersion'),
                            icon: <PlusCircleIcon size={14} aria-hidden />,
                            onSelect: () => prefer.mutate('tag'),
                        },
                    ]}
                >
                    {t('tags:cloneReview.choice.merge')}
                </SplitButton>
            </div>
        </div>
    );
}
