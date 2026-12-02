/**
 * The "Keep the tag" card of a clone (the clone review page and the clone dialog): a large tag icon (grey while
 * the new tag is not kept, blue when it is), the checkbox with its hint, and the visibility of the new tag as
 * two button-style radios with a hint that says what the chosen one means. `columns`: the visibility is in the
 * right half of the card (the page). `stacked`: it is under the checkbox (the dialog, which is narrow).
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GlobeIcon, LockIcon, TagIcon } from '@phosphor-icons/react';
import { RadioButton } from '@/components/common/RadioButton';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup } from '@/components/ui/radio-group';
import type { TagVisibility } from '../types';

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
    const columns = layout === 'columns';
    return (
        <section className="card overflow-hidden" data-testid="keep-tag-section">
            <div className={columns ? 'flex flex-col sm:flex-row' : 'flex flex-col'}>
                <div className="flex min-w-0 flex-1 items-center gap-4 p-4">
                    <TagIcon
                        size={56}
                        weight="duotone"
                        aria-hidden="true"
                        data-testid="keep-tag-icon"
                        className={`shrink-0 transition-colors ${keepTag ? 'text-primary' : 'text-(--muted)'}`}
                    />
                    <div className="flex min-w-0 flex-col gap-1">
                        <label className="flex cursor-pointer items-center gap-2 text-sm">
                            <Checkbox checked={keepTag} onCheckedChange={(checked) => onKeepTagChange(Boolean(checked))} />
                            {t('tags:clone.keepTag')}
                        </label>
                        <span className="text-xs text-(--muted)">
                            {t(keepTag ? 'tags:clone.keepTagHintOn' : 'tags:clone.keepTagHintOff')}
                        </span>
                    </div>
                </div>
                {keepTag && canChooseVisibility && (
                    <div
                        className={`flex shrink-0 flex-col gap-2 border-t border-(--border) p-3 ${
                            columns ? 'sm:w-1/2 sm:border-t-0 sm:border-l' : ''
                        }`}
                    >
                        <RadioGroup
                            aria-label={t('tags:clone.visibilityLabel')}
                            className="flex-nowrap gap-2"
                            value={visibility}
                            onValueChange={(next) => onVisibilityChange(next as TagVisibility)}
                        >
                            <RadioButton
                                value="Private"
                                label={t('tags:form.visibilityPrivate')}
                                icon={<LockIcon size={16} aria-hidden="true" />}
                                className="flex-1"
                            />
                            <RadioButton
                                value="Public"
                                label={t('tags:form.visibilityPublic')}
                                icon={<GlobeIcon size={16} aria-hidden="true" />}
                                className="flex-1"
                            />
                        </RadioGroup>
                        <p className="text-center text-xs text-(--muted)">{t(`tags:clone.visibilityHint${visibility}`)}</p>
                    </div>
                )}
            </div>
            {note}
        </section>
    );
}
