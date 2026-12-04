import { FlagIcon } from '@/components/common/FlagIcon';
import { cn } from '@/lib/utils';
import { UI_LANGUAGES, type UiLanguage } from '@/lib/language';

/**
 * Multi-select language toggle — the one way to tick several languages in a compact form (the Account
 * page, the practice settings, "Add all words from a list"). Each language is a `.chip` pill (flag + native name) toggled by a
 * click. Selection order is preserved in `value` — the array order is the
 * user's language preference (Review columns, translation-form order);
 * drag-to-reorder comes later (Phase 7).
 */
export function LanguagePicker({
    value,
    onChange,
    options = UI_LANGUAGES,
    className,
    'aria-invalid': ariaInvalid,
    'aria-label': ariaLabel,
}: {
    value: string[];
    onChange: (next: string[]) => void;
    /** The languages shown (default: all supported ones). */
    options?: readonly UiLanguage[];
    /** Layout of the row of chips (the gap, in a denser form). */
    className?: string;
    'aria-invalid'?: boolean;
    /** accessible name of the group, when the page has more than one group of language buttons */
    'aria-label'?: string;
}) {
    function toggle(label: string) {
        onChange(
            value.includes(label) ? value.filter((l) => l !== label) : [...value, label],
        );
    }

    return (
        <div className={cn('flex flex-wrap gap-2', className)} role="group" aria-label={ariaLabel} aria-invalid={ariaInvalid || undefined}>
            {options.map((lang) => (
                <button
                    key={lang.key}
                    type="button"
                    className="chip"
                    aria-pressed={value.includes(lang.label)}
                    onClick={() => toggle(lang.label)}
                >
                    <FlagIcon lang={lang.key} />
                    {lang.native}
                </button>
            ))}
        </div>
    );
}
