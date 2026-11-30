/** A word as one line, "dog / Hund": the account's languages first, then the others the word has. */
import { languageByKey, UI_LANGUAGES } from '@/lib/language';
import { initialOrder } from './review/languageOrder';
import { accountLanguageOrder } from './review/search';
import type { Lang } from '@/ts/enums';

export function formsLabel(forms: Partial<Record<Lang, string>>, userLanguages: readonly string[]): string {
    return initialOrder(accountLanguageOrder(userLanguages), UI_LANGUAGES.map((language) => language.key))
        .map((key) => forms[languageByKey(key)!.label as Lang])
        .filter(Boolean)
        .join(' / ');
}
