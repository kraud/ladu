/**
 * German selector table: app case field → where its value is in a kaikki entry.
 * Case names: frontend/src/ts/enums.ts (NounCases, VerbCases). Engine: ../select.ts.
 *
 * Format decisions (parity with today's german-verbs / german-words output):
 * - Perfect and Futur I store the main verb only. The form shows the auxiliary itself
 *   (deAdornment in the form config), so "habe getanzt" → "getanzt", "werde gehen" → "gehen".
 * - Separable verbs store the joined form ("anruft", "anrief"), which kaikki tags
 *   `subordinate-clause`. Main-clause rows ("ruft an") are the second choice.
 * - `caseTypeDE` (the object cases a verb takes) is only partly known: just the accusative (D32).
 */

import type { CaseSelector, FormSelector, LexiconEntry } from '../select';
const { selectForm, senseTags }: typeof import('../select') = require('../select');
const { conjunctionSelectors, prepositionSelectors, governedCaseDE}: typeof import('./functionWords') = require('./functionWords');

const GENDER_ARTICLE: Record<string, string> = { masculine: 'der', feminine: 'die', neuter: 'das' };

/** Mirrors PrefixesVerbDE in frontend/src/ts/enums.ts. Keep the two equal. */
const SEPARABLE_PREFIXES = [
    'ab', 'an', 'auf', 'aus', 'bei', 'da', 'dar', 'durch', 'ein', 'fern', 'fest', 'fort', 'gegen',
    'her', 'hin', 'los', 'mit', 'nach', 'nieder', 'um', 'vor', 'weg', 'wieder', 'zu', 'zusammen', 'zurück',
];

/** First gender tag in sense order. A noun with several genders gets the first one. */
function genderDE(entry: LexiconEntry): string | undefined {
    const tag = senseTags(entry).find((t) => t in GENDER_ARTICLE);
    return tag ? GENDER_ARTICLE[tag] : undefined;
}

/** First single auxiliary ("haben" or "sein"). The row "haben or sein" is skipped; the next rows name each. */
function auxVerbDE(entry: LexiconEntry): string | undefined {
    return entry.forms?.find((row) => row.tags?.includes('auxiliary') && ['haben', 'sein'].includes(row.form))?.form;
}

/** Wiktionary marks German verbs `weak` (regular) or `strong` / `irregular`. A verb with both is irregular. */
function regularityDE(entry: LexiconEntry): string | undefined {
    const tags = senseTags(entry);
    if (tags.includes('strong') || tags.includes('irregular')) return 'irregular';
    if (tags.includes('weak')) return 'regular';
    return undefined;
}

/** The separable prefix is the last word of the main-clause present form: "ruft an" → "an". */
function prefixDE(entry: LexiconEntry): string | undefined {
    const mainClause = selectForm(entry, {
        kind: 'form', caseName: '', tags: ['indicative', 'present', 'third-person', 'singular'], excludeTags: ['subordinate-clause'],
    });
    const parts = mainClause?.split(' ') ?? [];
    const prefix = parts.length === 2 ? parts[1] : undefined;
    return prefix && SEPARABLE_PREFIXES.includes(prefix) && entry.word.startsWith(prefix) ? prefix : undefined;
}

/**
 * kaikki lists three 1s forms for -ern/-eln verbs with equal tags, elided first ("sichre, sichere, sicher";
 * "sammle, sammele, sammel"). Standard German (and today's library): -ern keeps the e ("ich sichere"),
 * -eln drops it ("ich sammle"). So -ern takes the longest row, everything else the first row.
 * Not on other cells: there "longest" picks rarer doublets ("melkte" over "molk", "liket" over "likt").
 */
function present1sDE(entry: LexiconEntry): string | undefined {
    return selectForm(entry, {
        kind: 'form',
        caseName: 'indicativePresent1sDE',
        tags: ['indicative', 'present', 'first-person', 'singular'],
        ...SIMPLE,
        preferLongest: entry.word.endsWith('ern'),
    });
}

/** The senses that are real lemma senses (not "form of" pointers). */
const lemmaSenses = (entry: LexiconEntry) => (entry.senses ?? []).filter((sense) => !sense.form_of);

/**
 * Always reflexive (Slice H5, rework D31): the infinitive is listed with "sich" ("sich sputen", also the
 * idioms "sich auf den Weg machen"), or every sense is tagged `reflexive` and none says `transitive`,
 * `intransitive` or `ditransitive` ("sputen"). A sense tag `reflexive` alone means "can be used
 * reflexively" ("waschen" has it next to `transitive`), so it only makes a verb OPTIONALLY reflexive.
 */
function alwaysReflexiveDE(entry: LexiconEntry): boolean {
    const infinitive = entry.forms?.find((row) => row.tags?.includes('infinitive')
        && !row.tags.includes('infinitive-zu') && !row.tags.includes('multiword-construction'))?.form ?? entry.word;
    if (/^sich /.test(infinitive) || /^sich /.test(entry.word)) return true;
    const senses = lemmaSenses(entry);
    return senses.length > 0 && senses.every((sense) => sense.tags?.includes('reflexive')
        && !['transitive', 'intransitive', 'ditransitive'].some((tag) => sense.tags!.includes(tag)));
}

/**
 * Reflexivity of a verb (D31): "Always reflexive", "Optionally reflexive" (a `reflexive` sense next to
 * other uses) or "Not reflexive". The last one means "Wiktionary names no reflexive use", not proof.
 */
function reflexivityDE(entry: LexiconEntry): string {
    if (alwaysReflexiveDE(entry)) return 'Always reflexive';
    return lemmaSenses(entry).some((sense) => sense.tags?.includes('reflexive')) ? 'Optionally reflexive' : 'Not reflexive';
}

/**
 * Case of the reflexive pronoun (D31): the tag `dative` sits only on reflexive senses ("sich (dat.) etwas
 * vorstellen"). All reflexive senses dative → "Dative", some → "Both", none → "Accusative" (the default of
 * about 1,000 verbs; there is no tag for it). Nothing for a verb that is not reflexive.
 */
function reflexiveCaseDE(entry: LexiconEntry): string | undefined {
    const reflexive = lemmaSenses(entry).filter((sense) => sense.tags?.includes('reflexive'));
    if (reflexive.length === 0 && !alwaysReflexiveDE(entry)) return undefined;
    const dative = reflexive.filter((sense) => sense.tags?.includes('dative')).length;
    if (dative === 0) return 'Accusative';
    return dative === reflexive.length ? 'Dative' : 'Both';
}

/**
 * Object cases of a verb, the stored acronym of the "verb cases" field (D32): only the accusative is
 * known, from the sense tags `transitive`, `ditransitive` and `ambitransitive`. About 64% of verbs
 * have no valency tag at all, and Wiktionary has no tag for dative, genitive or prepositional objects
 * of a verb ("helfen" has none), so those boxes stay for the user.
 */
function caseTypeDE(entry: LexiconEntry): string | undefined {
    const accusative = lemmaSenses(entry).some((sense) => ['transitive', 'ditransitive', 'ambitransitive'].some((tag) => sense.tags?.includes(tag)));
    return accusative ? 'A' : undefined;
}

const PERSONS: [string, string[]][] = [
    ['1s', ['first-person', 'singular']],
    ['2s', ['second-person', 'singular']],
    ['3s', ['third-person', 'singular']],
    ['1pl', ['first-person', 'plural']],
    ['2pl', ['second-person', 'plural']],
    ['3pl', ['third-person', 'plural']],
];

function tense(prefix: string, tags: string[], options: Partial<FormSelector> = {}): FormSelector[] {
    return PERSONS.map(([slot, personTags]) => ({
        kind: 'form',
        caseName: `${prefix}${slot}DE`,
        tags: ['indicative', ...tags, ...personTags],
        ...options,
    }));
}

const CASES: [string, string][] = [
    ['Nominativ', 'nominative'],
    ['Akkusativ', 'accusative'],
    ['Genitiv', 'genitive'],
    ['Dativ', 'dative'],
];

export const NOUN_SELECTORS_DE: CaseSelector[] = [
    { kind: 'property', caseName: 'genderDE', extract: genderDE },
    ...CASES.flatMap(([app, tag]): FormSelector[] => [
        { kind: 'form', caseName: `singular${app}DE`, tags: [tag, 'singular'], fallbackToLemma: tag === 'nominative' },
        { kind: 'form', caseName: `plural${app}DE`, tags: [tag, 'plural'] },
    ]),
];

/**
 * Adjectives and adverbs (Slice H). The app form has three degrees and no declension. The head rows
 * come first in the entry ("besser | comparative", "am besten | superlative"), before the declension
 * tables, so the first matching row is the predicative form. The superlative is stored WITHOUT "am"
 * (decision D25): the form shows "am " itself.
 */
const COMPARATIVE_DE = { tags: ['comparative'] };
const SUPERLATIVE_DE = { tags: ['superlative'], removeWords: ['am'] };

/**
 * A German adverb with a comparative or a superlative is gradable ("oft → öfter"). One without ("hier") gets no value
 * here: the lexicon holds data only. The lookup adds the "Non-gradable" default (`withNonGradableDefault`, registry).
 */
function gradableDE(entry: LexiconEntry): string | undefined {
    const hasDegree = [COMPARATIVE_DE, SUPERLATIVE_DE].some((degree) => selectForm(entry, { kind: 'form', caseName: '', ...degree }));
    return hasDegree ? 'Gradable' : undefined;
}

/**
 * The declined forms, for the form index only (INDEX_ONLY_CASES). Every declined form of a degree ends
 * in -e, -er, -es, -em or -en ("schöne", "schönerem"), so one cell of the strong declension per ending is enough.
 */
const ENDING_CELLS: [ending: string, tags: string[]][] = [
    ['E', ['nominative', 'feminine']],
    ['Er', ['nominative', 'masculine']],
    ['Es', ['nominative', 'neuter']],
    ['Em', ['dative', 'masculine']],
    ['En', ['accusative', 'masculine']],
];
const DEGREES: [degree: string, options: Pick<FormSelector, 'tags' | 'excludeTags'>][] = [
    ['positive', { tags: [], excludeTags: ['comparative', 'superlative'] }],
    ['comparative', { tags: ['comparative'] }],
    ['superlative', { tags: ['superlative'] }],
];
const DECLENSION_SELECTORS: FormSelector[] = DEGREES.flatMap(([degree, { tags, excludeTags }]) =>
    ENDING_CELLS.map(([ending, cell]): FormSelector => ({
        kind: 'form',
        caseName: `${degree}Ending${ending}DE`,
        tags: [...tags, ...cell, 'singular', 'strong', 'without-article'],
        excludeTags,
    })));

export const ADJECTIVE_SELECTORS_DE: CaseSelector[] = [
    { kind: 'property', caseName: 'positiveDE', extract: (entry) => entry.word },
    { kind: 'form', caseName: 'komparativDE', ...COMPARATIVE_DE },
    { kind: 'form', caseName: 'superlativDE', ...SUPERLATIVE_DE },
    ...DECLENSION_SELECTORS,
];

export const ADVERB_SELECTORS_DE: CaseSelector[] = [
    { kind: 'property', caseName: 'gradableDE', extract: gradableDE },
    { kind: 'property', caseName: 'adverbDE', extract: (entry) => entry.word },
    { kind: 'form', caseName: 'comparativeDE', ...COMPARATIVE_DE },
    { kind: 'form', caseName: 'superlativeDE', ...SUPERLATIVE_DE },
];

/** Decision D8: verb forms are stored without the reflexive pronoun ("uns sputen" → "sputen"). */
const REFLEXIVE_PRONOUNS = ['mich', 'dich', 'sich', 'uns', 'euch', 'mir', 'dir'];

const SIMPLE = { excludeTags: ['multiword-construction'], preferTags: ['subordinate-clause'], removeWords: REFLEXIVE_PRONOUNS };
// Subordinate compound rows put the auxiliary last ("angerufen habe"), so dropping the first word would be wrong.
const COMPOUND = { excludeTags: ['subordinate-clause'], dropLeadingWords: 1, removeWords: REFLEXIVE_PRONOUNS };

/** For the form index only (INDEX_ONLY_CASES): subjunctive I and II ("sei", "wäre"), imperative, present participle. */
const INDEX_ONLY_VERB_SELECTORS: FormSelector[] = [
    ...([['subjunctiveI', 'subjunctive-i'], ['subjunctiveII', 'subjunctive-ii']] as const).flatMap(([prefix, tag]) =>
        PERSONS.map(([slot, personTags]): FormSelector => ({ kind: 'form', caseName: `${prefix}${slot}DE`, tags: ['subjunctive', tag, ...personTags], ...SIMPLE }))),
    { kind: 'form', caseName: 'imperative2sDE', tags: ['imperative', 'second-person', 'singular'], ...SIMPLE },
    { kind: 'form', caseName: 'imperative2plDE', tags: ['imperative', 'second-person', 'plural'], ...SIMPLE },
    { kind: 'form', caseName: 'presentParticipleDE', tags: ['participle', 'present'], ...SIMPLE },
];

export const VERB_SELECTORS_DE: CaseSelector[] = [
    { kind: 'form', caseName: 'infinitiveDE', tags: ['infinitive'], excludeTags: ['multiword-construction'], removeWords: REFLEXIVE_PRONOUNS, fallbackToLemma: true },
    { kind: 'property', caseName: 'auxVerbDE', extract: auxVerbDE },
    { kind: 'property', caseName: 'prefixDE', extract: prefixDE },
    { kind: 'property', caseName: 'regularityDE', extract: regularityDE },
    { kind: 'property', caseName: 'reflexivityDE', extract: reflexivityDE },
    { kind: 'property', caseName: 'reflexiveCaseDE', extract: reflexiveCaseDE },
    { kind: 'property', caseName: 'caseTypeDE', extract: caseTypeDE },
    { kind: 'property', caseName: 'indicativePresent1sDE', extract: present1sDE },
    ...tense('indicativePresent', ['present'], SIMPLE).filter((s) => s.caseName !== 'indicativePresent1sDE'),
    ...tense('indicativePerfect', ['perfect', 'multiword-construction'], COMPOUND),
    ...tense('indicativeSimpleFuture', ['future-i', 'multiword-construction'], COMPOUND),
    ...tense('indicativeSimplePast', ['preterite'], SIMPLE),
    ...INDEX_ONLY_VERB_SELECTORS,
];

/** Conjunctions and adpositions (conjunctions-and-prepositions plan, slice 3b); see selectors/functionWords.ts. */
export const CONJUNCTION_SELECTORS_DE: CaseSelector[] = conjunctionSelectors('DE');
export const PREPOSITION_SELECTORS_DE: CaseSelector[] = [
    ...prepositionSelectors('DE'),
    { kind: 'property', caseName: 'governedCaseDE', extract: governedCaseDE },
];
