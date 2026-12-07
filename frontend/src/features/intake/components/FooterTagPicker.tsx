/**
 * The tag of a saved list (`TagChoice`), in the bottom bar of the summary: a tag icon (blue while there will be a
 * tag, grey while not), a split button that says the choice and changes it, then what the choice needs.
 * "No tag": the main button is off. "New tag": a visibility button inside the split button, and the name field.
 * "Existing tag": the tag search. A hint icon says what "No tag" and "Existing tag" do. The tick "Add the tag to
 * the words you already have" is in the menu. On a phone, with a tag, all of this is one row above "Save"; with
 * "No tag" it shares the row of "Save".
 */
import { GlobeIcon, InfoIcon, LockIcon, PlusIcon, ProhibitIcon, TagIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';
import { SplitButton } from '@/components/common/SplitButton';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { useIsDemo } from '@/features/demo/hooks';
import { TagCombobox } from '@/features/tags/components/TagCombobox';
import type { TagVisibility } from '@/features/tags/types';
import { cn } from '@/lib/utils';
import type { TagChoice } from '../types';

const VISIBILITIES = [
    { value: 'Private', name: 'tags:form.visibilityPrivate', hint: 'tags:clone.visibilityHintPrivate', icon: LockIcon },
    { value: 'Public', name: 'tags:form.visibilityPublic', hint: 'tags:clone.visibilityHintPublic', icon: GlobeIcon },
] as const;

export function FooterTagPicker({
    choice,
    onChange,
    labelError,
    link,
    disabled,
    phone,
}: {
    choice: TagChoice;
    onChange: (choice: TagChoice) => void;
    /** The server refused the label of the new tag. */
    labelError?: string;
    /** The tick for the words that the user already has; none: there are no such words. */
    link?: { checked: boolean; onChange: (checked: boolean) => void };
    disabled: boolean;
    phone: boolean;
}) {
    const { t } = useTranslation();
    // A demo's tag is always Private (demo.md D10 b): no choice to make.
    const isDemo = useIsDemo();
    const summary = (key: string) => t(`wordRelated:addWordsPage.summary.${key}`);
    const kinds = [
        { kind: 'new', label: summary('newTag'), icon: <PlusIcon size={16} aria-hidden /> },
        { kind: 'existing', label: summary('existingTag'), icon: <TagIcon size={16} aria-hidden /> },
        { kind: 'none', label: summary('noTag'), icon: <ProhibitIcon size={16} aria-hidden /> },
    ] as const;
    const chosen = kinds.find((entry) => entry.kind === choice.kind)!;
    const visibility = VISIBILITIES.find((entry) => entry.value === choice.visibility)!;
    const hint = choice.kind === 'new' ? undefined : summary(`tagHint.${choice.kind}`);

    return (
        <fieldset disabled={disabled} className="contents">
            {/* The same elements in both layouts, so a field keeps its focus. */}
            <div className={phone && choice.kind !== 'none' ? 'order-first flex w-full items-center gap-1.5' : 'contents'}>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2" data-testid="intake-tag-section">
                    <TagIcon
                        size={phone ? 22 : 28}
                        weight="duotone"
                        aria-hidden="true"
                        data-testid="intake-tag-icon"
                        className={cn('shrink-0 transition-colors', choice.kind === 'none' ? 'text-(--muted)' : 'text-primary')}
                    />
                    <SplitButton
                        menuLabel={summary('tag')}
                        align="start"
                        disabled={disabled}
                        mainDisabled={choice.kind === 'none'}
                        items={[
                            ...kinds.map(({ kind, label, icon }) => ({ label, icon, onSelect: () => onChange({ ...choice, kind }) })),
                            ...(choice.kind !== 'none' && link
                                ? [{ label: summary('link'), checked: link.checked, onSelect: () => link.onChange(!link.checked) }]
                                : []),
                        ]}
                        middle={
                            choice.kind === 'new' &&
                            !isDemo && (
                                <DropdownMenu>
                                    <DropdownMenuTrigger
                                        render={
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="-ml-px h-auto self-stretch rounded-none px-2"
                                                aria-label={`${t('tags:form.visibilityField')}: ${t(visibility.name)}`}
                                                disabled={disabled}
                                            >
                                                <visibility.icon size={16} aria-hidden="true" />
                                            </Button>
                                        }
                                    />
                                    <DropdownMenuContent side="top" align="start" className="w-max max-w-72">
                                        <DropdownMenuRadioGroup
                                            value={choice.visibility}
                                            onValueChange={(next) => onChange({ ...choice, visibility: next as TagVisibility })}
                                        >
                                            {VISIBILITIES.map(({ value, name, hint: about, icon: VisibilityIcon }) => (
                                                <DropdownMenuRadioItem key={value} value={value} closeOnClick className="items-start">
                                                    <VisibilityIcon size={16} aria-hidden="true" className="mt-0.5" />
                                                    <span className="flex flex-col">
                                                        <span>{t(name)}</span>
                                                        <span className="text-xs text-(--muted)">{t(about)}</span>
                                                    </span>
                                                </DropdownMenuRadioItem>
                                            ))}
                                        </DropdownMenuRadioGroup>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            )
                        }
                    >
                        {chosen.label}
                    </SplitButton>
                </div>

                {choice.kind !== 'none' && (
                    <div className={cn('min-w-0', phone ? 'flex-1' : 'w-56')}>
                        {choice.kind === 'new' ? (
                            <Input
                                aria-label={summary('tagName')}
                                placeholder={summary('tagName')}
                                value={choice.label}
                                aria-invalid={labelError ? true : undefined}
                                onChange={(event) => onChange({ ...choice, label: event.target.value })}
                            />
                        ) : (
                            <TagCombobox
                                mode="add"
                                allowCreate={false}
                                oneLine
                                selected={choice.tag ? [choice.tag] : []}
                                // One tag: the last pick replaces the one before it.
                                onSelectedChange={(next) => onChange({ ...choice, tag: next.at(-1) })}
                            />
                        )}
                    </div>
                )}

                {hint && (
                    <IconTooltip label={hint} text={hint} className="size-8 shrink-0 text-(--muted) max-sm:w-7">
                        <InfoIcon size={18} aria-hidden />
                    </IconTooltip>
                )}
            </div>
            {choice.kind === 'new' && labelError && (
                <span role="alert" className="order-first w-full text-xs text-(--danger)">{labelError}</span>
            )}
        </fieldset>
    );
}
