/** The few facts of a translation that the merge screen shows without all its forms. */
import { primaryCaseWord } from '@/lib/words';
import type { TranslationBE } from '../types';
import type { PartOfSpeech } from '@/ts/enums';

const isGender = (caseName: string) => /^gender[A-Z]{2}$/.test(caseName);

/** The base form; a word that misses it (an old row) shows its first stored form. */
export function shownForm(pos: PartOfSpeech, translation: TranslationBE): string {
    return (
        primaryCaseWord(pos, translation) ||
        (translation.cases.find((item) => !isGender(item.caseName))?.word ?? '')
    );
}

export const genderOf = (translation: TranslationBE): string | undefined =>
    translation.cases.find((item) => isGender(item.caseName))?.word;

/** The stored forms; the gender is a property of the word, not a form. */
export const formCount = (translation: TranslationBE): number =>
    translation.cases.filter((item) => !isGender(item.caseName)).length;
