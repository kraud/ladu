/** The colour of a part of speech in the text panel (tokens `--pos-*` of `styles/tokens.css`). */
const COLOR: Record<string, string> = {
    Noun: 'var(--pos-noun)',
    Verb: 'var(--pos-verb)',
    Adjective: 'var(--pos-adjective)',
    Adverb: 'var(--pos-adverb)',
    Conjunction: 'var(--pos-conjunction)',
    Preposition: 'var(--pos-preposition)',
};

/** undefined: a part of speech with no colour (the panel then marks the word as "no part of speech"). */
export const partOfSpeechColor = (partOfSpeech: string | undefined): string | undefined =>
    partOfSpeech ? COLOR[partOfSpeech] : undefined;

/** The order of the parts of speech in the legend: the order of the app. */
const ORDER = Object.keys(COLOR);
export const partOfSpeechRank = (partOfSpeech: string): number => {
    const index = ORDER.indexOf(partOfSpeech);
    return index === -1 ? ORDER.length : index;
};
