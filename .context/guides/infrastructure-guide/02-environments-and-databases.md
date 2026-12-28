# Environments and databases

There are **five** places code or data can live. They are easy to conflate
because three of them are called "local," but each serves a different
purpose and — critically — none of them can see another's data.

| # | Environment | Database | Where it runs | Lives how long |
|---|---|---|---|---|
| 1 | Local dev | `keelapp_v2_dev` (Docker, port 5433) | Your laptop | Persistent, until you `docker compose down -v` |
| 2 | Local test | `keelapp_test` | Your laptop, same Postgres container | Persistent, wiped/reseeded by test runs |
| 3 | CI | `keelapp_test` / `keelapp_e2e` (fresh each time) | GitHub Actions runner | Only for the duration of one workflow run |

(`npm run test:e2e` on your laptop also uses a database named `keelapp_e2e`, created in the same Postgres container. The run migrates it and fills it with the fixtures. It never touches `keelapp_v2_dev`.)
| 4 | Staging | `ladu_staging` | The VPS | Persistent, but throwaway-safe |
| 5 | Production | `ladu_prod` | The VPS | Persistent, **real user data** |

## 1–2. Local dev and local test

Both run in one Docker Postgres container your machine starts with
`npm run docker:up`. They're two separate databases inside that one
container — dev is what you poke at while building a feature, test is what
Vitest tears down and rebuilds on every run (`init-test-db.sh`).

**To open a SQL shell:**

```bash
docker exec -it <container-name> psql -U keelapp_user -d keelapp_v2_dev
```

**To browse tables/rows with a GUI instead:**

```bash
npm run db:studio   # opens Drizzle Studio in the browser
```

### The seed account and the pagination test tag (local dev only)

A test account owns 200 popular words in one Public tag. It exists to test the word
tables with several pages (`.context/features/words-list.md`): follow the tag from your
own account and `/tag/<id>` shows all 200 words, while `/words` shows them too (they come
from a followed tag, so they are read-only there).

| What | Value |
|---|---|
| Database | `keelapp_v2_dev` only (the account does **not** exist in staging or production) |
| Email | `pagination-seed@ladu.test` |
| Username | `pagination_seed` |
| Password | `LocalDev-Seed-2026` (a throwaway; it protects nothing outside this laptop) |
| Languages | English, Spanish, German, Estonian |
| Tag | "Pagination test (200 words)", Public, id `ae72cf6a-bc73-416c-a106-50fb635cba72` (the id changes if the dev database is rebuilt) |

To follow it from your own account: **Tags** → filter "Discover" → search "Pagination test" →
Follow.

The 200 words: 80 nouns, 55 verbs, 45 adjectives, 20 adverbs. Each keeps 2, 3 or 4 of the four
languages (about 50 / 110 / 40 words), so most rows have empty cells. They were made with the
same routes as the Add word page (English words by `frequency_rank` → `translate` → `draft`).
The frequency list ranks a spelling, not a part of speech, so a few words are odd ("can" →
"lata", "must" → "mosto"). That is normal for this data.

To rebuild or top up the data (the dev server must run on :5001; the script refuses to run
against anything that is not on this machine):

```bash
cd backend
npx tsx scripts/seed-pagination-words.ts           # tops the tag up to 200 words; registers the account if it is missing
npx tsx scripts/seed-pagination-words.ts --reset   # first deletes ALL words of the seed account, then seeds again
```

The script uses a fixed random seed, so a `--reset` run makes the same set again.

### The test account (local dev only)

**Use this account for each manual or browser test on the local dev database. Do not make
throw-away accounts.** Its email, username, password and languages are in `.dev-accounts.json`
at the repository root. Git ignores that file: it exists only on this laptop.

- Add a new test account to the same file only when a test needs a second user, and say why in
  its `purpose` field. Reuse it later.
- Do not change the data of a personal account (for example the developer's own) in a test.
- A script that needs many generated rows (the pagination seed below,
  `scripts/bench-follow-hiding.ts`) keeps its own account; the bench script deletes it with
  `--cleanup`.
- If the file is missing, or the dev database is rebuilt: make the file again (the shape is
  `{ "accounts": { "tester": { name, username, email, password, languages, nativeLanguage,
  uiLanguage, purpose } } }`), register the account on the local app, and take its verify link
  from the `tokens` table (there is no local inbox). A username with "ladu" is reserved.

The account `tester` owns the Public tag **"Follow test (15 words)"**, made to test follow hiding
and the merge (`.context/features/word-intake.md`). Its words were chosen against the dictionary of
the developer's own account (username `Kevo`, five languages) on 2026-12-01, so the results below
hold while those words stay:

| Tag words | Result for that account after a follow |
|---|---|
| telephone / Telefon, house / Haus | hidden (same meaning) |
| dog / Hund, eat / essen, wine / Wein (two words), Bier / cerveza, time / Zeit | hidden (strong text match) |
| Welt / monde, Geschmack / goût | shown (weak match) |
| time / Mal | shown (conflict) |
| knife / Messer, bridge / Brücke, spoon / Löffel, often / oft | shown (no match) |

So 8 words are on the Hidden tab and 7 are in the word list. Test the copy rule with "Clone" on a
shown word. Test the merge rule: select "Show anyway" on one "wine" word, then sign in as `tester`
and merge the two "wine" words. The choice moves to the word that stays.

## 3. CI

Every PR and every push to `main` spins up a **brand-new, empty** Postgres
container inside the GitHub Actions runner (`postgres:15-alpine`, defined
right in `ci.yml`). It's created, migrated, used for the test run, and
destroyed — there is no way to `psql` into it after the fact, and it has
never seen staging or production data. If a test fails because of "data,"
the data in question was created by that same test run, seconds earlier.

## 4–5. Staging and production

These live in the **same Postgres server** on the VPS (the `postgres`
container from `platform.yml`), as two separate databases with two separate
database users. `ladu_staging`'s user cannot read `ladu_prod`, and vice
versa — that isolation is enforced by Postgres permissions granted during
server setup, not by anything at the application layer.

Neither database publishes a port to the internet — `postgres` in
`platform.yml` has no `ports:` entry at all. The **only** way to reach either
database is to SSH into the VPS first and run `psql` from inside a
container on the same Docker network.

### Opening a SQL shell on staging or production

```bash
ssh -i ~/.ssh/ladu_deploy deploy@152.53.146.206

# staging:
docker compose -f /opt/ladu/platform/compose/platform.yml \
  --env-file /opt/ladu/platform/.env \
  exec postgres psql -U ladu_admin -d ladu_staging

# production:
docker compose -f /opt/ladu/platform/compose/platform.yml \
  --env-file /opt/ladu/platform/.env \
  exec postgres psql -U ladu_admin -d ladu_prod
```

`ladu_admin` is the Postgres **superuser** (set up by Ansible), so this gets
you full access to browse/query/edit anything in whichever database you
named. There is no separate read-only or GUI-based way to browse staging/prod
tables today — `psql` over SSH is it. Treat this like production access even
when you're pointed at staging, out of habit: the command differs by one
word (`ladu_staging` vs `ladu_prod`), and it's easy to run the wrong one.

**A concrete gotcha:** `docker restart` on a container does **not** reload
`.env` changes — Docker fixes a container's environment variables at
*creation* time. If you edit `/opt/ladu/staging/.env` by hand and just
restart, nothing changes. You need `docker compose ... up -d` to actually
recreate the container. This bit the Resend email cutover twice during
setup (see [`05-troubleshooting-playbook.md`](05-troubleshooting-playbook.md)).

## Migrations and the expand/contract rule

Migrations are generated locally (`drizzle-kit generate`, via
`npm run db:migrate`) and committed to the repo like any other code change.
They run as **their own deploy step**, before the container swap — see
`deploy/scripts/deploy.sh`: it runs
`docker compose run --rm backend node scripts/migrate.js` first, and only
proceeds to swap containers if that succeeds. If a migration fails, the
*previous* release keeps running untouched — nobody's served a broken app.

The rule that makes this safe, and that every migration must follow:

> **The previous release must still work after the migration runs.**

In practice this means: add a column before any code reads it; add a
NOT NULL column with a default (or as nullable, backfilled, then tightened in
a *later* migration) rather than requiring it immediately; when removing a
column, ship a release that stops using it first, and only drop the column
in a subsequent release. This matters because `deploy.sh`'s automatic
rollback (see [`03-development-workflow.md`](03-development-workflow.md))
**reverts the container images only — never the database.** If a migration
already ran and the deploy still fails its health check afterward, rolling
back to the old image means old code running against a *new* schema. The
expand/contract discipline is what keeps that combination safe rather than
catastrophic — never edit a migration file that has already run against any
shared environment; write a new one instead.

## The Ekilex cache (table `ekilex_cache`)

The backend stores each answer of the Ekilex API for 90 days (`../../features/autocomplete.md`).
Migration `0042` makes the table; it fills itself. The nightly backup skips its rows. The backup
script is on the VPS: after the merge, update it from `deploy/ansible/` with
`ansible-playbook site.yml` (until then the backup also holds the cache rows, which does no harm).
To empty the cache (for example after EKI corrects a word): `TRUNCATE ekilex_cache;`

## The autocomplete lexicon (tables `lexemes`, `lexeme_forms` and `lexeme_translations`)

Autocomplete reads the word forms of a language from the `lexemes` table: one row per dictionary
entry, built from Wiktionary data (CC BY-SA 4.0). The `lexeme_translations` table holds the
translations between the languages (from the English Wiktionary entries, about 300k rows), built
by `ingest-translations.ts` into one file, `translations-en-<date>.jsonl.gz`, and loaded by the
same playbook and script. The `lexeme_forms` table is the reverse index of `lexemes` (from a form to
its base form, "wrote" to "write", about 2.3 million rows and 280 MB on a full load). All three
tables are **reference data, not user data**:

- It is rebuilt from a **versioned file** (`lexicon-<lang>-<date>.jsonl.gz`, a few MB), made on a
  developer machine by `backend/scripts/lexicon/ingest.ts` (see that folder's README).
- The **nightly backup skips their rows** (`pg_dump --exclude-table-data=public.lexemes
  --exclude-table-data=public.lexeme_forms --exclude-table-data=public.lexeme_translations`); the
  table definitions are still backed up. So a restored database has the tables, but **empty**.
- A load replaces **one language** (a translation file: **all** translations) in **one
  transaction**: a failed load changes nothing.
- A load of a lexicon file also fills the language's rows of `lexeme_forms`, in the same
  transaction. Migration `0040` filled it one time from the words that each database had.
- **Trap:** load a lexicon file only into a release that has migration `0040`. An older loader does
  not fill `lexeme_forms`, and the index of that language then keeps its old rows.
- Refreshing it is manual, about once per quarter (plan decision D14).

**Load or refresh** (from `deploy/ansible/`, after building the file):

```bash
ansible-playbook lexicon.yml -e lexicon_file=../../backend/scripts/lexicon/.data/out/lexicon-de-2026-10-03.jsonl.gz
# staging only:
ansible-playbook lexicon.yml -e lexicon_file=<file> -e '{"lexicon_environments": ["staging"]}'
```

The playbook copies the file to `/opt/ladu/lexicon/` on the VPS (every version is kept there), then
runs `node scripts/lexicon/load.js` inside `backend-staging`, then `backend-prod`. If staging
fails, prod is not touched.

After the load, run the meaning check in each environment (see "The meaning keys of the words").

**The files with the text forms** (`lexicon-<en|es|de|fr>-2026-10-03-textforms.jsonl.gz`) hold the
forms that a pasted text needs (participles, subjunctive, German adjective endings and more). They
need the release with migration `0041` (`lexeme_forms.last_choice`). Load them **by hand, one
environment at a time**: the playbook loads staging **and** prod by default, and an older release
shows the new forms in the autofill of Add word. The release itself runs without the new files.

1. Merge. Wait until the "Deploy" workflow is green (it deploys staging, then production).
2. On the Mac, in `deploy/ansible/`, load staging only:
   ```bash
   for l in en es de fr; do
     ansible-playbook lexicon.yml -e lexicon_file=../../backend/scripts/lexicon/.data/out/lexicon-$l-2026-10-03-textforms.jsonl.gz -e '{"lexicon_environments": ["staging"]}' || break
   done
   ```
3. Check staging: paste "The dog was starving." on `/add-words-from-text` ("starving" gives
   "starve"). Run the meaning check (see "The meaning keys of the words").
4. Run the loop of step 2 again with `["prod"]`, then the meaning check in production.

**Go back:** load the old files (no `-textforms` in the name) with the same commands. They are on
the VPS in `/opt/ladu/lexicon/`, and on the Mac in `.data/out-before-text-forms/`. Do this
**before** you roll back to a release without the index-only cases.

**The Estonian file with the text forms** (`lexicon-et-eesthetic-v1.0.5-textforms.jsonl.gz`)
holds every case and mood, a new frequency rank, and no `#DEF#` ("the word has no such form").
Build it on the Mac with `npx tsx scripts/lexicon/ingest-et.ts` in `backend/`. It needs the release
that has `lib/lexicon/estonian.ts`: load it **by hand, after the deploy, staging first**. An older
release does not know the new cases: it sends them with the autofill and does not index them.

```bash
ansible-playbook lexicon.yml -e lexicon_file=../../backend/scripts/lexicon/.data/out/lexicon-et-eesthetic-v1.0.5-textforms.jsonl.gz -e '{"lexicon_environments": ["staging"]}'
```

Check staging: paste "majas majja läheks" on `/add-words-from-text` (the words "maja" and
"minema"). Then run it with `["prod"]`. **Go back:** load `lexicon-et-eesthetic-v1.0.5.jsonl.gz`
(no `-textforms`), which is on the VPS in `/opt/ladu/lexicon/`. Do this **before** you roll back to an
older release.

**The translation file format.** The current format is `ladu-translations/2`: each row also has
`senseTags`, the labels ("slang") of the English sense, stored in `lexeme_translations.sense_tags`.
`load.js` still reads `/1`, with no labels. Load a `/2` file only after the release with migration
`0039` is deployed to that environment: the loader of an older image refuses the format. A file
name has the date of the source data, so a file rebuilt from the same data replaces the older one
of that name.

**First load of format 2** (do it once, after the release is deployed): build or reuse
`translations-en-2026-10-03.jsonl.gz`, load it into staging only, check that "Gurke" in a German
list at `/add-words` gives "cucumber", run the meaning check, then load it into production with the
same command without `lexicon_environments`. Until then the labels are empty and the order of the
meanings is the old one.

**After a database restore** the lexicon is empty (the load below fills `lexeme_forms` too); autocomplete then falls back to the old
libraries or answers "not found". Reload from the copy on the VPS, no laptop needed:

```bash
# on the VPS, as deploy, for each language file and each environment:
docker cp /opt/ladu/lexicon/lexicon-de-2026-10-03.jsonl.gz backend-prod:/tmp/
# docker cp makes the file root-owned; the backend runs as the user `ladu`, so hand it over first:
docker exec --user root backend-prod chown ladu:ladu /tmp/lexicon-de-2026-10-03.jsonl.gz
docker exec backend-prod node scripts/lexicon/load.js /tmp/lexicon-de-2026-10-03.jsonl.gz
docker exec --user root backend-prod rm -f /tmp/lexicon-de-2026-10-03.jsonl.gz
```

**Space** (full local load, December 2026): `lexemes` takes about 590 MB per database, with
`lexeme_forms` about 280 MB more and the translations about 260 MB more. A reload deletes and re-inserts a language, so for a while the old rows still take
space; Postgres's autovacuum frees it for reuse on its own, nothing to do.

**Check what is loaded:**

```sql
SELECT language, part_of_speech, source_version, count(*) FROM lexemes GROUP BY 1, 2, 3;
SELECT language, source_version, count(*) FROM lexeme_translations GROUP BY 1, 2;
SELECT language, count(*) FROM lexeme_forms GROUP BY 1;
```

Local dev and test databases load the same way (`node scripts/lexicon/load.js <file>` from
`backend/`). The committed fixtures in `backend/scripts/lexicon/fixtures/` (a few dozen words per
language, and `translations-en-fixture.jsonl` with the translations of 13 English words) are
enough for tests and e2e (`npm run lexicon:load:fixture -w backend`).

### Load the full lexicon into the local dev database

**Why.** The fixtures are enough for the tests, but not to use the app by hand. With only the
fixtures, a pasted text or a word list on `/add-words` finds almost nothing locally ("1 word" where
staging finds 57), and autocomplete offers few words. Do this once on a new machine, after
`npm run docker:up`, or after the dev volume was deleted.

**Check first** what the dev database has (the queries of "Check what is loaded"). Fixtures only
means a few dozen rows in `lexemes` for each language. The full lexicon means hundreds of
thousands (English about 611,000, Estonian 10,551).

**The files.** Use the same versions as staging and production. They are git-ignored, in
`backend/scripts/lexicon/.data/out/` on the machine that built them:

| File | Content |
|---|---|
| `lexicon-<en\|es\|de\|fr>-2026-10-03-textforms.jsonl.gz` | English, Spanish, German, French (with the text forms) |
| `lexicon-et-eesthetic-v1.0.5-textforms.jsonl.gz` | Estonian (Eesthetic, every case and mood) |
| `translations-en-2026-10-03.jsonl.gz` | The translations between the languages (all of them, one file) |

On a machine without these files, build them (`backend/scripts/lexicon/README.md`: download,
then `ingest.ts`, `ingest-et.ts`, `ingest-translations.ts`), or copy them from the VPS
(`/opt/ladu/lexicon/`, every loaded version is kept there).

**Load.** In `backend/`, with the Docker Postgres running:

```bash
for f in scripts/lexicon/.data/out/lexicon-{en,es,de,fr}-2026-10-03-textforms.jsonl.gz \
         scripts/lexicon/.data/out/lexicon-et-eesthetic-v1.0.5-textforms.jsonl.gz \
         scripts/lexicon/.data/out/translations-en-2026-10-03.jsonl.gz; do
  node scripts/lexicon/load.js "$f" || break
done
```

- **The target is the `DATABASE_URL` of the repo-root `.env`** (`keelapp_v2_dev`). `load.js`
  lets that file override a `DATABASE_URL` that you set in the shell; set
  `LADU_KEEP_PROCESS_ENV=1` to use the shell value instead. The test database and the e2e database
  keep their fixtures, so the tests do not change.
- Each lexicon file replaces one language, and the translation file replaces all translations,
  in one transaction. A failed load changes nothing. The English file takes the longest
  (a few minutes).
- **Space:** about 1.1 GB in the Docker volume (`keelapp-v2_pgdata`, see "Space" above). Keep the
  volume on the SSD: Postgres needs Linux file owners and permissions, so an NTFS disk does not
  work well, and a hard disk makes the load and the queries slow (user decision, 2026-12-18).

**After the load:**
1. Run the meaning check: `npm run meaning -w backend -- --check` (from the repo root). If it
   finds keys, run it again with `--repair` (see "The meaning keys of the words").
2. Check it: paste a short text on `/add-words-from-text` (for example "The dog was starving."
   gives "starve").

**Go back to the fixtures:** `node scripts/lexicon/load.js <fixture>` for each file in
`scripts/lexicon/fixtures/` (without `--if-empty`, which skips a language that has rows).

### The meaning keys of the words (after a reload)

Each word stores a **meaning key**: the dictionary sense that it is (the `meaning_*` columns of
`words`). A script gives keys to the words that have none, and checks the keys after a reload. A
reload can rename a sense label, and then the stored key no longer exists in the dictionary.

Run it on the VPS, as `deploy`. **Staging first, then production.**

```bash
# The first time (backfill), after the release with the meaning key is deployed:
docker exec backend-staging node scripts/meaning/backfill.js --dry-run   # report only
docker exec backend-staging node scripts/meaning/backfill.js             # fills only words with no key

# After every dictionary reload:
docker exec backend-staging node scripts/meaning/backfill.js --check
docker exec backend-staging node scripts/meaning/backfill.js --repair    # only when --check found keys
```

Then the same commands with `backend-prod`. Locally: `npm run meaning -w backend -- --check` (or
`--dry-run`, `--repair`, or no flag).

- A **locked** word ("Do not ask again for this word") is never changed. `--repair` lists it.
- A second backfill run changes nothing. A word with no dictionary match stays without a key, and
  the report lists it.
- Every mode stops with exit code 1 while `lexeme_translations` is empty. After a database restore,
  reload the dictionary first.

## Invalid stored words

The server refuses a word that misses a mandatory field (`features/word-forms/validation.md`).
Words that were stored before that rule can still fail it: the user must complete them at the next
edit, and nobody can clone them. This script lists them. **It only reads.**

```bash
# on the VPS, as deploy. Staging first, then production.
docker exec backend-staging node scripts/words/check.js --summary   # the number of words per problem
docker exec backend-staging node scripts/words/check.js             # each word, then the numbers
```

Then the same commands with `backend-prod`. Locally: `npm run words:check -w backend -- --summary`.

## First-login onboarding (`users.onboarding_status`)

New accounts (email and Google signup) can get words automatically at their first login
(`.context/features/onboarding.md`). It is **off by default** in every environment. The owner turns
it on in the admin panel: **Access → Onboarding** (`/access?tab=onboarding`). Nothing to deploy.

- **The status:** `users.onboarding_status` is `pending` for every account created since migration
  0030, also while the switch is off; `done` or `skipped` afterwards; NULL for older accounts, demo
  accounts and the demo template (they never see it). The admin tab counts the accounts by status.
- **The switch:** `access_settings.onboarding_enabled` (migration 0031). While it is off, the app does
  not open `/onboarding` and the `/api/onboarding` routes answer 403 `onboarding_disabled`. Each
  change writes the audit row `access.onboarding_configure`.
- **What the user sees:** a `pending` account goes to the full-screen `/onboarding` after login (only
  while the switch is on). After Create, the dashboard shows a card with the result; the app keeps it
  in the browser (`localStorage`, key `ladu.onboardingResult`) until the user closes it.
- **The words** come from the committed pool `backend/scripts/onboarding/pool.tsv` and its
  precomputed forms `pool-forms.json`, both in the backend image. No lexicon lookup and no Ekilex
  call at runtime, so nothing to seed per environment.

## Captcha (Cloudflare Turnstile) {#captcha-turnstile}

A human check protects the three forms that anybody on the internet can use: the demo start, the
sign-up form and the password reset request (`.context/features/captcha.md`). Cloudflare Turnstile
runs the check. Most visitors see a short check and a "Success" mark. Cloudflare shows a checkbox
only to visitors that it does not trust. It is **off by default** in every environment.

The switch is in the admin panel: **Access → Captcha** (`/access?tab=captcha`). It works at once.
Each change writes the audit row `access.captcha_configure`.

- **The two keys.** Turnstile gives a **site key** (public) and a **secret key** (private). The
  site key shows the widget in the browser. The secret key lets the backend ask Cloudflare if a
  token is good. Both are environment variables of the backend: `TURNSTILE_SITE_KEY` and
  `TURNSTILE_SECRET_KEY`. The app does not need a build argument: it reads the site key from
  `GET /api/access`, so one web image works for staging and production.
- **When the check runs.** Only while the switch is on **and** both keys are set. If a key is
  missing, the check is skipped (and the backend logs one warning). Nobody is locked out. The
  admin page shows "keys are not set", and the server refuses to turn the switch on (400
  `captcha_not_configured`).
- **When Cloudflare is down.** The demo start answers 503 `captcha_unavailable`. Sign-up and
  password reset go on, and the backend sends a warning to Sentry. A token that Cloudflare
  refuses always gives 400 `captcha_failed`.
- **Where to see bot pressure.** The refused checks on the demo count as "Failed human check" in
  **Access → Demo**.

### Turn it on for one environment

1. In the Cloudflare dashboard, open **Turnstile** and add a widget. Use the **Managed** widget
   mode. Add the domain of that environment as the hostname (`staging.ladu.com.ar` or
   `app.ladu.com.ar`). The dashboard names can change: check them in the Cloudflare docs.
2. Copy the site key and the secret key.
3. In GitHub, open the **Environment** (`staging` or `production`) and add the secrets
   `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
4. Deploy. The deploy workflow writes both keys into `/opt/ladu/<env>/.env`. A secret that you
   did not set becomes an empty value, and an empty value counts as "not set".
5. In the admin panel, open **Access → Captcha**. The warning "keys are not set" must be gone.
   Set the switch to **On** and confirm.
6. Test: open the demo, the sign-up form and the forgot-password form in a normal window and in a
   private window. Each shows the widget, and the button works after the check.

To turn it off, set the switch to **Off**. No deploy is needed.

### Test keys

Cloudflare publishes **test keys** that always pass: site key `1x00000000000000000000AA`, secret
key `1x0000000000000000000000000000000AA`. The e2e config sets them for the backend
(`e2e/playwright.config.ts`). The check calls the real Cloudflare `siteverify` address, so
`captcha-gate.spec.ts` needs internet. The e2e config wins over the `TURNSTILE_*` values in the
repo-root `.env`, so real keys there do no harm.

## Demo accounts (`users.is_demo`)

The "Try the demo" button makes a throwaway account (`.context/features/demo.md`). It is off
by default in every environment. The owner turns it on, and sets its duration and its caps, in the
admin panel: **Access → Demo** (`/access?tab=demo`). Nothing to deploy.

- **What a demo row looks like:** `is_demo = true`, name `Demo`, username `demo-<uuid>`, email
  `demo+<uuid>@ladu.invalid` (no mail can reach it), no password. `demo_expires_at` is the end of
  the demo; after it, the backend refuses the token.
- **The per-IP limit** is an environment variable, `DEMO_STARTS_PER_IP` (default 5 starts per hour
  and per IP). Not a secret, and not needed in a normal deploy. IPs stay in the backend's memory
  only, and a restart clears them. The e2e config sets it to 1000, because all its demos come
  from one IP.
- **How many demos run now** (also shown in the admin Demo tab):

  ```sql
  SELECT count(*) FROM users WHERE is_demo AND demo_expires_at > now();
  ```
- **The demo template (needed once per environment).** Every demo is a copy of one template
  account (username `__demo_template__`, no expiry, never purged), built from
  `backend/scripts/demo-template/data.json`. Without it, the demo start answers 503
  `demo_unavailable` and the backend logs the command to run. Seed it once in each environment:

  ```bash
  # local dev (the e2e start-up does this by itself):
  npm run demo:template -w backend
  # staging / production, on the VPS:
  docker exec backend-staging node scripts/seed-demo-template.js
  docker exec backend-prod node scripts/seed-demo-template.js
  ```

  **When:** after the merge, once `deploy.yml` has deployed the environment — the script and the
  demo columns (migrations 0027 + 0028) only exist on the server from that deploy on. Then seed
  staging, then production, and only after that turn the demo on (admin panel, staging first).
  Nothing breaks in between: the demo is off by default. The tests never need this step: Vitest
  seeds its own template, and the e2e start-up (locally and in the CI `e2e` job) runs
  `npm run demo:template`.

  **A template older than the word rules stops the demo.** The demo start checks every copied word
  (`features/word-forms/validation.md`) and answers 400 for an invalid one. The release that added
  the check changed `data.json`, so rebuild the template with `--reset` on staging and on
  production directly after that deploy.

  Running it again keeps the existing template. After a change to `data.json`, rebuild it with
  `--reset` (`npm run demo:template -w backend -- --reset`, or add `--reset` to the `docker exec`
  line). Demos that are running keep their own copy.
- **Cleanup:** the nightly purge (`scripts/purge.js`) deletes demos whose time is over, with all
  their data. It writes no audit row; its log line counts them (`… N expired demo(s) …`). Until
  the next run, an expired demo stays in the database, but it does not count toward the live cap
  and its token does not work.
- **Where demos do not show:** the admin users list, the admin statistics (accounts, sign-ups,
  languages and content totals) and user search all leave out demo accounts and the template.
- **Demo usage numbers (admin Demo tab, under the settings):** a banner (starts per window, what
  visitors add, cap hits, refused starts, languages) and a table of the demo accounts on the
  database now. They come from two tables that the purge does not delete (migration 0029, it arrives
  with the deploy; nothing to run by hand):
  - `demo_starts`: one row per start (time, languages, seed counts, caps). Before it deletes an
    expired demo, the purge writes the final counts to its row (`closed_at`); `user_id` then becomes
    NULL. No IP and no other personal data.
  - `demo_refusals`: refused starts, one counter per UTC day and code (`demo_busy`,
    `demo_rate_limited`, `demo_disabled`, `demo_unavailable`).

  ```sql
  SELECT count(*) FROM demo_starts WHERE started_at > now() - interval '7 days';
  SELECT * FROM demo_refusals ORDER BY day DESC, code;
  ```

  Both are kept for now (small rows); a retention cut-off can be added to the purge later. The e2e
  teardown deletes the start rows of its own demos, but its "demo is off" test adds 1 to the local
  `demo_disabled` counter on each run.

## Email sender addresses per environment

Not a database, but environment-scoped the same way: staging sends real
transactional email as `staging@ladu.com.ar`, production as
`noreply@ladu.com.ar` — both via Resend, both real deliverable addresses.
Registering the same email address on staging and production is safe and
won't collide, since (as above) they're entirely separate databases.
