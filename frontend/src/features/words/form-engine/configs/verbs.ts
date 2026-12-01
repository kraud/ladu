/**
 * Verb form configs, one per language, derived from the `WordCasesData.Verb`
 * registry (`ts/wordCasesDataByPoS.ts`) plus a manifest layered over it —
 * unlike `nouns.ts`'s plain filter, because the registry is both a superset
 * (Spanish's conditional/imperative rows and compound non-finites are never
 * rendered) and, for `regularity`, entirely absent for German/Estonian.
 * `regularity` is therefore always synthesized directly from `VerbCases`,
 * never registry-filtered — exactly `nouns.ts`'s `regularityField` pattern,
 * just reused here for a field the registry sometimes (EN/ES) also happens
 * to carry, so that registry row is excluded via `isTenseRow` filtering
 * (property rows never enter `tenseRows` at all).
 *
 * Pronoun labels ("Yo", "Ich", "Mina"...) and tense/mood group headings
 * ("Modo indicativo", "Präsens", "Kindel"...) are hardcoded native
 * grammatical terms, not i18n keys — the snapshot documents exactly one
 * label per target language, never four (see the Slice 2 plan). Only
 * genuinely UI-descriptive field labels ("Infinitive", "Auxiliary verb"...)
 * go through `wordRelated:wordForm.verb.fields.*`.
 *
 * Field order and lists both key off `forms-verbs.md`'s "Rendered field
 * order" per language.
 */
import {
    AuxVerbDE,
    AuxVerbFR,
    Lang,
    PartOfSpeech,
    Plurality,
    PrefixesVerbDE,
    TenseVerbDE,
    TenseVerbEE,
    TenseVerbEN,
    TenseVerbES,
    TenseVerbFR,
    VerbCaseTypeDE,
    VerbCases,
    VerbGroupFR,
    VerbMoodES,
    VerbRegularity,
} from '@/ts/enums';
import { WordCasesData, type VerbCasesData, type VerbTenseData } from '@/ts/wordCasesDataByPoS';
import { LANG_SUFFIX } from '@/lib/language';
import type {
    FieldAdornment,
    FieldConfig,
    FieldGroup,
    FieldLayout,
    FieldPattern,
    FieldReflexive,
    RadioOption,
    TextFieldConfig,
    TranslationFormConfig,
} from './types';

const REGULARITY_OPTIONS: RadioOption[] = Object.values(VerbRegularity).map((value) => ({ value, label: value }));

/** `VerbCases.simplePresent1sEN` + `'EN'` -> `"simplePresent1s"` — the old app's own per-language field name. */
function stripLangSuffix(caseName: string, suffix: string): string {
    return caseName.slice(0, caseName.length - suffix.length);
}

function labelKey(caseName: string): string {
    return `wordRelated:wordForm.verb.fields.${caseName}`;
}

/** `wordRelated:wordForm.verb.errors.form{EN,ES,DE,EE,FR}.<key>` — the per-language verb error block already in `wordRelated.json`. */
function verbErrorKey(suffix: string, key: string): string {
    return `wordRelated:wordForm.verb.errors.form${suffix}.${key}`;
}

/** Narrows a registry row to its tense-conjugation shape, excluding every property row (`regularity`, `infinitive`, `auxiliaryVerb`...). */
function isTenseRow(row: VerbCasesData): row is VerbCasesData & VerbTenseData {
    return !row.isVerbProperty;
}

function regularityField(lang: Lang, layout?: FieldLayout): FieldConfig {
    const suffix = LANG_SUFFIX[lang];
    const caseName = VerbCases[`regularity${suffix}` as keyof typeof VerbCases];
    return {
        kind: 'radio',
        name: 'regularity',
        caseName,
        labelKey: labelKey(caseName),
        required: false,
        invalidMessageKey: verbErrorKey(suffix, 'regularityRequired'),
        options: REGULARITY_OPTIONS,
        layout,
    };
}

/** Reflexivity (German D31, Spanish D33): a radio; the options are the grammatical terms themselves, like the regularity radio. */
const REFLEXIVITY_NOT = 'Not reflexive';
const REFLEXIVITY_ALWAYS = 'Always reflexive';
const REFLEXIVITY_OPTIONS: RadioOption[] = [
    { value: REFLEXIVITY_NOT, label: REFLEXIVITY_NOT },
    { value: REFLEXIVITY_ALWAYS, label: REFLEXIVITY_ALWAYS },
    { value: 'Optionally reflexive', label: 'Optionally reflexive' },
];
const REFLEXIVE_CASE_OPTIONS: RadioOption[] = [
    { value: 'Accusative', label: 'Accusative (mich, dich, sich …)' },
    { value: 'Dative', label: 'Dative (mir, dir, sich …)' },
    { value: 'Both', label: 'Both / variable' },
];

const REFLEXIVITY_CASE_NAMES = { [Lang.DE]: VerbCases.reflexivityDE, [Lang.ES]: VerbCases.reflexivityES, [Lang.FR]: VerbCases.reflexivityFR };

function reflexivityField(lang: Lang.DE | Lang.ES | Lang.FR): FieldConfig {
    const caseName = REFLEXIVITY_CASE_NAMES[lang];
    // German: one row with the pronoun-case radio. French: one row with the verb group. Spanish: one row with the regularity radio.
    const layout: FieldLayout =
        lang === Lang.DE
            ? { row: 'meta3', column: 'reflexivity', block: 'verbMeta3' }
            : lang === Lang.FR
              ? radioPairLayout('meta3', 'reflexivity')
              : radioPairLayout('radios', 'reflexivity');
    return {
        kind: 'radio',
        name: 'reflexivity',
        caseName,
        labelKey: labelKey(caseName),
        required: false,
        options: REFLEXIVITY_OPTIONS,
        layout,
    };
}

/** Shown once a reflexivity other than "Not reflexive" is chosen or looked up (blank counts as shown, like the German adverb's degrees). */
function reflexiveCaseFieldDE(): FieldConfig {
    return {
        kind: 'radio',
        name: 'reflexiveCase',
        caseName: VerbCases.reflexiveCaseDE,
        labelKey: labelKey(VerbCases.reflexiveCaseDE),
        required: false,
        options: REFLEXIVE_CASE_OPTIONS,
        visibleWhen: { field: 'reflexivity', equals: REFLEXIVITY_NOT, invert: true },
        layout: { row: 'meta3', column: 'reflexiveCase', block: 'verbMeta3' },
    };
}

/**
 * Two radio groups on one row on a desktop, one under the other on a phone (`stackOnMobile`): Spanish
 * regularity + reflexivity, French verb group + reflexivity. Aligned at the top, so the labels line up.
 */
function radioPairLayout(row: string, column: string): FieldLayout {
    return { row, column, block: `verb-${row}`, stackOnMobile: true, alignTop: true };
}

// Reflexive pronouns by person slot. Spanish 2pl is ustedes (D10), so "se". German 3P is "sich" too.
const ES_REFLEXIVE: Record<PronounSlot, string> = { '1S': 'me', '2S': 'te', '3S': 'se', '1P': 'nos', '2P': 'se', '3P': 'se' };
const DE_REFLEXIVE_ACCUSATIVE: Record<PronounSlot, string> = { '1S': 'mich', '2S': 'dich', '3S': 'sich', '1P': 'uns', '2P': 'euch', '3P': 'sich' };
const DE_REFLEXIVE_DATIVE: Record<PronounSlot, string> = { '1S': 'mir', '2S': 'dir', '3S': 'sich', '1P': 'uns', '2P': 'euch', '3P': 'sich' };
// French writes the full pronoun: the elision before a vowel (m', t', s') is not shown (plan language-french.md, slice 5).
const FR_REFLEXIVE: Record<PronounSlot, string> = { '1S': 'me', '2S': 'te', '3S': 'se', '1P': 'nous', '2P': 'vous', '3P': 'se' };

function reflexiveFor(lang: Lang.DE | Lang.ES | Lang.FR, row: VerbTenseData): FieldReflexive {
    const slot = slotOf(row);
    if (lang === Lang.FR) {
        // "je me lave", but "je me suis lavé": in the passé composé the pronoun stands before the auxiliary.
        const position = row.tense === TenseVerbFR.perfect ? 'beforeAuxiliary' : 'before';
        return { accusative: FR_REFLEXIVE[slot], position, on: { field: 'reflexivity', equals: REFLEXIVITY_ALWAYS } };
    }
    if (lang === Lang.ES) return { accusative: ES_REFLEXIVE[slot], position: 'before', on: { field: 'reflexivity', equals: REFLEXIVITY_ALWAYS } };
    // "ich wasche mich" (present, past) but "ich habe mich gewaschen", "ich werde mich waschen".
    const before = row.tense === TenseVerbDE.perfect || row.tense === TenseVerbDE.simpleFuture;
    return {
        accusative: DE_REFLEXIVE_ACCUSATIVE[slot],
        dative: DE_REFLEXIVE_DATIVE[slot],
        position: before ? 'before' : 'after',
        // The pronoun hint shows for an ALWAYS reflexive verb; an optional one has forms with and without it (also Spanish).
        on: { field: 'reflexivity', equals: REFLEXIVITY_ALWAYS },
        caseField: 'reflexiveCase',
    };
}

function requiredTextField(
    caseName: VerbCases,
    name: string,
    requiredMessageKey: string,
    pattern?: FieldPattern,
    layout?: FieldLayout
): TextFieldConfig {
    return {
        kind: 'text',
        name,
        caseName,
        labelKey: labelKey(caseName),
        required: true,
        requiredMessageKey,
        lowercase: true,
        pattern,
        layout,
    };
}

function optionalTextField(caseName: VerbCases, name: string, layout?: FieldLayout): TextFieldConfig {
    return { kind: 'text', name, caseName, labelKey: labelKey(caseName), required: false, lowercase: true, layout };
}

// ---- pronoun labels — native grammatical terms, never i18n (see file header) ----
type PronounSlot = '1S' | '2S' | '3S' | '1P' | '2P' | '3P';

function slotOf(row: VerbTenseData): PronounSlot {
    return `${row.person}${row.plurality === Plurality.S ? 'S' : 'P'}` as PronounSlot;
}

const PRONOUN_LABELS: Record<Lang, Partial<Record<PronounSlot, string>>> = {
    [Lang.EN]: { '1S': 'I', '2S': 'You', '3S': 'He/She/it', '1P': 'We', '3P': 'They' },
    [Lang.ES]: {
        '1S': 'Yo',
        // Tú and Ustedes, not Vos / Vosotros (decision D10 in autocomplete-data-source-strategy.md):
        // the dictionary fills tú forms and the ustedes (3rd-person plural) form.
        '2S': 'Tú',
        '3S': 'Él/Ella/eso',
        '1P': 'Nosotros/as',
        '2P': 'Ustedes',
        '3P': 'Ellos/as',
    },
    [Lang.DE]: { '1S': 'Ich', '2S': 'Du', '3S': 'Er/Sie/es', '1P': 'Wir', '2P': 'Ihr', '3P': 'Sie' },
    [Lang.EE]: { '1S': 'Mina', '2S': 'Sina', '3S': 'Tema', '1P': 'Meie', '2P': 'Teie', '3P': 'Nad' },
    // "Je/J'" because the passé composé shows "ai" after it (j'ai); tu and vous, like the informal voice of the other languages.
    [Lang.FR]: { '1S': "Je/J'", '2S': 'Tu', '3S': 'Il/Elle/On', '1P': 'Nous', '2P': 'Vous', '3P': 'Ils/Elles' },
};

/** Exported for practice cards (`lib/cases.ts`), which show the same pronoun next to a verb form. */
export function pronounLabel(lang: Lang, row: VerbTenseData): string {
    return PRONOUN_LABELS[lang][slotOf(row)] ?? '';
}

/** Pronoun -> row, tense -> column: each tense becomes a side-by-side column, with the tense name printed once as its caption. */
function tenseLayout(row: VerbTenseData, columnHeading: string): FieldLayout {
    return { row: slotOf(row), column: row.tense, columnHeading };
}

// ---- tense/mood group headings — also hardcoded native terms ----
const EN_TOP_GROUP: FieldGroup = { heading: 'Simple', level: 1 };
const EN_TENSE_HEADINGS: Partial<Record<TenseVerbEN, string>> = {
    [TenseVerbEN.presentSimple]: 'Present',
    [TenseVerbEN.pastSimple]: 'Past',
    [TenseVerbEN.futureSimple]: 'Future',
    [TenseVerbEN.conditionalSimple]: 'Conditional',
};

const ES_MOOD_GROUP: FieldGroup = { heading: 'Modo indicativo', level: 1 };
const ES_SIMPLE_TENSE_GROUP: FieldGroup = { heading: 'Tiempo simple', level: 2 };
const ES_TENSE_HEADINGS: Partial<Record<TenseVerbES, string>> = {
    [TenseVerbES.present]: 'Presente',
    [TenseVerbES.imperfectPast]: 'Pretérito imperfecto',
    [TenseVerbES.perfectSimplePast]: 'Pretérito perfecto simple',
    // The old form rendered this in untranslated English ("Future") — fixed here to native Spanish.
    [TenseVerbES.future]: 'Futuro',
};

// The old form's own heading was the untranslated English word "Indicative:" — fixed here to native German.
const DE_TOP_GROUP: FieldGroup = { heading: 'Indikativ', level: 1 };
const DE_TENSE_HEADINGS: Partial<Record<TenseVerbDE, string>> = {
    [TenseVerbDE.present]: 'Präsens',
    [TenseVerbDE.perfect]: 'Perfekt',
    [TenseVerbDE.simpleFuture]: 'Futur I',
    [TenseVerbDE.simplePast]: 'Präteritum',
};

const FR_TOP_GROUP: FieldGroup = { heading: 'Indicatif', level: 1 };
const FR_TENSE_HEADINGS: Record<TenseVerbFR, string> = {
    [TenseVerbFR.present]: 'Présent',
    [TenseVerbFR.imperfect]: 'Imparfait',
    [TenseVerbFR.perfect]: 'Passé composé',
    [TenseVerbFR.simpleFuture]: 'Futur simple',
};

const EE_TOP_GROUP: FieldGroup = { heading: 'Kindel', level: 1 };
// Flagged for user review, same as the rest of this slice's Estonian copy.
const EE_TENSE_HEADINGS: Partial<Record<TenseVerbEE, string>> = {
    [TenseVerbEE.present]: 'Olevik',
    [TenseVerbEE.simplePast]: 'Lihtminevik',
    [TenseVerbEE.pastPerfect]: 'Täisminevik',
};

// ---- German conjugated-auxiliary adornment (Perfect/SimpleFuture inputs) ----
const HABEN_PRESENT: Record<PronounSlot, string> = {
    '1S': 'habe',
    '2S': 'hast',
    '3S': 'hat',
    '1P': 'haben',
    '2P': 'habt',
    '3P': 'haben',
};
const SEIN_PRESENT: Record<PronounSlot, string> = {
    '1S': 'bin',
    '2S': 'bist',
    '3S': 'ist',
    '1P': 'sind',
    '2P': 'seid',
    '3P': 'sind',
};
// German's future tense always uses "werden" as its auxiliary, regardless of the verb's own perfect-tense auxiliary choice.
const WERDEN_PRESENT: Record<PronounSlot, string> = {
    '1S': 'werde',
    '2S': 'wirst',
    '3S': 'wird',
    '1P': 'werden',
    '2P': 'werdet',
    '3P': 'werden',
};

function deAdornment(row: VerbTenseData): FieldAdornment | undefined {
    const slot = slotOf(row);
    if (row.tense === TenseVerbDE.perfect) {
        return { watchField: 'auxiliaryVerb', values: { [AuxVerbDE.H]: HABEN_PRESENT[slot], [AuxVerbDE.S]: SEIN_PRESENT[slot] } };
    }
    if (row.tense === TenseVerbDE.simpleFuture) {
        return { watchField: 'auxiliaryVerb', values: { [AuxVerbDE.H]: WERDEN_PRESENT[slot], [AuxVerbDE.S]: WERDEN_PRESENT[slot] } };
    }
    return undefined;
}

// ---- French conjugated-auxiliary adornment (passé composé inputs) ----
const AVOIR_PRESENT: Record<PronounSlot, string> = { '1S': 'ai', '2S': 'as', '3S': 'a', '1P': 'avons', '2P': 'avez', '3P': 'ont' };
const ETRE_PRESENT: Record<PronounSlot, string> = { '1S': 'suis', '2S': 'es', '3S': 'est', '1P': 'sommes', '2P': 'êtes', '3P': 'sont' };

/** The user types the participle in each box (so être agreement — allés, allée — fits); the auxiliary stands before it. */
function frAdornment(row: VerbTenseData): FieldAdornment | undefined {
    if (row.tense !== TenseVerbFR.perfect) return undefined;
    const slot = slotOf(row);
    return { watchField: 'auxiliaryVerb', values: { [AuxVerbFR.A]: AVOIR_PRESENT[slot], [AuxVerbFR.E]: ETRE_PRESENT[slot] } };
}

// ---- German verb-case multi-select: three literal options, encoded to an acronym (matching the old app's own untranslated option labels) ----
const VERB_CASE_OPTIONS: RadioOption[] = [
    { value: VerbCaseTypeDE.accusativeDE, label: 'Accusative' },
    { value: VerbCaseTypeDE.dativeDE, label: 'Dative' },
    { value: VerbCaseTypeDE.genitiveDE, label: 'Genitive' },
    { value: VerbCaseTypeDE.prepositionalDE, label: 'Prepositional' },
];
const VERB_CASE_ORDER = [VerbCaseTypeDE.accusativeDE, VerbCaseTypeDE.dativeDE, VerbCaseTypeDE.genitiveDE, VerbCaseTypeDE.prepositionalDE];
const VERB_CASE_ACRONYM: Record<string, string> = {
    [VerbCaseTypeDE.accusativeDE]: 'A',
    [VerbCaseTypeDE.dativeDE]: 'D',
    [VerbCaseTypeDE.genitiveDE]: 'G',
    [VerbCaseTypeDE.prepositionalDE]: 'P',
};
const VERB_CASE_FROM_ACRONYM: Record<string, string> = {
    A: VerbCaseTypeDE.accusativeDE,
    D: VerbCaseTypeDE.dativeDE,
    G: VerbCaseTypeDE.genitiveDE,
    P: VerbCaseTypeDE.prepositionalDE,
};

function encodeVerbCases(selected: string[]): string {
    return VERB_CASE_ORDER.filter((value) => selected.includes(value)).map((value) => VERB_CASE_ACRONYM[value]).join('');
}

function decodeVerbCases(word: string): string[] {
    return word
        .split('')
        .map((letter) => VERB_CASE_FROM_ACRONYM[letter])
        .filter((value): value is string => !!value);
}

const AUX_VERB_OPTIONS: RadioOption[] = [
    { value: AuxVerbDE.H, label: AuxVerbDE.H },
    { value: AuxVerbDE.S, label: AuxVerbDE.S },
]; // haben/sein only — werden exists on AuxVerbDE but is not offered here, matching the old form.

const AUX_VERB_FR_OPTIONS: RadioOption[] = Object.values(AuxVerbFR).map((value) => ({ value, label: value }));
const VERB_GROUP_FR_OPTIONS: RadioOption[] = Object.values(VerbGroupFR).map((value) => ({ value, label: value }));

const PREFIX_OPTIONS: RadioOption[] = Object.values(PrefixesVerbDE).map((value) => ({ value, label: value }));

function buildEnConfig(): TranslationFormConfig {
    const suffix = LANG_SUFFIX[Lang.EN];
    const tenseRows = WordCasesData.Verb.filter((row) => row.language === Lang.EN).filter(isTenseRow);

    const fields: FieldConfig[] = [regularityField(Lang.EN)];
    for (const row of tenseRows) {
        const required = row.tense === TenseVerbEN.presentSimple && row.person === 1 && row.plurality === Plurality.S;
        fields.push({
            kind: 'text',
            name: stripLangSuffix(row.caseName, suffix),
            caseName: row.caseName,
            label: pronounLabel(Lang.EN, row),
            required,
            requiredMessageKey: required ? verbErrorKey(suffix, 'simplePresentRequired') : undefined,
            lowercase: true,
            group: [EN_TOP_GROUP],
            layout: tenseLayout(row, EN_TENSE_HEADINGS[row.tense as TenseVerbEN]!),
        });
    }
    return { pos: PartOfSpeech.verb, lang: Lang.EN, fields };
}

function buildEsConfig(): TranslationFormConfig {
    const suffix = LANG_SUFFIX[Lang.ES];
    const rows = WordCasesData.Verb.filter((row) => row.language === Lang.ES);
    // Excludes ES's conditional (mood: conditionalES) and imperative (mood: imperativeES) rows, and both compound non-finite property rows, by construction.
    const tenseRows = rows.filter(isTenseRow).filter((row) => row.mood === VerbMoodES.indicativeES);

    const fields: FieldConfig[] = [
        requiredTextField(
            VerbCases.infinitiveNonFiniteSimpleES,
            'infinitiveNonFiniteSimple',
            verbErrorKey(suffix, 'infinitiveNonFiniteRequired'),
            // "-se" for a reflexive infinitive ("quejarse", Slice H5) and "ír" ("oír", "reír") are valid too.
            { regex: /^(?!.*\d).*(ar|er|ir|ír)(se)?$/, messageKey: verbErrorKey(suffix, 'infinitiveNotMatching') },
            { row: 'nonFinite', column: 'infinitive', stackOnMobile: true }
        ),
        // Optional (relaxed-word-rules plan, RW-2): the dictionary has no gerund for most multi-word verbs.
        optionalTextField(VerbCases.gerundNonFiniteSimpleES, 'gerundNonFiniteSimple', { row: 'nonFinite', column: 'gerund', stackOnMobile: true }),
        optionalTextField(VerbCases.participleNonFiniteSimpleES, 'participleNonFiniteSimple', { row: 'nonFinite', column: 'participle', stackOnMobile: true }),
        regularityField(Lang.ES, radioPairLayout('radios', 'regularity')),
        reflexivityField(Lang.ES),
    ];

    for (const row of tenseRows) {
        fields.push({
            kind: 'text',
            name: stripLangSuffix(row.caseName, suffix),
            caseName: row.caseName,
            label: pronounLabel(Lang.ES, row),
            required: false,
            lowercase: true,
            group: [ES_MOOD_GROUP, ES_SIMPLE_TENSE_GROUP],
            layout: tenseLayout(row, ES_TENSE_HEADINGS[row.tense as TenseVerbES]!),
            reflexive: reflexiveFor(Lang.ES, row),
        });
    }
    return { pos: PartOfSpeech.verb, lang: Lang.ES, fields };
}

function buildDeConfig(): TranslationFormConfig {
    const suffix = LANG_SUFFIX[Lang.DE];
    const tenseRows = WordCasesData.Verb.filter((row) => row.language === Lang.DE).filter(isTenseRow);

    // Two layout rows ahead of the tense grid: infinitive/auxiliaryVerb/prefix, then
    // regularity/verbCases. Reordered from the old app's field list (regularity used to sit
    // right after infinitive) so the two row's fields are each contiguous — `buildLayoutItems`
    // groups consecutive `layout`-bearing fields, and the distinct `block` ids below keep the
    // two rows from merging into one sparse 2x5 grid despite sitting back-to-back with nothing
    // non-`layout` between them (D36 — see `.context/features/word-form-engine.md`).
    const fields: FieldConfig[] = [
        requiredTextField(
            VerbCases.infinitiveDE,
            'infinitive',
            verbErrorKey(suffix, 'infinitiveNonFiniteRequired'),
            { regex: /^(?!.*\d).*(en|ern|eln)$/, messageKey: verbErrorKey(suffix, 'infinitiveNotMatching') },
            { row: 'meta1', column: 'infinitive', block: 'verbMeta1', fullRowOnMobile: true }
        ),
        {
            kind: 'toggle',
            name: 'auxiliaryVerb',
            caseName: VerbCases.auxVerbDE,
            labelKey: labelKey(VerbCases.auxVerbDE),
            required: false,
            options: AUX_VERB_OPTIONS,
            layout: { row: 'meta1', column: 'auxiliaryVerb', block: 'verbMeta1' },
        },
        {
            kind: 'select',
            name: 'prefix',
            caseName: VerbCases.prefixDE,
            labelKey: labelKey(VerbCases.prefixDE),
            required: false,
            options: PREFIX_OPTIONS,
            layout: { row: 'meta1', column: 'prefix', block: 'verbMeta1' },
        },
        { ...regularityField(Lang.DE), layout: { row: 'meta2', column: 'regularity', block: 'verbMeta2' } },
        {
            kind: 'multi-select',
            name: 'verbCases',
            caseName: VerbCases.caseTypeDE,
            labelKey: labelKey(VerbCases.caseTypeDE),
            required: false,
            options: VERB_CASE_OPTIONS,
            encode: encodeVerbCases,
            decode: decodeVerbCases,
            layout: { row: 'meta2', column: 'verbCases', block: 'verbMeta2' },
        },
        reflexivityField(Lang.DE),
        reflexiveCaseFieldDE(),
    ];

    for (const row of tenseRows) {
        fields.push({
            kind: 'text',
            name: stripLangSuffix(row.caseName, suffix),
            caseName: row.caseName,
            label: pronounLabel(Lang.DE, row),
            required: false,
            lowercase: true,
            group: [DE_TOP_GROUP],
            layout: tenseLayout(row, DE_TENSE_HEADINGS[row.tense as TenseVerbDE]!),
            adornment: deAdornment(row),
            reflexive: reflexiveFor(Lang.DE, row),
        });
    }
    return { pos: PartOfSpeech.verb, lang: Lang.DE, fields };
}

function buildEeConfig(): TranslationFormConfig {
    const suffix = LANG_SUFFIX[Lang.EE];
    const tenseRows = WordCasesData.Verb.filter((row) => row.language === Lang.EE).filter(isTenseRow);

    const infinitiveMa: TextFieldConfig = {
        kind: 'text',
        name: 'infinitiveMa',
        caseName: VerbCases.infinitiveMaEE,
        labelKey: labelKey(VerbCases.infinitiveMaEE),
        required: true,
        requiredMessageKey: verbErrorKey(suffix, 'infinitiveMaRequired'),
        lowercase: true,
        pattern: {
            regex: /^(?!.*\d).*(ma)$/,
            messageKey: verbErrorKey(suffix, 'infinitiveMaNotMatching'),
        },
        layout: { row: 'infinitives', column: 'ma' },
    };

    const fields: FieldConfig[] = [
        infinitiveMa,
        requiredTextField(
            VerbCases.infinitiveDaEE,
            'infinitiveDa',
            verbErrorKey(suffix, 'infinitiveDaRequired'),
            undefined,
            { row: 'infinitives', column: 'da' }
        ),
        regularityField(Lang.EE),
    ];

    for (const row of tenseRows) {
        fields.push({
            kind: 'text',
            name: stripLangSuffix(row.caseName, suffix),
            caseName: row.caseName,
            label: pronounLabel(Lang.EE, row),
            required: false,
            lowercase: true,
            group: [EE_TOP_GROUP],
            layout: tenseLayout(row, EE_TENSE_HEADINGS[row.tense as TenseVerbEE]!),
        });
    }
    return { pos: PartOfSpeech.verb, lang: Lang.EE, fields };
}

/** The layout of a French meta row: two equal cells, also on a phone, aligned at the top (the options of one radio group may wrap). */
function frMetaLayout(row: string, column: string): FieldLayout {
    return { row, column, block: `verb-${row}`, fitRow: true, alignTop: true };
}

function buildFrConfig(): TranslationFormConfig {
    const suffix = LANG_SUFFIX[Lang.FR];
    const tenseRows = WordCasesData.Verb.filter((row) => row.language === Lang.FR).filter(isTenseRow);

    // Three rows ahead of the tense grid: infinitive and auxiliary; the two participles; verb group and
    // reflexivity. Each row has its own `block`, so the rows do not merge into one grid.
    const fields: FieldConfig[] = [
        requiredTextField(
            VerbCases.infinitiveFR,
            'infinitive',
            verbErrorKey(suffix, 'infinitiveRequired'),
            // "se laver" and "s'habiller" are valid too. "voir" and "savoir" end in -ir, "prendre" in -re.
            { regex: /^(?!.*\d).*(er|ir|re)$/, messageKey: verbErrorKey(suffix, 'infinitiveNotMatching') },
            frMetaLayout('meta1', 'infinitive')
        ),
        {
            kind: 'toggle',
            name: 'auxiliaryVerb',
            caseName: VerbCases.auxVerbFR,
            labelKey: labelKey(VerbCases.auxVerbFR),
            required: false,
            options: AUX_VERB_FR_OPTIONS,
            layout: frMetaLayout('meta1', 'auxiliaryVerb'),
        },
        {
            kind: 'text',
            name: 'pastParticiple',
            caseName: VerbCases.pastParticipleFR,
            labelKey: labelKey(VerbCases.pastParticipleFR),
            required: false,
            lowercase: true,
            layout: frMetaLayout('meta2', 'pastParticiple'),
        },
        {
            kind: 'text',
            name: 'presentParticiple',
            caseName: VerbCases.presentParticipleFR,
            labelKey: labelKey(VerbCases.presentParticipleFR),
            required: false,
            lowercase: true,
            layout: frMetaLayout('meta2', 'presentParticiple'),
        },
        {
            kind: 'radio',
            name: 'verbGroup',
            caseName: VerbCases.verbGroupFR,
            labelKey: labelKey(VerbCases.verbGroupFR),
            required: false,
            invalidMessageKey: verbErrorKey(suffix, 'verbGroupInvalid'),
            options: VERB_GROUP_FR_OPTIONS,
            layout: radioPairLayout('meta3', 'verbGroup'),
        },
        reflexivityField(Lang.FR),
    ];

    for (const row of tenseRows) {
        fields.push({
            kind: 'text',
            name: stripLangSuffix(row.caseName, suffix),
            caseName: row.caseName,
            label: pronounLabel(Lang.FR, row),
            required: false,
            lowercase: true,
            group: [FR_TOP_GROUP],
            layout: tenseLayout(row, FR_TENSE_HEADINGS[row.tense as TenseVerbFR]),
            adornment: frAdornment(row),
            reflexive: reflexiveFor(Lang.FR, row),
        });
    }
    return { pos: PartOfSpeech.verb, lang: Lang.FR, fields };
}

export const VERB_CONFIGS: Partial<Record<Lang, TranslationFormConfig>> = {
    [Lang.EN]: buildEnConfig(),
    [Lang.ES]: buildEsConfig(),
    [Lang.DE]: buildDeConfig(),
    [Lang.EE]: buildEeConfig(),
    [Lang.FR]: buildFrConfig(),
};
