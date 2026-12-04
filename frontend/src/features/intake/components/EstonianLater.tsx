/**
 * In place of an Estonian word that the dictionary gets only when the words are built: a short text and an
 * information icon with the explanation. The tooltip opens on hover and focus, and on a tap (a phone).
 */
import { useState } from 'react';
import { InfoIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function EstonianLater() {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    return (
        <span className="inline-flex items-center gap-1">
            <span className="hint">{t('wordRelated:addWordsPage.meaning.ekilex')}</span>
            <Tooltip open={open} onOpenChange={setOpen}>
                <TooltipTrigger
                    closeOnClick={false}
                    render={
                        <button
                            type="button"
                            className="inline-grid cursor-help place-items-center text-(--muted) hover:text-foreground"
                            aria-label={t('wordRelated:addWordsPage.meaning.ekilexHelpLabel')}
                            onClick={(event) => {
                                // In a row of a meaning, a tap on the icon must not choose the meaning.
                                event.stopPropagation();
                                setOpen(true);
                            }}
                        >
                            <InfoIcon size={16} />
                        </button>
                    }
                />
                <TooltipContent className="max-w-64">{t('wordRelated:addWordsPage.meaning.ekilexHelp')}</TooltipContent>
            </Tooltip>
        </span>
    );
}
