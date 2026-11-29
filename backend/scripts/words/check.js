// Lists the stored words that fail the rules of a saved word (.context/features/word-forms/validation.md;
// the check is services/words/validityCheck.ts). It only reads: it changes nothing.
//
//   (no flag)   each invalid word with its problems, then the number of words per problem.
//   --summary   only the numbers.
//
//   local:      npm run words:check -w backend
//   container:  docker exec backend-prod node scripts/words/check.js

// Polyfill SlowBuffer for Node.js 24+ compatibility (same as api/index.js).
const buffer = require('buffer');
if (!buffer.SlowBuffer) {
    buffer.SlowBuffer = buffer.Buffer;
}

require('tsx/cjs');

const path = require('path');
// In production, env vars come from the container; there is no .env to load.
if (process.env.NODE_ENV !== 'production') {
    require('dotenv').config({ path: path.resolve(__dirname, '../../../.env'), override: !process.env.LADU_KEEP_PROCESS_ENV, quiet: true });
}

const { pool } = require('../../src/db');
const { runValidityCheck } = require('../../services/words/validityCheck');

const log = (line) => console.log(`${new Date().toISOString()} ${line}`);

async function check(summaryOnly) {
    const { total, invalid, counts } = await runValidityCheck();
    if (!summaryOnly) {
        for (const word of invalid) {
            console.log(`${word.wordId} ${word.partOfSpeech} of ${word.username ?? word.userId}${word.isDemo ? ' [demo]' : ''}: ${word.forms}`);
            for (const problem of word.problems) console.log(`  ${problem}`);
        }
    }
    log(`word check (nothing changed): ${invalid.length} of ${total} word(s) fail`);
    for (const [problem, count] of counts) console.log(`  ${count}  ${problem}`);
}

const args = process.argv.slice(2);

if (args.length > 1 || (args.length === 1 && args[0] !== '--summary')) {
    console.error(`Unknown arguments "${args.join(' ')}". Use --summary or no argument.`);
    process.exitCode = 1;
    pool.end();
} else {
    check(args[0] === '--summary')
        .catch((err) => {
            console.error(`${new Date().toISOString()} word check failed:`, err.message || err);
            if (err.cause) console.error('Caused by:', err.cause.message || err.cause);
            process.exitCode = 1;
        })
        .finally(() => pool.end());
}
