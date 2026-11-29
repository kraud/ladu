import type { WordMeaning } from './types';

/**
 * "run (to move quickly on two feet)", or "run" for a sense with no label. Both parts are dictionary
 * data in English, the hub of the dictionary: they are not translated.
 */
export function formatMeaning({ lemma, sense }: Pick<WordMeaning, 'lemma' | 'sense'>): string {
    return sense === '' ? lemma : `${lemma} (${sense})`;
}
