/**
 * Local stub of the Ekilex API — the Estonian dictionary the backend's Estonian adapter calls
 * (backend/services/dictionary/eki.ts; autocomplete-data-source-strategy.md decision D18).
 *
 * The e2e backend points `EKILEX_API_URL` here (playwright.config.ts), so no spec depends on a
 * third-party service. It answers the three endpoints the adapter uses, in Ekilex's shape, for a
 * few fixed words; any other word has no entry, which the backend reports as `not-found`:
 *   GET /api/word/ids/{word}/eki/est   → [wordId]
 *   GET /api/paradigm/details/{wordId} → [{ wordClass, paradigmForms: [{ morphCode, value }] }]
 *   GET /api/word/details/{wordId}     → { lexemes: [{ pos, governments }], wordRelationDetails: { level1WordRelationGroups } }
 *                                         (part of speech + comparison relations komp/superl, decision D20)
 *   GET /api/meaning/search/{word}     → { results: [{ meaningWords: [{ wordValue, lang }] }] }
 * The `ekilex-api-key` header is not checked.
 *
 * Test-only endpoint a real service has no equivalent for:
 *   `GET /__requests` — every request received, with the raw (still URL-encoded) path, so a spec
 *                        can check how the backend encoded the word. Newest last.
 *
 * Run standalone: `npm run stub:eki` from `e2e/`. `EKI_STUB_PORT` selects the port.
 */
import { createServer } from 'node:http';

const PORT = Number(process.env.EKI_STUB_PORT ?? 4401);

type Form = { morphCode: string; value: string };
type Paradigm = { wordClass: string; paradigmForms: Form[] };

const forms = (pairs: Record<string, string>): Form[] => Object.entries(pairs).map(([morphCode, value]) => ({ morphCode, value }));

/** word → [word id, paradigm]. */
const WORDS: Record<string, [number, Paradigm]> = {
    õun: [101, { wordClass: 'noomen', paradigmForms: forms({ SgN: 'õun', PlN: 'õunad', SgG: 'õuna', PlG: 'õunte', SgP: 'õuna', PlP: 'õunu', SgAdt: 'õuna' }) }],
    maja: [102, { wordClass: 'noomen', paradigmForms: forms({ SgN: 'maja', PlN: 'majad', SgG: 'maja', PlG: 'majade', SgP: 'maja', PlP: 'maju', SgAdt: 'majja' }) }],
    väike: [103, { wordClass: 'noomen', paradigmForms: forms({ SgN: 'väike', PlN: 'väikesed', SgG: 'väikese', PlG: 'väikeste', SgP: 'väikest', PlP: 'väikesi' }) }],
    // MADE-UP comparison data (see DETAILS): the real Ekilex lists "toredaim" too. Here "tore" has only
    // "kõige toredam", so the e2e spec can exercise the rare "no one-word superlative" branch.
    tore: [104, { wordClass: 'noomen', paradigmForms: forms({ SgN: 'tore', PlN: 'toredad', SgG: 'toreda' }) }],
    // Adverbs (Slice H4): word class "muutumatu", one form `ID` = the word. Real Ekilex data. "ja" is a
    // conjunction (also "muutumatu"): the part-of-speech check must say not-found for it.
    kiiresti: [105, { wordClass: 'muutumatu', paradigmForms: forms({ ID: 'kiiresti' }) }],
    väga: [106, { wordClass: 'muutumatu', paradigmForms: forms({ ID: 'väga' }) }],
    ja: [107, { wordClass: 'muutumatu', paradigmForms: forms({ ID: 'ja' }) }],
    // Slice G (draft with an Ekilex Estonian word): "lakk" is the Estonian word of the English noun "lake"
    // in the meaning below. Forms written by hand for the test, not copied from Ekilex.
    lakk: [108, { wordClass: 'noomen', paradigmForms: forms({ SgN: 'lakk', PlN: 'lakid', SgG: 'laki', PlG: 'lakkide', SgP: 'lakki', PlP: 'lakke', SgAdt: 'lakki' }) }],
    // Conjunctions and adpositions (conjunctions-and-prepositions plan, slice 3a): word class "muutumatu", one form `ID`.
    // The part-of-speech codes and the governments (question words) are Ekilex's real ones: see DETAILS.
    kuigi: [109, { wordClass: 'muutumatu', paradigmForms: forms({ ID: 'kuigi' }) }],
    sest: [110, { wordClass: 'muutumatu', paradigmForms: forms({ ID: 'sest' }) }],
    pärast: [111, { wordClass: 'muutumatu', paradigmForms: forms({ ID: 'pärast' }) }],
    // An adjective with no comparison relations (relaxed word rules). Forms written by hand for the test.
    välismaine: [112, { wordClass: 'noomen', paradigmForms: forms({ SgN: 'välismaine', PlN: 'välismaised', SgG: 'välismaise', PlG: 'välismaiste', SgP: 'välismaist', PlP: 'välismaiseid' }) }],
    jooksma: [201, { wordClass: 'verb', paradigmForms: forms({ Sup: 'jooksma', Inf: 'joosta', IndPrSg1: 'jooksen', IndIpfSg1: 'jooksin', PtsPtPs: 'jooksnud' }) }],
};
type Details = { lexemes: { pos: { code: string }[]; governments?: { value: string }[] }[]; wordRelationDetails?: { level1WordRelationGroups: { groupTypeCode: string; members: { wordValue: string }[] }[] } };
const relations = (groups: Record<string, string[]>) => ({
    level1WordRelationGroups: Object.entries(groups).map(([groupTypeCode, words]) => ({ groupTypeCode, members: words.map((wordValue) => ({ wordValue })) })),
});
/** word id → word details. Nouns: part of speech only. */
const DETAILS: Record<number, Details> = {
    101: { lexemes: [{ pos: [{ code: 's' }] }] },
    102: { lexemes: [{ pos: [{ code: 's' }] }] },
    103: { lexemes: [{ pos: [{ code: 'adj' }] }], wordRelationDetails: relations({ komp: ['väiksem'], superl: ['kõige väiksem', 'väikseim'] }) },
    104: { lexemes: [{ pos: [{ code: 'adj' }] }], wordRelationDetails: relations({ komp: ['toredam'], superl: ['kõige toredam'] }) },
    105: { lexemes: [{ pos: [{ code: 'adv' }] }], wordRelationDetails: relations({ komp: ['kiiremini'], superl: ['kõige kiiremini', 'kiireimini'] }) },
    106: { lexemes: [{ pos: [{ code: 'adv' }] }] },
    107: { lexemes: [{ pos: [{ code: 'konj' }] }] },
    108: { lexemes: [{ pos: [{ code: 's' }] }] },
    109: { lexemes: [{ pos: [{ code: 'adv' }] }, { pos: [{ code: 'konj' }] }] },
    110: { lexemes: [{ pos: [{ code: 'konj' }] }] },
    112: { lexemes: [{ pos: [{ code: 'adj' }] }] },
    // "pärast": a postposition with the genitive ("mille") and a preposition with the partitive ("keda/mida").
    111: { lexemes: [{ pos: [{ code: 'postp' }], governments: [{ value: 'mille' }] }, { pos: [{ code: 'prep' }], governments: [{ value: 'keda/mida' }] }, { pos: [{ code: 'adv' }] }] },
};
/**
 * English word → meanings, each with its Estonian words (for "search in English"). Since step F3 the
 * backend asks only when its translation table has no Estonian verb: "zorp" is made up, so no table
 * has it, and its verb "tantsima" is in the Estonian lexicon.
 */
const MEANINGS: Record<string, string[][]> = { run: [['jooks', 'jooksma']], zorp: [['tantsima']], lake: [['lakk']] };

const requests: { rawPath: string }[] = [];

const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
    const send = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
    };

    if (url.pathname === '/__requests') return send(200, requests);
    if (url.pathname === '/health') return send(200, { ok: true });
    if (req.method !== 'GET') return send(404, { message: 'not found' });
    requests.push({ rawPath: url.pathname });

    let match: RegExpExecArray | null;
    if ((match = /^\/api\/word\/ids\/([^/]+)\/eki\/est$/.exec(url.pathname))) {
        const entry = WORDS[decodeURIComponent(match[1])];
        return send(200, entry ? [entry[0]] : []);
    }
    if ((match = /^\/api\/paradigm\/details\/(\d+)$/.exec(url.pathname))) {
        const entry = Object.values(WORDS).find(([id]) => id === Number(match![1]));
        return send(200, entry ? [entry[1]] : []);
    }
    if ((match = /^\/api\/word\/details\/(\d+)$/.exec(url.pathname))) {
        return send(200, DETAILS[Number(match[1])] ?? {});
    }
    if ((match = /^\/api\/meaning\/search\/([^/]+)$/.exec(url.pathname))) {
        const meanings = MEANINGS[decodeURIComponent(match[1])] ?? [];
        // Like the real service, a meaning also lists the searched English word (the draft route checks it).
        const searched = decodeURIComponent(match[1]);
        return send(200, {
            results: meanings.map((est) => ({
                meaningWords: [...est.map((wordValue) => ({ wordValue, lang: 'est' })), { wordValue: searched, lang: 'eng' }],
            })),
        });
    }
    return send(404, { message: 'not found' });
});

server.listen(PORT, () => console.log(`Ekilex stub listening on http://localhost:${PORT}`));
