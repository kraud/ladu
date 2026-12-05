/**
 * In place of an Estonian word that the dictionary gets only when the words are built: a short text and an
 * information icon with the explanation.
 */
import { InfoIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';

export function EstonianLater() {
    const { t } = useTranslation();
    return (
        <span className="inline-flex items-center gap-1">
            <span className="hint">{t('wordRelated:addWordsPage.meaning.ekilex')}</span>
            <IconTooltip
                label={t('wordRelated:addWordsPage.meaning.ekilexHelpLabel')}
                text={t('wordRelated:addWordsPage.meaning.ekilexHelp')}
                className="text-(--muted) hover:text-foreground"
            >
                <InfoIcon size={16} />
            </IconTooltip>
        </span>
    );
}
