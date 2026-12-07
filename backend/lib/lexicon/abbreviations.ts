import type { LanguageName } from '../languages';

/**
 * The abbreviations of a text. They are not words to learn, so `splitText` does not give them.
 *
 * An entry matches with or without its last dot ("Mr", "Mr."), in any letter case. So an entry must never be
 * a word of its language: "fig", "no" and "Art" are real words and are not here. A single letter before a dot
 * ("e.g.", "z. B.", "J. Smith") needs no entry: `splitText` drops it by rule.
 */
const SHARED = 'etc cf km cm mm kg mg ml';

const ABBREVIATIONS: Record<LanguageName, string> = {
    English: 'Mr Mrs Ms Mx Dr Prof Jr Sr St Mt Capt Sgt Lt Gen Gov Inc Ltd Corp vs approx dept appt vol pp pg eg ie',
    Spanish: 'Sr Sra Srta Dr Dra Prof Profa Lic Ing Ud Uds Vd Vds aprox núm pág págs avda p.ej EE.UU',
    German: 'Hr Fr Dr Prof Nr Str bzw usw bzgl ggf evtl inkl exkl vgl zzgl sog Jh ca vs Mio Mrd Std Tel Abb Hrsg',
    French: 'MM Mme Mmes Mlle Mlles Mgr Dr Pr av bd env p.ex c.-à-d',
    Estonian: 'hr pr prl dr prof nt jne jms jpt jt st s.t s.o vt vrd lk nr sh mh nn tn ca',
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "p.ej" also matches "p. ej.". The longest entry comes first, so "EE.UU" wins over a shorter one. */
const patternOf = (list: string) => {
    const entries = list.split(' ').sort((a, b) => b.length - a.length).map((entry) => escape(entry).replace(/\\\./g, '\\.\\s*'));
    return new RegExp(`(?<![\\p{L}\\p{M}'’-])(?:${entries.join('|')})(?![\\p{L}\\p{M}'’-])\\.?`, 'giu');
};

const PATTERNS = Object.fromEntries(
    (Object.keys(ABBREVIATIONS) as LanguageName[]).map((language) => [language, patternOf(`${ABBREVIATIONS[language]} ${SHARED}`)]),
) as Record<LanguageName, RegExp>;

export const abbreviationPattern = (language: LanguageName): RegExp => PATTERNS[language];
