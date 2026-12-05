/** The heading cells of the language columns of a word table: flag and code. */
import { FlagIcon } from '@/components/common/FlagIcon';
import { languageByLabel } from '@/lib/language';

export function LanguageHeadings({ languages }: { languages: readonly string[] }) {
    return languages.map((language) => {
        const known = languageByLabel(language);
        return (
            <th key={language} className="lang-col">
                <span className="flex items-center gap-1.5">
                    <FlagIcon lang={known?.key ?? language} title={known?.native ?? language} />
                    {known?.key}
                </span>
            </th>
        );
    });
}
