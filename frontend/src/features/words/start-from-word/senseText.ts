/** How a dictionary sense and its words are written, in "Start from a word" and in a list of words. */

/** "bank — financial institution"; for an English start the word is the English word, so only the meaning. */
export function senseLine({ english, sense }: { english: string; sense: string }, fromLanguage: string): string {
    if (fromLanguage === 'English') return sense;
    return sense ? `${english} — ${sense}` : english;
}

/** A word with its article, when it has one: "die Bank". */
export const wordWithGender = ({ word, gender }: { word: string; gender?: string }): string => (gender ? `${gender} ${word}` : word);
