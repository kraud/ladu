// The meaning keys of the stored words (.context/plans/word-intake-0-meaning-key.md; the rules are in
// services/dictionary/meaningBackfill.ts). One mode per run:
//
//   (no flag)   gives a key to each word that has none, by inference. A second run changes nothing.
//   --dry-run   reports what a run with no flag would do. Changes nothing.
//   --check     lists the keys that the dictionary no longer has. Run it after every dictionary reload.
//   --repair    infers those words again. A locked word is listed and not changed.
//
// A locked word is never changed. Every mode stops with exit code 1 while the dictionary is empty.
//
//   local:      npm run meaning -w backend -- --dry-run
//   container:  docker exec backend-prod node scripts/meaning/backfill.js --check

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
const { runBackfill, runCheck, runRepair } = require('../../services/dictionary/meaningBackfill');

const log = (line) => console.log(`${new Date().toISOString()} ${line}`);
const keyText = (key) => (key ? `${key.lemma} (${key.sense})` : 'no meaning');
const deadLine = (key) => `  ${key.wordId} ${key.partOfSpeech}: ${keyText(key)}${key.locked ? ' [locked]' : ''}`;

async function backfill(dryRun) {
    const report = await runBackfill({ dryRun });
    log(`meaning ${dryRun ? 'dry run (nothing changed)' : 'backfill'}: ${report.total} word(s) with no key and no lock`);
    log(`  ${dryRun ? 'would be' : 'now'} inferred: ${report.inferred}, inferred_tie: ${report.inferredTie}, no match: ${report.unmatched.length}`);
    for (const word of report.unmatched) console.log(`  no match ${word.wordId} ${word.partOfSpeech}: ${word.forms}`);
}

const MODES = {
    '': () => backfill(false),
    '--dry-run': () => backfill(true),
    '--check': async () => {
        const dead = await runCheck();
        log(`meaning check: ${dead.length} key(s) that the dictionary does not have`);
        for (const key of dead) console.log(deadLine(key));
    },
    '--repair': async () => {
        const report = await runRepair();
        log(`meaning repair: ${report.changed.length} word(s) changed, ${report.locked.length} locked and not changed`);
        for (const word of report.changed) console.log(`  ${word.wordId}: ${keyText(word.from)} -> ${keyText(word.to)}`);
        for (const key of report.locked) console.log(deadLine(key));
    },
};

// An unknown flag must not fall through to the mode that writes.
const args = process.argv.slice(2);
const mode = MODES[args[0] ?? ''];

if (args.length > 1 || !mode) {
    console.error(`Unknown arguments "${args.join(' ')}". Use one of: --dry-run, --check, --repair, or no argument.`);
    process.exitCode = 1;
    pool.end();
} else {
    mode()
        .catch((err) => {
            console.error(`${new Date().toISOString()} meaning script failed:`, err.message || err);
            if (err.cause) console.error('Caused by:', err.cause.message || err.cause);
            process.exitCode = 1;
        })
        .finally(() => pool.end());
}
