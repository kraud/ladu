/**
 * Chooses the tag of a saved list (`TagChoice`), in the tag card of the clone review (`TagSectionCard`): new,
 * existing or none; the visibility of a new tag is in the right half.
 */
import { PlusIcon, ProhibitIcon, TagIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RadioButton } from '@/components/common/RadioButton';
import { Input } from '@/components/ui/input';
import { RadioGroup } from '@/components/ui/radio-group';
import { useIsDemo } from '@/features/demo/hooks';
import { TagCombobox } from '@/features/tags/components/TagCombobox';
import { TagSectionCard } from '@/features/tags/components/TagSectionCard';
import { TagVisibilityRadios } from '@/features/tags/components/TagVisibilityRadios';
import type { TagChoice } from '../types';

export function IntakeTagPicker({
    choice,
    onChange,
    labelError,
}: {
    choice: TagChoice;
    onChange: (choice: TagChoice) => void;
    /** The server refused the label of the new tag. */
    labelError?: string;
}) {
    const { t } = useTranslation();
    // A demo's tag is always Private (demo.md D10 b): no choice to make.
    const isDemo = useIsDemo();

    return (
        <TagSectionCard
            testId="intake-tag"
            active={choice.kind !== 'none'}
            layout="columns"
            side={
                choice.kind === 'new' &&
                !isDemo && (
                    <TagVisibilityRadios
                        label={t('tags:form.visibilityField')}
                        visibility={choice.visibility}
                        onVisibilityChange={(visibility) => onChange({ ...choice, visibility })}
                    />
                )
            }
        >
            <div className="flex min-w-0 flex-1 flex-col gap-2">
                {/* From 921 px the hint is beside the buttons; on a phone it is under them. */}
                <div className="flex flex-col gap-2 min-[921px]:flex-row min-[921px]:items-center min-[921px]:gap-4">
                    <RadioGroup
                        aria-label={t('wordRelated:addWordsPage.summary.tag')}
                        className="gap-2 min-[921px]:w-auto min-[921px]:shrink-0"
                        value={choice.kind}
                        onValueChange={(kind) => onChange({ ...choice, kind: kind as TagChoice['kind'] })}
                    >
                        <RadioButton value="new" label={t('wordRelated:addWordsPage.summary.newTag')} icon={<PlusIcon size={16} />} />
                        <RadioButton value="existing" label={t('wordRelated:addWordsPage.summary.existingTag')} icon={<TagIcon size={16} />} />
                        <RadioButton value="none" label={t('wordRelated:addWordsPage.summary.noTag')} icon={<ProhibitIcon size={16} />} />
                    </RadioGroup>
                    {/* What the chosen option does. A new tag needs no hint: its fields say it. */}
                    {choice.kind !== 'new' && (
                        <p className="min-w-0 text-xs text-(--muted)">{t(`wordRelated:addWordsPage.summary.tagHint.${choice.kind}`)}</p>
                    )}
                </div>

                {choice.kind === 'new' && (
                    <div className="field">
                        <label htmlFor="intake-tag-name" className="text-[12.5px] font-semibold">
                            {t('wordRelated:addWordsPage.summary.tagName')}
                        </label>
                        <Input
                            id="intake-tag-name"
                            value={choice.label}
                            aria-invalid={labelError ? true : undefined}
                            onChange={(event) => onChange({ ...choice, label: event.target.value })}
                        />
                        {labelError && <span role="alert" className="text-xs text-(--danger)">{labelError}</span>}
                    </div>
                )}

                {choice.kind === 'existing' && (
                    <TagCombobox
                        mode="add"
                        allowCreate={false}
                        selected={choice.tag ? [choice.tag] : []}
                        // One tag: the last pick replaces the one before it.
                        onSelectedChange={(next) => onChange({ ...choice, tag: next.at(-1) })}
                    />
                )}
            </div>
        </TagSectionCard>
    );
}
