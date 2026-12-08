/**
 * The Estonian text forms and the Estonian frequency rank (.context/features/word-intake.md,
 * "The forms of the index"). Used by lib/lexicon/formKeys.ts and scripts/lexicon/ingest-et.ts.
 */
const { searchKey }: typeof import('./searchKey') = require('./searchKey');
const { isStopWord }: typeof import('./stopwords') = require('./stopwords');

/**
 * Every Eesthetic cell (estonian_cells.csv) and the most forms that one word has in it
 * ("majja", "majasse"). The ingest fails when a new source version has more.
 */
export const ESTONIAN_CELL_SLOTS: Readonly<Record<string, number>> = {
    'nom.sg': 1, 'gen.sg': 1, 'part.sg': 2, 'ill.sg': 3, 'iness.sg': 2, 'elat.sg': 3, 'all.sg': 1, 'ad.sg': 1,
    'abl.sg': 1, 'trans.sg': 1, 'term.sg': 1, 'ess.sg': 1, 'abess.sg': 1, 'com.sg': 1,
    'nom.pl': 1, 'gen.pl': 2, 'part.pl': 2, 'ill.pl': 3, 'iness.pl': 3, 'elat.pl': 3, 'all.pl': 2, 'ad.pl': 2,
    'abl.pl': 2, 'trans.pl': 2, 'term.pl': 2, 'ess.pl': 2, 'abess.pl': 2, 'com.pl': 2,
    'ind.prs.1sg': 2, 'ind.prs.2sg': 2, 'ind.prs.3sg': 2, 'ind.prs.1pl': 2, 'ind.prs.2pl': 2, 'ind.prs.3pl': 2,
    'ind.prs.pers.neg': 2, 'ind.prs.impers': 2, 'ind.prs.impers.neg': 2,
    'ind.pst.ipfv.1sg': 2, 'ind.pst.ipfv.2sg': 2, 'ind.pst.ipfv.3sg': 2, 'ind.pst.ipfv.1pl': 2,
    'ind.pst.ipfv.2pl': 2, 'ind.pst.ipfv.3pl': 2, 'ind.pst.ipfv.impers': 2,
    'cond.prs.1sg': 1, 'cond.prs.2sg': 1, 'cond.prs.pers': 1, 'cond.prs.1pl': 1, 'cond.prs.2pl': 1,
    'cond.prs.3pl': 1, 'cond.prs.impers': 2,
    'cond.pst.1sg': 2, 'cond.pst.2sg': 2, 'cond.pst.pers': 2, 'cond.pst.1pl': 2, 'cond.pst.2pl': 2,
    'cond.pst.3pl': 2, 'cond.pst.impers': 2,
    'quot.prs.pers': 1, 'quot.prs.impers': 2, 'quot.pst.pers': 1, 'quot.pst.impers': 2,
    'imp.prs.2sg': 1, 'imp.prs.1pl': 1, 'imp.prs.2pl': 1, 'imp.prs.pers': 1, 'imp.prs.impers': 2,
    sup: 1, 'sup.abess': 1, 'sup.iness': 1, 'sup.elat': 1, 'sup.trans': 1, 'sup.impers': 2, inf: 1, ger: 1,
    'ptcp.prs.pers': 1, 'ptcp.prs.impers': 2, 'ptcp.pst.pers': 2, 'ptcp.pst.impers': 2,
};

/** The index-only case of one form of a cell: ('ill.sg', 1) → "illSgEE", ('ill.sg', 2) → "illSg2EE". */
export function estonianTextCase(cell: string, slot: number): string {
    const [first, ...rest] = cell.split('.');
    const name = first + rest.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
    return `${name}${slot > 1 ? slot : ''}EE`;
}

export const ESTONIAN_TEXT_CASES: readonly string[] = Object.entries(ESTONIAN_CELL_SLOTS)
    .flatMap(([cell, slots]) => Array.from({ length: slots }, (_, i) => estonianTextCase(cell, i + 1)))
    .sort();

/**
 * The frequency rank of each base form (its search key), 1 = most frequent.
 *
 * A source list ranks spellings, so the noun "või" (butter) gets the rank of "või" (or), and the
 * verb "võima" (can) can have none. The score of a base form is instead the corpus count of the forms
 * that **only** this base form has. A stop word does not count for a word that is not one itself
 * (a pronoun form is also a form of the noun "sell"). `fallback` (a rank list) decides a tie; a base
 * form with no count and no fallback rank gets no rank.
 */
export function estonianRanks(
    rows: { lemma: string; forms: Record<string, string> }[],
    counts: Map<string, number>,
    fallback: Map<string, number>,
): Map<string, number> {
    const owners = new Map<string, Set<string>>();
    const lemmas = new Map<string, string>();
    for (const row of rows) {
        const base = searchKey(row.lemma);
        lemmas.set(base, row.lemma);
        for (const form of [row.lemma, ...Object.values(row.forms)]) {
            const key = searchKey(form);
            (owners.get(key) ?? owners.set(key, new Set()).get(key)!).add(base);
        }
    }
    const score = new Map<string, number>();
    for (const [key, bases] of owners) {
        if (bases.size !== 1) continue;
        const [base] = bases;
        if (isStopWord('Estonian', key) && !isStopWord('Estonian', base)) continue;
        score.set(base, (score.get(base) ?? 0) + (counts.get(key) ?? 0));
    }
    const fallbackOf = (base: string) => fallback.get(lemmas.get(base)!) ?? Infinity;
    const ranked = [...lemmas.keys()]
        .filter((base) => (score.get(base) ?? 0) > 0 || fallbackOf(base) !== Infinity)
        .sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0) || fallbackOf(a) - fallbackOf(b) || a.localeCompare(b));
    return new Map(ranked.map((base, i) => [base, i + 1]));
}
