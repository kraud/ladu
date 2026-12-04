/**
 * The visibility of a new tag as two button-style radios, with a line that says what the chosen one
 * means (the clone review, "Add all words from a list").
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
        <>
            <RadioGroup
                aria-label={label ?? t('tags:clone.visibilityLabel')}
                className="flex-nowrap gap-2"
                value={visibility}
                onValueChange={(next) => onVisibilityChange(next as TagVisibility)}
            >
                <RadioButton value="Private" label={t('tags:form.visibilityPrivate')} icon={<LockIcon size={16} aria-hidden="true" />} className="flex-1" />
                <RadioButton value="Public" label={t('tags:form.visibilityPublic')} icon={<GlobeIcon size={16} aria-hidden="true" />} className="flex-1" />
            </RadioGroup>
            <p className="text-center text-xs text-(--muted)">{t(`tags:clone.visibilityHint${visibility}`)}</p>
        </>
    );
}
