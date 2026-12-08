// POST /api/words/batch (word intake step 3, controllers/intakeController.ts): many words with one tag.
// mockModule comes before require('../app'): see auth.test.js.
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const path = require('path');
const request = require('./request');
const { eq } = require('drizzle-orm');
const app = require('../app');
const testDb = require('./db');
const { complete } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { users, words, tags, tagWords, translations, translationCases } = require('../src/db/schema');
const { seedDemoTemplate } = require('../lib/demoTemplate');
const { resetDemoStartLimiter } = require('../lib/demo');
const { generateToken } = require('../controllers/userController');
const { loadLexiconFile } = require('../scripts/lexicon/load');

const TRANSLATIONS = path.join(__dirname, '../scripts/lexicon/fixtures/translations-en-fixture.jsonl');

vi.setConfig({ testTimeout: 20000 });

beforeAll(() => testDb.connectDB());
beforeEach(() => testDb.clearDB());
afterAll(async () => {
    await testDb.closeDB();
    await pool.end();
});

let seq = 0;
const newUser = async () => {
    seq += 1;
    const [user] = await db
        .insert(users)
        .values({ name: `Batch ${seq}`, email: `batch${seq}@example.com`, username: `batch${seq}`, languages: ['English', 'German'], verified: true })
        .returning();
    return { ...user, token: generateToken(user) };
};

let user;
beforeEach(async () => {
    user = await newUser();
});

const as = (who) => (method, url) => request(app)[method](url).set('Authorization', `Bearer ${who.token}`);
const send = (body, who = user) => as(who)('post', '/api/words/batch').send(body);

/** A complete English and German noun, as a row of the batch. */
const noun = (english, german, extra = {}) => ({
    partOfSpeech: 'Noun',
    translations: complete('Noun', [
        { language: 'English', cases: [{ caseName: 'singularEN', word: english }] },
        { language: 'German', cases: [{ caseName: 'singularNominativDE', word: german }] },
    ]),
    decision: 'add',
    ...extra,
});

const wordsOf = (userId) => db.select().from(words).where(eq(words.userId, userId));
const tagsOf = (userId) => db.select().from(tags).where(eq(tags.authorId, userId));
const wordIdsOfTag = async (tagId) => (await db.select().from(tagWords).where(eq(tagWords.tagId, tagId))).map((row) => row.wordId).sort();
const createTag = async (label, who = user) => (await as(who)('post', '/api/tags').send({ label, visibility: 'Private' })).body.id;
const casesOfWord = async (wordId) => {
    const rows = await db
        .select({ caseName: translationCases.caseName, word: translationCases.word })
        .from(translationCases)
        .innerJoin(translations, eq(translationCases.translationId, translations.id))
        .where(eq(translations.wordId, wordId));
    return Object.fromEntries(rows.map(({ caseName, word }) => [caseName, word]));
};

describe('the words and the tag', () => {
    it('saves the add rows with a new tag, and answers their places in the request', async () => {
        const res = await send({
            tag: { label: ' Home ', visibility: 'Private' },
            items: [noun('house', 'haus'), noun('dog', 'Hund', { decision: 'skip' }), noun('book', 'Buch')],
        });

        expect(res.statusCode).toBe(200);
        expect(res.body).toMatchObject({ skipped: 1, linkedCount: 0, tag: { label: 'Home' } });
        expect(res.body.saved.map((row) => row.index)).toEqual([0, 2]);
        const saved = res.body.saved.map((row) => row.wordId).sort();
        expect((await wordsOf(user.id)).map((word) => word.id).sort()).toEqual(saved);
        expect(await wordIdsOfTag(res.body.tag.id)).toEqual(saved);
        // The rules of a single save apply: a German noun gets a capital letter.
        expect(await casesOfWord(res.body.saved[0].wordId)).toMatchObject({ singularNominativDE: 'Haus' });
    });

    it('adds the words to an own tag', async () => {
        const tagId = await createTag('Mine');

        const res = await send({ tag: { id: tagId }, items: [noun('house', 'Haus')] });

        expect(res.body.tag).toEqual({ id: tagId, label: 'Mine' });
        expect(await wordIdsOfTag(tagId)).toEqual([res.body.saved[0].wordId]);
    });

    it('stores the clue of a row, and refuses a clue that is not text', async () => {
        const saved = await send({ items: [noun('house', 'Haus', { clue: 'where I live' })] });

        expect((await wordsOf(user.id))[0].clue).toBe('where I live');
        expect(saved.status).toBe(200);

        const refused = await send({ items: [noun('lake', 'See', { clue: 7 })] });
        expect(refused.status).toBe(400);
        expect(refused.body.message).toBe('Invalid batch request');
        expect(await wordsOf(user.id)).toHaveLength(1);
    });

    it('saves with no tag', async () => {
        const res = await send({ items: [noun('house', 'Haus')] });

        expect(res.body.tag).toBeNull();
        expect(await wordsOf(user.id)).toHaveLength(1);
        expect(await tagsOf(user.id)).toHaveLength(0);
    });

    it("refuses another user's tag with 403 and writes nothing", async () => {
        const other = await newUser();
        const tagId = await createTag('Theirs', other);

        const res = await send({ tag: { id: tagId }, items: [noun('house', 'Haus')] });

        expect(res.statusCode).toBe(403);
        expect(res.body.message).toBe('User not authorized to apply one or more of these tags');
        expect(await wordsOf(user.id)).toHaveLength(0);
    });

    it('refuses a new tag with a label that the user has, with 409', async () => {
        await createTag('Home');

        const res = await send({ tag: { label: 'home', visibility: 'Private' }, items: [noun('house', 'Haus')] });

        expect(res.statusCode).toBe(409);
        expect(res.body.message).toBe('You already have a tag with this label.');
        expect(await wordsOf(user.id)).toHaveLength(0);
    });

    it.each([
        ['no label', { label: '  ', visibility: 'Private' }, 'Please specify label for tag'],
        ['an unknown visibility', { label: 'Home', visibility: 'Open' }, 'Invalid visibility status'],
    ])('refuses a new tag with %s', async (_name, tag, message) => {
        const res = await send({ tag, items: [noun('house', 'Haus')] });

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe(message);
    });

    it('writes nothing when one row breaks a word rule, and names the row', async () => {
        const broken = noun('dog', 'Hund');
        broken.translations[1].cases = [{ caseName: 'singularNominativDE', word: 'Hund' }];

        const res = await send({ tag: { label: 'Home', visibility: 'Private' }, items: [noun('house', 'Haus'), broken] });

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Item 1: German: the field "genderDE" is required');
        expect(await wordsOf(user.id)).toHaveLength(0);
        expect(await tagsOf(user.id)).toHaveLength(0);
    });
});

describe('the words that the user already has', () => {
    let ownHouse;
    beforeEach(async () => {
        ownHouse = (await send({ items: [noun('house', 'Haus')] })).body.saved[0].wordId;
    });
    const batch = (linkMatches) => ({
        tag: { label: 'Home', visibility: 'Private' },
        linkMatches,
        items: [noun('house', 'Haus', { decision: 'skip' }), noun('book', 'Buch')],
    });

    it('adds the tag to the matching own word of a skipped row', async () => {
        const res = await send(batch(true));

        expect(res.body.linkedCount).toBe(1);
        expect(await wordIdsOfTag(res.body.tag.id)).toEqual([ownHouse, res.body.saved[0].wordId].sort());
    });

    it('does not add it without linkMatches', async () => {
        const res = await send(batch(false));

        expect(res.body.linkedCount).toBe(0);
        expect(await wordIdsOfTag(res.body.tag.id)).toEqual([res.body.saved[0].wordId]);
    });

    it('counts no word that already has the tag', async () => {
        const tagId = await createTag('Mine');
        await db.insert(tagWords).values({ tagId, wordId: ownHouse });

        const res = await send({ ...batch(true), tag: { id: tagId } });

        expect(res.statusCode).toBe(200);
        expect(res.body.linkedCount).toBe(0);
    });
});

describe('a merge', () => {
    const own = async (english, german, who = user) => (await send({ items: [noun(english, german)] }, who)).body.saved[0].wordId;
    const spanish = { language: 'Spanish', cases: [{ caseName: 'genderES', word: 'la' }, { caseName: 'singularES', word: 'casa' }] };
    /** "house / Haus / casa" as a new word that goes into `mergeWith`. */
    const merging = (mergeWith, languages = { English: 'a', German: 'a', Spanish: 'b' }, extra = {}) => {
        const row = noun('house', 'Haus', { decision: 'merge', mergeWith, merge: { languages }, ...extra });
        return { ...row, translations: [...row.translations, ...complete('Noun', [spanish])] };
    };
    const languagesOf = async (wordId) =>
        (await db.select().from(translations).where(eq(translations.wordId, wordId))).map((t) => t.language).sort();

    it('keeps the own word, with the chosen translations and the new tag, and adds no word', async () => {
        const mine = await own('house', 'Haus');

        const res = await send({ tag: { label: 'Pasted', visibility: 'Private' }, items: [merging(mine)] });

        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ saved: [], skipped: 0, mergedCount: 1 });
        expect((await wordsOf(user.id)).map((word) => word.id)).toEqual([mine]);
        expect(await languagesOf(mine)).toEqual(['English', 'German', 'Spanish']);
        const linked = await db.select().from(tagWords).where(eq(tagWords.tagId, res.body.tag.id));
        expect(linked.map((link) => link.wordId)).toEqual([mine]);
    });

    it('writes nothing at all when the choices do not fit the two words', async () => {
        const mine = await own('house', 'Haus');

        const res = await send({
            tag: { label: 'Pasted', visibility: 'Private' },
            // No choice for Spanish: as when the own word changed after the user chose.
            items: [noun('lake', 'See'), merging(mine, { English: 'a', German: 'a' })],
        });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Item 1: Invalid merge choice');
        expect(await wordsOf(user.id)).toHaveLength(1);
        expect(await tagsOf(user.id)).toEqual([]);
    });

    it("refuses another user's word with 403", async () => {
        const other = await newUser();
        const theirs = await own('house', 'Haus', other);

        const res = await send({ items: [merging(theirs)] });

        expect(res.status).toBe(403);
        expect(await wordsOf(user.id)).toEqual([]);
    });

    it.each([
        ['two rows that merge into one word', (id) => [merging(id), merging(id.toUpperCase())]],
        ['a mergeWith that is not an id', () => [merging('nope')]],
        ['a merge with no choices', (id) => [merging(id, undefined, { merge: undefined })]],
    ])('refuses %s with 400', async (_name, items) => {
        const mine = await own('house', 'Haus');

        const res = await send({ items: items(mine) });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Invalid batch request');
        expect(await wordsOf(user.id)).toHaveLength(1);
    });

    describe('POST /api/words/merge-preview', () => {
        const preview = (a, draft, who = user) => as(who)('post', '/api/words/merge-preview').send({ a, draft });
        const draft = () => {
            const { partOfSpeech, translations: forms } = merging('unused');
            return { partOfSpeech, translations: forms, clue: 'home' };
        };

        it('answers the own word and the draft, and writes nothing', async () => {
            const mine = await own('house', 'Haus');

            const res = await preview(mine, draft());

            expect(res.status).toBe(200);
            expect(res.body.keptId).toBe(mine);
            expect(res.body.words.a).toMatchObject({ id: mine, origin: null, practice: {} });
            expect(res.body.words.b).toMatchObject({ id: 'draft', clue: 'home', practice: {}, origin: null });
            expect(res.body.words.b.translations.map((t) => t.id)).toEqual(['draft-English', 'draft-German', 'draft-Spanish']);
            expect(await wordsOf(user.id)).toHaveLength(1);
        });

        it("refuses another user's word, another part of speech and an incomplete draft", async () => {
            const mine = await own('house', 'Haus');
            const other = await newUser();

            expect((await preview(mine, draft(), other)).status).toBe(403);
            expect((await preview(mine, { ...draft(), partOfSpeech: 'Verb' })).status).toBe(400);
            expect((await preview(mine, { partOfSpeech: 'Noun', translations: [] })).status).toBe(400);
            expect((await preview('nope', draft())).body.message).toBe('Invalid merge request');
        });
    });
});

describe('the meaning key', () => {
    beforeEach(() => loadLexiconFile(pool, TRANSLATIONS));

    it('stores a picked meaning that fits as chosen, and else infers it', async () => {
        const home = { lemma: 'house', sense: 'human abode' };

        const res = await send({ items: [noun('house', 'Haus', { meaning: home }), noun('lake', 'See', { meaning: home })] });

        const stored = new Map((await wordsOf(user.id)).map((word) => [word.id, word]));
        const [first, second] = res.body.saved.map((row) => stored.get(row.wordId));
        expect(first).toMatchObject({ meaningLemma: 'house', meaningSense: 'human abode', meaningStatus: 'chosen' });
        expect(second).toMatchObject({ meaningLemma: 'lake', meaningStatus: 'inferred' });
    });
});

describe('a demo account', () => {
    beforeEach(async () => {
        resetDemoStartLimiter();
        await seedDemoTemplate();
        process.env.DEMO_STARTS_PER_IP = '100';
    });
    afterEach(() => { delete process.env.DEMO_STARTS_PER_IP; });

    const startDemo = async (maxWords) => {
        await pool.query('UPDATE access_settings SET demo_enabled = true, demo_max_words = $1, demo_max_tags = 5 WHERE id = 1', [maxWords]);
        return (await request(app).post('/api/demo').send({})).body;
    };

    it('refuses a batch that passes the word limit, and writes nothing', async () => {
        const demo = await startDemo(1);
        const before = (await wordsOf(demo.id)).length;

        const res = await send({ items: [noun('house', 'Haus'), noun('book', 'Buch')] }, demo);

        expect([res.statusCode, res.body.code]).toEqual([403, 'demo_word_limit']);
        expect(await wordsOf(demo.id)).toHaveLength(before);
    });

    it('refuses a Public new tag', async () => {
        const demo = await startDemo(5);

        const res = await send({ tag: { label: 'Open', visibility: 'Public' }, items: [noun('house', 'Haus')] }, demo);

        expect([res.statusCode, res.body.code]).toEqual([403, 'demo_restricted']);
    });
});

describe('the request', () => {
    it('saves 250 words in one request', async () => {
        const items = Array.from({ length: 250 }, (_, i) => noun(`zzbatch${i}`, `Zzbatch${i}`));

        const res = await send({ items });

        expect(res.statusCode).toBe(200);
        expect(res.body.saved).toHaveLength(250);
    });

    it('reads a body larger than 100 kB', async () => {
        const long = 'a'.repeat(450); // a case value holds at most 500 characters
        const forms = ['singularNominativDE', 'pluralNominativDE', 'singularAkkusativDE', 'pluralAkkusativDE',
            'singularGenitivDE', 'pluralGenitivDE', 'singularDativDE', 'pluralDativDE'];
        const items = Array.from({ length: 100 }, () => ({
            partOfSpeech: 'Noun',
            decision: 'add',
            translations: [
                { language: 'English', cases: [{ caseName: 'singularEN', word: long }] },
                { language: 'German', cases: [{ caseName: 'genderDE', word: 'der' }, ...forms.map((caseName) => ({ caseName, word: long }))] },
            ],
        }));
        expect(JSON.stringify({ items }).length).toBeGreaterThan(100 * 1024);

        const res = await send({ items });

        expect(res.statusCode).toBe(200);
        expect(res.body.saved).toHaveLength(100);
    });

    it.each([
        ['no items', { items: [] }],
        ['251 items', { items: Array(251).fill(noun('house', 'Haus')) }],
        ['an unknown decision', { items: [noun('house', 'Haus', { decision: 'merge' })] }],
        ['a skipped row of the wrong shape', { items: [{ partOfSpeech: 'Noun', translations: 'x', decision: 'skip' }] }],
        ['a tag id that is not an id', { tag: { id: '1' }, items: [noun('house', 'Haus')] }],
        ['linkMatches that is not a boolean', { linkMatches: 'yes', items: [noun('house', 'Haus')] }],
    ])('refuses %s with 400', async (_name, body) => {
        const res = await send(body);

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('Invalid batch request');
    });

    it('refuses a meaning of the wrong shape, as POST /api/words does', async () => {
        const res = await send({ items: [noun('house', 'Haus', { meaning: { lemma: 'house' } })] });

        expect(res.body.message).toBe('Invalid meaning');
    });

    it('needs a token', async () => {
        const res = await request(app).post('/api/words/batch').send({ items: [noun('house', 'Haus')] });

        expect(res.statusCode).toBe(401);
    });
});
