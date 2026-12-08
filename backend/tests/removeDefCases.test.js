/** Migration 0043: the saved "#DEF#" forms and their practice stats are deleted. */
const fs = require('fs');
const path = require('path');
const testDb = require('./db');
const { pool } = require('../src/db');

beforeAll(() => testDb.connectDB());
beforeEach(() => testDb.clearDB());
afterAll(async () => {
    await testDb.closeDB();
    await pool.end();
});

const statements = fs
    .readFileSync(path.resolve(__dirname, '../src/db/migrations/0043_remove_def_cases.sql'), 'utf8')
    .split('--> statement-breakpoint');

const insert = async (table, values) => {
    const columns = Object.keys(values);
    const { rows } = await pool.query(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        Object.values(values),
    );
    return rows[0].id;
};

it('deletes the "#DEF#" forms and their stats, and keeps every other form and stat', async () => {
    const userId = await insert('users', { name: 'Def', email: 'def@test.com', username: 'defuser' });
    const wordId = await insert('words', { user_id: userId, part_of_speech: 'Noun' });
    const translationId = await insert('translations', { word_id: wordId, language: 'Estonian' });
    const performanceId = await insert('exercise_performances', {
        user_id: userId, word_id: wordId, translation_id: translationId,
    });
    for (const [caseName, word] of [['singularNimetavEE', 'sealiha'], ['pluralNimetavEE', '#DEF#']]) {
        await insert('translation_cases', { translation_id: translationId, case_name: caseName, word });
        await insert('exercise_performance_cases', { exercise_performance_id: performanceId, case_name: caseName });
    }

    for (const statement of statements) await pool.query(statement);

    const names = async (table) => (await pool.query(`SELECT case_name FROM ${table}`)).rows.map((r) => r.case_name);
    expect(await names('translation_cases')).toEqual(['singularNimetavEE']);
    expect(await names('exercise_performance_cases')).toEqual(['singularNimetavEE']);
});
