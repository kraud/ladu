/**
 * The "Keep the tag" card of a clone (the clone review page and the clone dialog): a large tag icon (grey while
 * the new tag is not kept, blue when it is), the checkbox with its hint, and the visibility of the new tag as
 * two button-style radios with a hint that says what the chosen one means. `columns`: the visibility is in the
 * right half of the card (the page). `stacked`: it is under the checkbox (the dialog, which is narrow).
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@/components/ui/checkbox';
import type { TagVisibility } from '../types';
import { TagSectionCard } from './TagSectionCard';
import { TagVisibilityRadios } from './TagVisibilityRadios';

interface Props {
    keepTag: boolean;
    onKeepTagChange: (keepTag: boolean) => void;
    visibility: TagVisibility;
    onVisibilityChange: (visibility: TagVisibility) => void;
    /** False in a demo: the copy is always Private there. */
    canChooseVisibility: boolean;
    layout: 'columns' | 'stacked';
    /** A note at the bottom of the card (the end of a follow). */
    note?: ReactNode;
}

export function KeepTagSection({
    keepTag,
    onKeepTagChange,
    visibility,
    onVisibilityChange,
    canChooseVisibility,
    layout,
    note,
}: Props) {
    const { t } = useTranslation();
    return (
        <TagSectionCard
            testId="keep-tag"
            active={keepTag}
            layout={layout}
            note={note}
            side={
                keepTag &&
                canChooseVisibility && <TagVisibilityRadios visibility={visibility} onVisibilityChange={onVisibilityChange} />
            }
        >
            <div className="flex min-w-0 flex-col gap-1">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={keepTag} onCheckedChange={(checked) => onKeepTagChange(Boolean(checked))} />
                    {t('tags:clone.keepTag')}
                </label>
                <span className="text-xs text-(--muted)">{t(keepTag ? 'tags:clone.keepTagHintOn' : 'tags:clone.keepTagHintOff')}</span>
            </div>
        </TagSectionCard>
    );
}
