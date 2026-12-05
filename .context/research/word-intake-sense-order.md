# Which meaning comes first: the sort rule of the dictionary senses

Measured and decided on 2026-12-03, during word intake step 3 (slice 3a-6). Read this before you change `senseSortKey` (`backend/services/dictionary/translate.ts`).

## Summary

For a pasted word, Ladu preselects one meaning, and that meaning is saved unless the learner changes it. The old sort rule put a minor sense of a frequent English word first (German "Bank" gave "bed: area where a large number of shellfish is found"). The rule now multiplies the English frequency rank by the position of the sense in its entry (**rule D**). It changes the first choice of 4% to 10% of frequent words, mostly for the better. It is a heuristic, not a correct order.

## Where the rule is used

| Caller | Uses `senseSortKey` |
|---|---|
| Word intake, `POST /api/dictionary/intake/resolve` (the best guess, the order of the groups) | yes |
| `GET /api/dictionary/translate/:fromLanguage/:partOfSpeech/:query` (`translate()`) | yes. **The app does not call this route** (checked 2026-12-03: no caller in `frontend/src` or `e2e/`) |
| "Start from a word": the type-ahead (`senseSuggestions`) and its preview (`senseWords`) | **no.** It has its own order: word frequency, then Wiktionary's order, at most 4 senses for each word |
| The meaning key inference (`services/dictionary/meaning.ts`) | **no.** Dictionary order |

An early note of this work said that "Start from a word" had the same order. That was wrong.

## The problem

The key was, in this order (the "Sense labels" rule below now comes before all of it):
1. the place of the pasted word in the sense (`word_order`; 0 = listed first);
2. the frequency rank of the **English** word (`lexemes.frequency_rank`; lower is more frequent; no rank = last);
3. the entry order, then the sense order.

German "Bank" is listed first in both rows below. Only key 2 decides, and it looks at the English word, not at how central the sense is for that word.

| English word | Sense | Sense order | English rank |
|---|---|---|---|
| bed | area where a large number of shellfish is found | 4 | 524 |
| bank | institution | 0 | 917 |

## What the data can and cannot say

- `lexeme_translations` has: the English word, entry order, sense order, the sense label, the target word and its `word_order`. It has **no** frequency of a sense.
- `lexemes` has a frequency rank for a **word**, not for a sense, and not for all words.
- The English entry order is Wiktionary's order. It is often historical, so "first sense" is not "main sense" for every word.

So each rule below is a proxy.

## Rules that were compared

`own` = place of the pasted word, `rank` = English rank (none = last), `count` = senses of that English word (same part of speech) that list the pasted word.

| Rule | Sort key |
|---|---|
| Old | own, rank, entry, sense |
| B: most matching senses first | own, −count, rank, entry, sense |
| C: main sense first | own, 0 if (entry 0 and sense 0) else 1, rank, entry, sense |
| **D: weighted rank (chosen)** | own, rank × (1 + sense), entry, sense |

## Measurement

200 frequent words for each language (an even spread over frequency ranks 100 to 3000, only words that have a translation row), the local full lexicon of 2026-12-03, the best part of speech of each word. An English list does not change with any rule: all its senses belong to one English word.

First choice that changes, against the old rule:

| Rule | German | Spanish | French | Estonian |
|---|---|---|---|---|
| B | 30 (15%) | 31 (16%) | 37 (19%) | 5 (3%) |
| C | 39 (20%) | 36 (18%) | 52 (26%) | 23 (12%) |
| D | 17 (9%) | 14 (7%) | 20 (10%) | 8 (4%) |

Built check with the real `resolve` code (all four target languages): D changes the first choice of 17, 14, 21 and 8 words.

### Samples (an even spread over the changed words, not chosen by hand)

Judged by one reader (Claude), about 10 changed words for each language and rule. **This is not an accuracy measurement.** Nobody who speaks each language has checked it.

**D, better:** Bank: bed (shellfish) → bank (institution). Fehler: fault (defect) → mistake. Gesetz: act (statute) → law. Thema: purpose → theme. Kollege: mate → colleague. handeln: deal → act. schlau: slick → sly. Ton: note → tone. palabra: call (right to speak) → word. piedra: rock (crack cocaine) → stone. página: side → page. papel: part (role) → paper. entendre: mean → hear. continuer: pass → continue. bouton: spot (pimple) → button. classique: straight → classic. viga: fault → mistake. tuli: check (chess) → fire. õppima: read → learn. arvuti: box → computer. film: picture → movie.

**D, worse or doubtful:** trop: too → over. kell: time → watch. juht: driver → leader. Stelle: spot (location) → post (assigned station). monter: ride → piece (assemble): better than before, still odd.

**B, why not:** Meter: metre → gauge. otsima: search → scan. küla: village → hamlet. noor: youth → rookie. It rewards English words with many fine senses.

**C, why not:** ministre: minister → indigo bunting (a bird). salle: hall → front of house. It trusts "entry 0, sense 0" too much, and it changes the most words.

**Not changed by any rule:** German "Schloss" gives "lock" before "castle". The data has no hint for it.

## Effect on the "Check" mark

The mark (PL-15 of `../features/word-intake.md`) is: 2 or more groups list the pasted word first, and the raw English rank of the second one is less than 2 times the first one's. It was not changed. With D the order of the groups changes, so the share moves a little:

| List language | German | Spanish | Estonian | French | English |
|---|---|---|---|---|---|
| Old order | 29.5% | 24.5% | 21% | 34.5% | 69.5% |
| Rule D | 29.5% | 27% | 22% | 35.5% | 69.5% |

With D the second group can be **more** frequent (raw rank) than the first one. Such a row is then marked "Check", which is right: it is a real choice.

## Decision

**User decision 2026-12-03: rule D**, for every caller of `senseSortKey`.

## Sense labels (added 2026-12-05)

**Fault.** German "Gurke" gave "lemon: defective item" (slang) before "cucumber": rule D gave 3885 × 3 = 11655 against 12880 × 1.

**Data.** Wiktionary tags the English sense (`slang`), not the translation table, and a table is not linked to its sense. The ingest links a table label to the gloss with the most shared words. 87% of all labels get a link. A random 30 links to a slang or vulgar sense were all correct. Only the first gloss line is used, so a sub-sense is linked by its parent text, and one shared word can be enough ("dog: animal" gets `rare` from the meat sense). The last gloss line and a stricter match changed only a few results, some better and some worse, so the simple link stays.

**Measurement.** 200 words for each language (the sample above), rule D. First choice that has one of the tags:

| Tags that count | German | Spanish | French | Estonian |
|---|---|---|---|---|
| slang, vulgar, derogatory, offensive, slur | 2 (1.0%) | 3 (1.5%) | 3 (1.5%) | 1 (0.5%) |
| the above, informal, colloquial, figuratively, archaic, obsolete, rare and the like | 21 (10.5%) | 7 (3.5%) | 18 (9.0%) | 4 (2.0%) |

All frequent words with a translation (about 5900), the narrow set, "marked last": 72 first choices change (German 26, Spanish 18, French 28, Estonian 0). In a sample of 40 most changes were better or no worse. The weak cases are pasted words that are vulgar themselves (French "pute" gives "bike", Spanish "mierda" gives "puke").

The "Check" mark (PL-15) changes for at most 3 of 200 words per language.

**User decision 2026-12-05:** the narrow set, after every other sense (PL-33 of `../features/word-intake.md`).

**Built check** (2026-12-05, the real `resolve` code and the rebuilt full file, 413 356 rows): the chosen meaning changes for 2, 3, 3 and 0 words of the samples (German, Spanish, French, Estonian), and for 26, 19, 28 and 0 of all frequent words. "Check" changes by at most 2 words of a language. "Gurke" gives cucumber, "basura" trash, "herbe" grass. The reload left the meaning check at 0 missing keys.

To measure again, save this as `labels.ts` in a scratch folder and run it as the script under "How to measure again". It runs `resolve` with the rule off and on.

```ts
const B = process.cwd() + '/backend';
require(B + '/../node_modules/dotenv').config({ path: B + '/../.env', quiet: true });
const { pool } = require(B + '/src/db');
const { MARKED_SENSE_TAGS } = require(B + '/lib/lexicon/translations');
const { resolveItems } = require(B + '/services/intake/resolve');
const ALL = ['English', 'German', 'Spanish', 'French', 'Estonian'];
const tags = [...MARKED_SENSE_TAGS];
(async () => {
    for (const language of ['German', 'Spanish', 'French', 'Estonian']) {
        const ranked = (await pool.query(`SELECT lemma FROM lexemes l WHERE language=$1 AND frequency_rank BETWEEN 100 AND 3000
            AND EXISTS (SELECT 1 FROM lexeme_translations t WHERE t.language=l.language AND t.search_key=l.search_key)
            GROUP BY lemma ORDER BY min(frequency_rank), lemma`, [language])).rows.map((r: any) => r.lemma);
        const sample = new Set(Array.from({ length: 200 }, (_, i) => ranked[Math.floor((i * ranked.length) / 200)]));
        const run = async (on: boolean) => {
            MARKED_SENSE_TAGS.splice(0, MARKED_SENSE_TAGS.length, ...(on ? tags : []));
            const out: any[] = [];
            for (let i = 0; i < ranked.length; i += 50)
                out.push(...await resolveItems(language, ALL.filter((l) => l !== language), ranked.slice(i, i + 50).map((text: string) => ({ text }))));
            return out;
        };
        const before = await run(false);
        const after = await run(true);
        const changed = ranked.filter((_: string, i: number) => before[i].chosen !== after[i].chosen);
        const check = (list: any[]) => list.filter((item) => item.confidence === 'check').length;
        console.log(language, `${ranked.length} words, chosen changes ${changed.length} (sample ${changed.filter((w: string) => sample.has(w)).length}), check ${check(before)} -> ${check(after)}`);
    }
    await pool.end();
})();
```

## If this needs a change later

Signs that it does: learners often change the first meaning; a wrong default is saved and noticed late.

Ideas that were **not** tried:
- A smoother weight: `rank × (1 + sense)^p`, or `rank + k × sense`. Measure p and k.
- Add the entry order to the weight (a sense of the second entry of a word is also minor).
- Use how many target languages list a word first for the sense (agreement across languages).
- A sense frequency from an outside corpus (a licence check is needed first).
- The LLM of intake step 5 chooses among the candidates, with the context sentence. This is the planned answer for the hard cases.
- Keep the choices that learners make, and use them as data (a privacy question first).

## How to measure again

Save the script below in a scratch folder as `order.ts` and run it from the repository root with the dev database up:
`node --require "$PWD/node_modules/tsx/dist/cjs/index.cjs" /path/to/order.ts`
Set `B` to the `backend/` folder. "current" in the script is the **old** rule; add the new candidate to `ORDERS`.

```ts
const B = process.cwd() + '/backend';
require(B + '/../node_modules/dotenv').config({ path: B + '/../.env', quiet: true });
const { pool } = require(B + '/src/db');
const { searchKey } = require(B + '/lib/lexicon/searchKey');
const MAX = Number.MAX_SAFE_INTEGER;
const cmp = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
// Sort keys. s.count: senses of that English word that list the pasted word.
const ORDERS: Record<string, (s: any) => number[]> = {
    current: (s) => [s.own, s.rank, s.entry, s.sense],
    'B (most senses first)': (s) => [s.own, -s.count, s.rank, s.entry, s.sense],
    'C (main sense first)': (s) => [s.own, s.sense === 0 && s.entry === 0 ? 0 : 1, s.rank, s.entry, s.sense],
    'D (rank x sense position)': (s) => [s.own, s.rank === MAX ? MAX : s.rank * (1 + s.sense), s.entry, s.sense],
};
(async () => {
    for (const language of ['German', 'Spanish', 'French', 'Estonian']) {
        const ranked = (await pool.query(`SELECT lemma FROM lexemes l WHERE language=$1 AND frequency_rank BETWEEN 100 AND 3000
            AND EXISTS (SELECT 1 FROM lexeme_translations t WHERE t.language=l.language AND t.search_key=l.search_key)
            GROUP BY lemma ORDER BY min(frequency_rank), lemma`, [language])).rows;
        const words = Array.from({ length: 200 }, (_, i) => ranked[Math.floor((i * ranked.length) / 200)].lemma);
        const rows = (await pool.query(`SELECT t.search_key k, t.part_of_speech p, t.english_lemma e, t.english_search_key ek, t.entry_order entry, t.sense_order sense, t.sense label, min(t.word_order) own,
              (SELECT min(frequency_rank) FROM lexemes l WHERE l.language='English' AND l.part_of_speech=t.part_of_speech AND l.search_key=t.english_search_key) rank,
              (SELECT min(frequency_rank) FROM lexemes l WHERE l.language=$1 AND l.part_of_speech=t.part_of_speech AND l.search_key=t.search_key) ownrank
            FROM lexeme_translations t WHERE t.language=$1 AND t.search_key = ANY($2) AND t.part_of_speech = ANY('{Noun,Verb,Adjective,Adverb,Conjunction,Preposition}')
            GROUP BY 1,2,3,4,5,6,7, t.search_key`, [language, words.map(searchKey)])).rows;
        const changed: Record<string, any[]> = {};
        let total = 0;
        for (const word of words) {
            const all = rows.filter((r: any) => r.k === searchKey(word));
            if (!all.length) continue;
            // The best part of speech, as resolve chooses it.
            const parts = [...new Set(all.map((r: any) => r.p))] as string[];
            const partKey = (p: string) => { const list = all.filter((r: any) => r.p === p); return [list[0].ownrank ?? MAX, -list.length]; };
            const part = parts.sort((a, b) => cmp(partKey(a), partKey(b)))[0];
            const list = all.filter((r: any) => r.p === part).map((r: any) => ({ ...r, rank: r.rank ?? MAX }));
            for (const s of list) s.count = list.filter((o: any) => o.e === s.e).length;
            total++;
            const first = (name: string) => [...list].sort((a, b) => cmp(ORDERS[name](a), ORDERS[name](b)) || a.e.localeCompare(b.e))[0];
            const old = first('current');
            for (const name of Object.keys(ORDERS).slice(1)) {
                const next = first(name);
                if (next !== old && !(next.e === old.e && next.label === old.label)) (changed[name] ??= []).push({ word, old, next });
            }
        }
        console.log(`\n=== ${language} (${total} words)`);
        const show = (s: any) => `${s.e} (${s.label.slice(0, 38)})`;
        for (const [name, list] of Object.entries(changed)) {
            const otherWord = list.filter((c) => c.old.e !== c.next.e);
            console.log(`${name}: first choice changes ${list.length} (${Math.round((100 * list.length) / total)}%), other English word ${otherWord.length}`);
            // An even spread, so the sample is not chosen by hand.
            const n = Math.min(10, otherWord.length);
            for (let i = 0; i < n; i++) { const c = otherWord[Math.floor((i * otherWord.length) / n)]; console.log(`   ${c.word}: ${show(c.old)}  ->  ${show(c.next)}`); }
        }
        if (language === 'German') for (const word of ['Bank', 'Haus', 'Baum', 'Schloss']) {
            const r2 = (await pool.query(`SELECT t.english_lemma e, t.sense label, t.entry_order entry, t.sense_order sense, t.word_order own, (SELECT min(frequency_rank) FROM lexemes l WHERE l.language='English' AND l.part_of_speech='Noun' AND l.search_key=t.english_search_key) rank FROM lexeme_translations t WHERE language='German' AND part_of_speech='Noun' AND search_key=$1`, [searchKey(word)])).rows.map((r: any) => ({ ...r, rank: r.rank ?? MAX }));
            for (const s of r2) s.count = r2.filter((o: any) => o.e === s.e).length;
            console.log(`  ${word}: ` + Object.entries(ORDERS).map(([n, key]) => `${n.split(' ')[0]}=${show([...r2].sort((a, b) => cmp(key(a), key(b)))[0])}`).join(' | '));
        }
    }
    await pool.end();
})();
```
