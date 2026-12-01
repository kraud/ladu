/**
 * "You already have this word", on Add word and in the clone dialog of a followed word
 * (.context/features/word-intake.md, DM-1). It informs only: Save and Clone stay as they are. The first
 * (best) match shows; "+N more" lists the others. "Open my word" asks first, then opens the word in a new
 * browser tab, so the draft stays (O-5). With `onSaveAndMerge` (Add word), "Save and merge" saves the
 * draft and opens the merge of the two words.
 */
import { useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowsMergeIcon, CopyIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { languageByLabel } from '@/lib/language';
import { useAuthStore } from '@/stores/authStore';
import { OpenWordDialog } from '../review/OpenWordDialog';
import { formsLabel } from '../formsLabel';
import type { WordMatch } from '../types';

export interface DuplicateNoteProps {
    matches: WordMatch[];
    /** Called with the id of the existing word. Without it there is no "Save and merge" button. */
    onSaveAndMerge?: (wordId: string) => void;
    /** The draft cannot be saved now: the same rule as "Save word". */
    saveDisabled?: boolean;
}

export function DuplicateNote({ matches, onSaveAndMerge, saveDisabled }: DuplicateNoteProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const userLanguages = useAuthStore((s) => s.user?.languages);
    const [expanded, setExpanded] = useState(false);
    const [openId, setOpenId] = useState<string | null>(null);

    const labelOf = ({ word }: WordMatch) => formsLabel(word.forms, userLanguages ?? []);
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
                            <span className="flex flex-wrap gap-2">
                                <Button type="button" size="sm" variant="outline" onClick={() => setOpenId(match.word.id)}>
                                    {t('wordRelated:duplicateNote.open')}
                                </Button>
                                {onSaveAndMerge && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={saveDisabled}
                                        onClick={() => onSaveAndMerge(match.word.id)}
                                    >
                                        <ArrowsMergeIcon size={14} aria-hidden="true" />
                                        {t('wordRelated:duplicateNote.merge')}
                                    </Button>
                                )}
                            </span>
                        </li>
                    ))}
                </ul>
                {hidden > 0 && (
                    <Button type="button" size="xs" variant="ghost" onClick={() => setExpanded(true)}>
                        {t('wordRelated:duplicateNote.more', { count: hidden })}
                    </Button>
                )}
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
