/**
 * Precomputes the forms of the onboarding pool (.context/features/onboarding.md, Slice 3a, decision D20).
 * For every `keep` concept of scripts/onboarding/pool.tsv it runs the "Start from a word" draft
 * lookup (services/dictionary/draft.ts) once per language: the local lexicon in DATABASE_URL, then
 * the usual fallbacks (Ekilex for Estonian, needs EKILEX_API_KEY). A translation is kept only when
 * the lookup found it and it has the mandatory fields of a saved word (lib/wordRules.ts). Forms that the
 * lookup does not give come from scripts/onboarding/pool-overrides.json, which is written by hand.
 *
 * Output: scripts/onboarding/pool-forms.json (committed, one concept per line). Onboarding reads
 * it at runtime and makes no lookups. Run it again after every edit of pool.tsv; the Jest test
 * onboardingPool.test.js fails while the two files disagree.
 *
 * With `--language <name>` (for example `French`) only that language is looked up and merged into the
 * existing file; the other languages and the other fields stay as they are. A new language needs no
 * Ekilex key this way. Run the plain command for a full rebuild.
 *
 *   cd backend && npx tsx scripts/lexicon/onboarding-forms.ts [--language French]
 */

const fs: typeof import('fs') = require('fs');
const path: typeof import('path') = require('path');
const { readPool, readForms, sameFormCases, adverbPoolCases, SAME_FORM_NOUNS_EN, FORMS_FILE, readOverrides, withOverrides }: typeof import('../../lib/onboardingPool') = require('../../lib/onboardingPool');
const { translationProblem }: typeof import('../../lib/wordRules') = require('../../lib/wordRules');
const { draft }: typeof import('../../services/dictionary/draft') = require('../../services/dictionary/draft');
const { pool: dbPool }: typeof import('../../src/db') = require('../../src/db');
type ConceptForms = import('../../lib/onboardingPool').ConceptForms;

/** Concepts looked up at the same time (each one runs its languages in parallel). Polite to Ekilex. */
const PARALLEL = 4;
const GENDER_CASE: Record<string, string> = { Spanish: 'genderES', German: 'genderDE', French: 'genderFR' };

async function main(): Promise<void> {
    const concepts = readPool().filter((concept) => concept.status === 'keep');
    const languageAt = process.argv.indexOf('--language');
    const onlyLanguage = languageAt >= 0 ? process.argv[languageAt + 1] : null;
    if (languageAt >= 0 && !onlyLanguage) throw new Error('--language needs a language name');
    // One language: start from the committed forms and replace only that language's entries.
    const previous = onlyLanguage ? readForms().concepts : {};
    const overrides = readOverrides();
    const forms: Record<string, ConceptForms> = {};
    const missing: string[] = [];
    const unusable: string[] = [];

    let next = 0;
    const worker = async (): Promise<void> => {
        while (next < concepts.length) {
            const concept = concepts[next++];
            const picks = Object.entries(concept.words)
                .filter(([language]) => !onlyLanguage || language === onlyLanguage)
                .map(([language, { word, gender }]) => ({ language, word, ...(gender ? { gender } : {}) }));
            const results = picks.length ? await draft(concept.partOfSpeech, picks) : [];
            const entry: ConceptForms = onlyLanguage ? { ...(previous[concept.id] ?? {}) } : {};
            if (onlyLanguage) delete entry[onlyLanguage];
            for (const result of results) {
                const looked = Object.fromEntries(result.cases.map((c) => [c.caseName, c.word]));
                const cases = withOverrides(overrides, concept.id, result.language, result.word, looked);
                // A lexicon row may lack the gender ("Teller", "sartén"); the pool has the hub's gender,
                // as the "Start from a word" form fills it from the draft.
                const genderCase = GENDER_CASE[result.language];
                if (concept.partOfSpeech === 'Noun' && genderCase && !cases[genderCase] && result.gender) cases[genderCase] = result.gender;
                // These English nouns have no lexicon entry: their forms are built from the word.
                if (concept.partOfSpeech === 'Noun' && result.language === 'English' && result.status === 'not-found'
                    && SAME_FORM_NOUNS_EN.includes(result.word.toLowerCase())) {
                    entry[result.language] = { word: result.word, cases: sameFormCases(result.word) };
                    continue;
                }
                const saved = concept.partOfSpeech === 'Adverb' ? adverbPoolCases(result.language, cases) : cases;
                const problem = translationProblem(concept.partOfSpeech, {
                    language: result.language,
                    cases: Object.entries(saved).map(([caseName, word]) => ({ caseName, word })),
                });
                const usable = (result.status === 'found' || result.status === 'partial') && !problem;
                if (usable) entry[result.language] = { word: result.word, cases: saved };
                else missing.push(`${concept.id} ${result.language} "${result.word}" (${result.status})`);
            }
            forms[concept.id] = entry;
            if (Object.keys(entry).length < 2) unusable.push(concept.id);
            const done = Object.keys(forms).length;
            if (done % 50 === 0) console.log(`${done}/${concepts.length}`);
        }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));

    // Pool order, one concept per line: readable diffs.
    const lines = concepts.map((concept) => `    ${JSON.stringify(concept.id)}: ${JSON.stringify(forms[concept.id])}`);
    fs.writeFileSync(FORMS_FILE, [
        '{',
        '  "format": "ladu-onboarding-forms/1",',
        `  "generatedAt": ${JSON.stringify(new Date().toISOString())},`,
        '  "concepts": {',
        lines.join(',\n'),
        '  }',
        '}',
        '',
    ].join('\n'));

    console.log(`wrote ${path.relative(process.cwd(), FORMS_FILE)}: ${concepts.length} concepts`);
    console.log(`translations left out (lookup missed or key cases missing): ${missing.length}`);
    missing.forEach((line) => console.log(`  ${line}`));
    console.log(`concepts with fewer than 2 languages (onboarding skips them; consider "drop"): ${unusable.length}`);
    if (unusable.length) console.log(`  ${unusable.join(' ')}`);
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => dbPool.end());
