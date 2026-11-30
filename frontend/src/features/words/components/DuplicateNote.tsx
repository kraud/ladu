/**
 * "You already have this word" on Add word (.context/plans/word-intake-1-duplicates-merge.md, DM-1).
 * It informs only: Save stays as it is. The first (best) match shows; "+N more" lists the others.
 * "Open my word" asks first, then opens the word in a new browser tab, so the draft stays (O-5).
 */
import { useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CopyIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { languageByLabel, UI_LANGUAGES } from '@/lib/language';
import { useAuthStore } from '@/stores/authStore';
import { OpenWordDialog } from '../review/OpenWordDialog';
import { initialOrder } from '../review/languageOrder';
import { accountLanguageOrder } from '../review/search';
import type { WordMatch } from '../types';

export function DuplicateNote({ matches }: { matches: WordMatch[] }) {
    const { t } = useTranslation();
    const router = useRouter();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const [expanded, setExpanded] = useState(false);
    const [openId, setOpenId] = useState<string | null>(null);

    // The account's languages first, then the others the word has.
    const order = initialOrder(accountLanguageOrder(userLanguages ?? []), UI_LANGUAGES.map((l) => l.key));
    const labelOf = ({ word }: WordMatch) =>
        order
            .map((key) => word.forms[UI_LANGUAGES.find((l) => l.key === key)?.label as keyof typeof word.forms])
            .filter(Boolean)
            .join(' / ');
    const sentenceOf = (match: WordMatch) =>
        match.strength === 'weak'
            ? t('wordRelated:duplicateNote.possible', {
                  word: labelOf(match),
                  language: match.matchedLanguages.map((language) => languageByLabel(language)?.native ?? language).join(', '),
              })
            : t('wordRelated:duplicateNote.same', { word: labelOf(match) });

    const shown = expanded ? matches : matches.slice(0, 1);
    const hidden = matches.length - shown.length;
    const openMatch = matches.find((match) => match.word.id === openId);

    function openInNewTab(wordId: string) {
        const { href } = router.buildLocation({ to: '/word/$wordId', params: { wordId } });
        window.open(href, '_blank', 'noopener');
    }

    return (
        <div
            data-testid="duplicate-note"
            role="status"
            // Capped, so five matches do not fill a phone screen.
            className="flex max-h-[35dvh] items-start gap-2.5 overflow-y-auto rounded-lg border border-(--warning) bg-(--warning-soft) px-3 py-2 text-[13px]"
        >
            <CopyIcon size={16} weight="bold" aria-hidden="true" className="mt-1.5 shrink-0 text-(--warning)" />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                <ul className="flex w-full flex-col gap-1.5">
                    {shown.map((match) => (
                        <li key={match.word.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <span className="min-w-0 py-1 break-words">{sentenceOf(match)}</span>
                            <Button type="button" size="sm" variant="outline" onClick={() => setOpenId(match.word.id)}>
                                {t('wordRelated:duplicateNote.open')}
                            </Button>
                        </li>
                    ))}
                </ul>
                {hidden > 0 && (
                    <Button type="button" size="xs" variant="ghost" onClick={() => setExpanded(true)}>
                        {t('wordRelated:duplicateNote.more', { count: hidden })}
                    </Button>
                )}
                {/* Slice 1b-4 adds "Save and merge" here. */}
            </div>
            <OpenWordDialog
                wordId={openId}
                label={openMatch && labelOf(openMatch)}
                onClose={() => setOpenId(null)}
                onOpen={openInNewTab}
            />
        </div>
    );
}
