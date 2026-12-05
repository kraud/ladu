/**
 * Next to an Estonian word that came from Ekilex: Ekilex selects it by the English word of the meaning, not
 * by the meaning itself, so it can be a word of another meaning. The save does not wait for it.
 */
import { InfoIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';

export function EkilexMark() {
    const { t } = useTranslation();
    const text = t('wordRelated:addWordsPage.summary.ekilexCheck');
    return (
        // The padding makes the target of a finger larger than the icon.
        <IconTooltip label={text} text={text} className="-my-1.5 p-1.5 align-middle text-(--accent)">
            <InfoIcon size={15} aria-hidden />
        </IconTooltip>
    );
}
