/**
 * The tag of a saved list: a new one (made by the save itself), one of the user's own, or none.
 */
import { PlusIcon, ProhibitIcon, TagIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RadioButton } from '@/components/common/RadioButton';
import { Input } from '@/components/ui/input';
import { RadioGroup } from '@/components/ui/radio-group';
import { useIsDemo } from '@/features/demo/hooks';
import { TagCombobox, type TagComboboxItem } from '@/features/tags/components/TagCombobox';
import { TagVisibilityRadios } from '@/features/tags/components/TagVisibilityRadios';
import type { TagVisibility } from '@/features/tags/types';

export interface TagChoice {
    kind: 'new' | 'existing' | 'none';
    label: string;
    visibility: TagVisibility;
    tag?: TagComboboxItem;
}

export const NO_TAG: TagChoice = { kind: 'none', label: '', visibility: 'Private' };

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
        <section className="card card-pad flex flex-col gap-3">
            <h3 className="text-sm font-semibold">{t('wordRelated:addWordsPage.summary.tag')}</h3>
            <RadioGroup
                aria-label={t('wordRelated:addWordsPage.summary.tag')}
                className="gap-2"
                value={choice.kind}
                onValueChange={(kind) => onChange({ ...choice, kind: kind as TagChoice['kind'] })}
            >
                <RadioButton value="new" label={t('wordRelated:addWordsPage.summary.newTag')} icon={<PlusIcon size={16} />} />
                <RadioButton value="existing" label={t('wordRelated:addWordsPage.summary.existingTag')} icon={<TagIcon size={16} />} />
                <RadioButton value="none" label={t('wordRelated:addWordsPage.summary.noTag')} icon={<ProhibitIcon size={16} />} />
            </RadioGroup>

            {choice.kind === 'new' && (
                <div className="flex flex-wrap items-start gap-4">
                    <div className="field min-w-56 flex-1">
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
                    {!isDemo && (
                        <div className="flex min-w-56 flex-1 flex-col gap-2">
                            <TagVisibilityRadios
                                label={t('tags:form.visibilityField')}
                                visibility={choice.visibility}
                                onVisibilityChange={(visibility) => onChange({ ...choice, visibility })}
                            />
                        </div>
                    )}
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
        </section>
    );
}
