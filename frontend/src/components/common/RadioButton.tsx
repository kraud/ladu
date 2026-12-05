/**
 * A radio that looks like a button: for a choice with few options, one of which is always selected
 * (the clone review: Skip / Clone / Merge; the visibility: Private / Public). It is a real
 * radio (keyboard arrows, screen readers), so it goes inside a `RadioGroup`. The selected one has the dark
 * fill and a check mark instead of its icon, as the choice buttons of the compare cards. With a
 * `description`, the icon and label are a larger title and the description is under them, in the button.
 */
import { useId, type ReactNode } from 'react';
import { Radio } from '@base-ui/react/radio';
import { CheckIcon } from '@phosphor-icons/react';
import { cn } from 'cn';

interface Props {
    value: string;
    label: string;
    /** A text under the title. It is the accessible description; `label` stays the name. */
    description?: string;
    icon: ReactNode;
    /** `square`: the icon above the label, for a tall button. `inline`: the icon beside the label. */
    layout?: 'square' | 'inline';
    className?: string;
    disabled?: boolean;
}

export function RadioButton({ value, label, description, icon, layout = 'inline', className, disabled }: Props) {
    const id = useId();
    const marks = (
        <>
            <span aria-hidden="true" className="grid place-items-center in-data-checked:hidden">
                {icon}
            </span>
            <span aria-hidden="true" className="hidden place-items-center in-data-checked:grid">
                <CheckIcon size={16} weight="bold" />
            </span>
        </>
    );
    return (
        <Radio.Root
            value={value}
            disabled={disabled}
            data-slot="radio-button"
            {...(description ? { 'aria-labelledby': `${id}-label`, 'aria-describedby': `${id}-description` } : {})}
            className={cn(
                'flex cursor-pointer items-center justify-center rounded-lg border border-input bg-background text-center text-[13px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-(--accent-soft) disabled:cursor-not-allowed disabled:opacity-45 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-checked:hover:bg-primary/80',
                description ? 'flex-col justify-start gap-1 px-3 py-2.5' : layout === 'square' ? 'flex-col gap-1.5 px-1.5 py-2' : 'h-8 gap-1.5 px-3',
                className,
            )}
        >
            {description ? (
                <>
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                        {marks}
                        <span id={`${id}-label`}>{label}</span>
                    </span>
                    <span id={`${id}-description`} className="text-xs font-normal text-(--muted) italic in-data-checked:text-primary-foreground">
                        {description}
                    </span>
                </>
            ) : (
                <>
                    {marks}
                    {label}
                </>
            )}
        </Radio.Root>
    );
}
