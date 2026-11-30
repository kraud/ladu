/** The colour of a gender chip: the word table and the merge screen. */
const GENDER_CLASS: Record<string, string> = {
    der: 'gender-m',
    el: 'gender-m',
    le: 'gender-m',
    die: 'gender-f',
    la: 'gender-f',
    das: 'gender-n',
};

/** A gendered case word's CSS class, tolerant of the two-language "el/la" neutral spelling. */
export function genderClass(word: string): string | undefined {
    return GENDER_CLASS[word.toLowerCase()];
}
