/**
 * The visibility of a new tag as two button-style radios, each with what it means under its title (the
 * clone review, the clone dialog, "Add all words from a list").
 */
import { GlobeIcon, LockIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RadioButton } from '@/components/common/RadioButton';
import { RadioGroup } from '@/components/ui/radio-group';
import type { TagVisibility } from '../types';

export function TagVisibilityRadios({
    visibility,
    onVisibilityChange,
    label,
}: {
    visibility: TagVisibility;
    onVisibilityChange: (visibility: TagVisibility) => void;
    /** The accessible name of the group; default: the copy of a clone. */
    label?: string;
}) {
    const { t } = useTranslation();
    return (
        <RadioGroup
            aria-label={label ?? t('tags:clone.visibilityLabel')}
            className="flex-nowrap gap-2"
            value={visibility}
            onValueChange={(next) => onVisibilityChange(next as TagVisibility)}
        >
            <RadioButton
                value="Private"
                label={t('tags:form.visibilityPrivate')}
                description={t('tags:clone.visibilityHintPrivate')}
                icon={<LockIcon size={16} aria-hidden="true" />}
                className="flex-1"
            />
            <RadioButton
                value="Public"
                label={t('tags:form.visibilityPublic')}
                description={t('tags:clone.visibilityHintPublic')}
                icon={<GlobeIcon size={16} aria-hidden="true" />}
                className="flex-1"
            />
        </RadioGroup>
    );
}
