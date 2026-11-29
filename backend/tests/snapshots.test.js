/**
 * Snapshot Tests — Migration Baseline (Drizzle ORM)
 *
 * These tests verify that the migrated controllers return response shapes
 * consistent with the pre-migration baseline.  Each test creates domain
 * objects and snapshots the *structure* (excluding dynamic fields) of the
 * API response.
 *
 * Migration changes:
 *   - `User.create()` / `Word.create()` / `Tag.create()` replaced with
 *     Drizzle inserts + controller API calls.
 *   - The word response now includes a `tags` array (resolved tag documents)
 *     instead of the old `tagWords` junction array.
 *   - The tag response now includes `wordCount` and resolved `author` info.
 */

// Must run before `require('../app')` below — see auth.test.js's comment on
// this same pattern for why (mockModule, not vi.mock).
const { mockModule } = require('./mockModule');
mockModule('../utils/sendEmail', vi.fn().mockResolvedValue());

const request = require('./request');
const app = require('../app');
const testDb = require('./db');
const { completeBody } = require('./fixtures/words');
const { db, pool } = require('../src/db');
const { users } = require('../src/db/schema');

beforeAll(() => testDb.connectDB());
beforeEach(() => testDb.clearDB());
afterAll(async () => {
    await testDb.closeDB();
    await pool.end();
});

const stripDynamic = (obj) => {
    if (Array.isArray(obj)) return obj.map(stripDynamic);
    if (obj && typeof obj === 'object') {
        const cleaned = {};
        for (const [k, v] of Object.entries(obj)) {
            if (
                [
                    '_id', 'id', '__v', 'createdAt', 'updatedAt',
                    'lastDateModifiedTranslation', 'lastDate',
                    'user', 'author', 'authorId',
                    'translationId', 'word', 'wordId',
                    'originalCreator', 'originalCreatorId',
                    '$__', '$isNew', '_doc', '$isValid',
                    'tagWords', 'userId', 'exercisePerformanceId',
                ].includes(k)
            ) continue;
            cleaned[k] = stripDynamic(v);
        }
        return cleaned;
    }
    return obj;
};

describe('Data Snapshots - Migration Baseline', () => {
    let token, userId;

    beforeEach(async () => {
        // Insert a user directly via Drizzle (avoids bcrypt hashing),
        // then generate a JWT for authentication using the global helper.
        const [user] = await db
            .insert(users)
            .values({
                name: 'Snapshot Tester',
                email: 'snap@test.com',
                username: 'snapuser',
                password: 'dummyhash',
            })
            .returning();
        userId = user.id;
        token = global.signin(userId);
    });

    it('records the shape of a full Word with 3 languages', async () => {
        // Create a tag via the API first (needed as a word association).
        const tagRes = await request(app)
            .post('/api/tags')
            .set('Authorization', `Bearer ${token}`)
            .send({
                author: userId,
                label: 'Core Verbs',
                visibility: 'Private',
            });
        const tagId = tagRes.body.id;

        const res = await request(app)
            .post('/api/words')
            .set('Authorization', `Bearer ${token}`)
            .send(completeBody({
                partOfSpeech: 'Verb',
                translations: [
                    {
                        language: 'English',
                        cases: [
                            { word: 'run', caseName: 'simplePresent1sEN' },
                            { word: 'ran', caseName: 'simplePast1sEN' },
                        ],
                    },
                    {
                        language: 'Estonian',
                        cases: [
                            { word: 'jooksma', caseName: 'infinitiveMaEE' },
                            { word: 'jookseb', caseName: 'kindelPresent3sEE' },
                            { word: 'jooksis', caseName: 'kindelSimplePast1sEE' },
                        ],
                    },
                    {
                        language: 'German',
                        cases: [
                            { word: 'laufen', caseName: 'infinitiveDE' },
                            { word: 'laeuft', caseName: 'indicativePresent3sDE' },
                            { word: 'lief', caseName: 'indicativeSimplePast1sDE' },
                        ],
                    },
                ],
                clue: 'move quickly on foot',
                tagIds: [tagId],
            }));

        expect(res.statusCode).toBe(200);
        expect(stripDynamic(res.body)).toMatchSnapshot();
    });

    it('records the shape of an ExercisePerformance document', async () => {
        // Create a word with an Estonian translation so we can reference a
        // real translation ID (FK constraint in the exercise_performances table).
        const wordRes = await request(app)
            .post('/api/words')
            .set('Authorization', `Bearer ${token}`)
            .send(completeBody({
                partOfSpeech: 'Noun',
                translations: [
                    { language: 'English', cases: [{ word: 'book', caseName: 'singularEN' }] },
                    { language: 'Estonian', cases: [{ word: 'raamat', caseName: 'singularNimetavEE' }] },
                ],
                tags: [],
            }));
        const wordId = wordRes.body.id;
        const estonianTrans = wordRes.body.translations.find(
            (t) => t.language === 'Estonian',
        );

        const res = await request(app)
            .post('/api/exercises/answers')
            .set('Authorization', `Bearer ${token}`)
            .send({
                translationId: estonianTrans.id,
                caseName: 'singularNimetavEE',
                result: 'correct',
            });

        expect(res.statusCode).toBe(200);
        expect(stripDynamic(res.body)).toMatchSnapshot();
    });

    it('records the shape of a Tag with word associations', async () => {
        // Create a word via the API first.
        const wordRes = await request(app)
            .post('/api/words')
            .set('Authorization', `Bearer ${token}`)
            .send(completeBody({
                partOfSpeech: 'Adjective',
                translations: [
                    { language: 'English', cases: [{ word: 'big', caseName: 'positiveEN' }] },
                    { language: 'German', cases: [{ word: 'groß', caseName: 'positiveDE' }] },
                ],
            }));
        const wordId = wordRes.body.id;

        const res = await request(app)
            .post('/api/tags')
            .set('Authorization', `Bearer ${token}`)
            .send({
                label: 'Adjectives Pack',
                visibility: 'Private',
                description: 'Common adjectives',
                wordIds: [wordId],
            });

        expect(res.statusCode).toBe(200);
        expect(stripDynamic(res.body)).toMatchSnapshot();
    });
});
