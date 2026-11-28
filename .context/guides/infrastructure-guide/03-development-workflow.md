# Development workflow

## The short version

```
feature branch → PR → ci.yml (11 checks, all required) → merge to main
   → deploy.yml runs automatically:
       1. run ci.yml again, on the merged commit
       2. build images, push to GHCR (tagged by commit SHA)
       3. deploy to staging, run migrations, health-check
       4. run the smoke e2e suite against real staging
       5. deploy to production, run migrations, health-check
```

There is **no manual "promote to production" button.** A successful merge to
`main` reaches real users in about 15 to 20 minutes, gated only by CI,
staging's health check and the smoke test passing. This was a deliberate choice (see
`.context/guides/infrastructure-guide/deployment-strategy.md` §1, "Rejected options") — the safety
net is the automated gate, not a human clicking approve.

## Step by step

### 1. Branch off `main`

`main` is protected by a GitHub ruleset: **no direct pushes, no force-pushes,
merges only through a pull request**, and all of `ci.yml`'s checks must be
green before merge is even offered. (You work alone on this project, so a
human review isn't additionally required — the checks are the gate.)

### 2. Work locally

`npm run docker:up` + `npm run db:migrate` + `npm run dev` gets you a real
backend + frontend + Postgres on your machine — this is by far the fastest
feedback loop, and where you should do almost all iteration. Write/extend
tests alongside the feature (per `CLAUDE.md`'s working rules), not after.

**Testing the mobile views on a real phone.** The Vite dev server binds
loopback only, so a phone on the same Wi-Fi cannot reach `localhost:5173`.
Start the frontend with `--host`, then open the printed Network URL on the
phone:

```bash
ipconfig getifaddr en0            # the Mac's LAN IP, e.g. 192.168.0.239
npm run dev -w frontend -- --host # second terminal; uses :5174 if :5173 is taken
# phone → http://192.168.0.239:5173
```

The flag is the intended way to do this — do not put `host: true` in
`vite.config.ts`, so the dev server (unauthenticated, serves full source)
stays off the LAN unless you ask for it. Nothing else needs changing: the app
calls `/api` on its own origin, the Vite proxy makes the `localhost:5001` hop
server-side, and the session token travels as a `Bearer` header, so there is
no CORS or cookie problem. Two things do not work from the phone — Google
login and the verification/reset links in emails — because both are built
from `BASE_URL`/`OAUTH_REDIRECT_BASE`, which point at `localhost` on the
phone. Password login works. If the phone cannot connect at all, check the
macOS firewall (System Settings → Network → Firewall) and that the Wi-Fi is
not a guest/AP-isolated network.

### 3. Open a PR

Pushing the branch and opening a PR triggers `ci.yml` — eight independent jobs.
`images` runs once for each of the four images, so a PR shows eleven checks. The
ruleset requires all of them before merge is allowed.

The ruleset matches each check by its exact name. If you rename, add or remove a
job or an image, also change the ruleset (GitHub → Settings → Rules → Rulesets →
`main`). If not, a PR waits for a check that never reports, or a new check does
not block the merge.

| Job | What it checks |
|---|---|
| `lint` | ESLint, `backend`, `frontend` and `admin` |
| `typecheck` | `tsc --noEmit` (backend) / `tsc -b` (frontend) |
| `backend` | Vitest, against a fresh ephemeral Postgres |
| `frontend` | Vitest + a real `vite build` |
| `admin` | Vitest + a real build of the admin app |
| `landing` | Blog tests + the blog build |
| `e2e` | The full Playwright suite (every `phase-*.spec.ts`) against a real backend + frontend + fresh Postgres, all spun up inside the runner |
| `images` | Builds the Docker images and scans each with Trivy for HIGH/CRITICAL CVEs with a known fix. It also loads the app inside the backend image, so a missing package fails here and not at deploy time |

If a check is red, the merge button is disabled — there's nothing to argue
with, just fix it and push again.

Trivy can turn an `images` check red when your change is not the cause: a new
vulnerability with a known fix was published. Update the package. If you cannot
yet, add the CVE to `.trivyignore` with a comment that gives the reason.

### 4. Merge

Once green, merge the PR. This is the point of no easy return — `deploy.yml`
starts immediately (`on: push: branches: [main]`), and `concurrency: deploy`
ensures only one deploy runs at a time (a second merge queues behind it
rather than racing it).

`deploy.yml`'s five jobs, in order, each depending on the last:

1. **`ci`** — runs all of `ci.yml` again, on the commit that `main` now has.
   The PR run can be older than `main`, because the ruleset does not require a
   branch to be up to date. If a job fails, nothing is built or deployed.
2. **`build-and-push`** — rebuilds `backend`, `web`, `admin` and `landing` (the
   same Dockerfiles that `ci` scanned) and pushes them to GHCR tagged with the
   full commit SHA. No new Trivy scan here.
3. **`staging`** — SSHes into the VPS, writes `/opt/ladu/staging/.env` from
   the `staging` GitHub Environment's secrets, and runs
   `deploy/scripts/deploy.sh staging <sha>`: pull images → run migrations →
   swap containers → poll `/api/health` for up to 60s until it reports the
   new SHA. A failed migration leaves the old containers running. A failed
   health check triggers an automatic rollback to the last known-good SHA.
4. **`smoke`** — runs `e2e/tests/deployed-smoke.spec.ts` against the real,
   now-updated `staging.ladu.com.ar`: confirms `/api/health` reports the
   right SHA, then logs in with a persistent smoke-test account, creates a
   word through the real UI, and deletes it. This is the actual gate between
   "code that passed CI" and "code that reaches real users."
5. **`production`** — identical to step 3, but for `/opt/ladu/prod` and
   `app.ladu.com.ar`. Only runs if `smoke` passed.

If a step fails, later jobs simply never run — production is never touched by
a deploy whose CI, staging leg or smoke test failed.

## "How do I test a feature branch before merging?"

This is the part that's genuinely different from the old, single-environment
workflow, and worth being explicit about: **there is no isolated,
deployed-to-a-real-URL preview environment per branch or per PR.** Staging
always tracks `main` — the only way anything reaches `staging.ladu.com.ar`
is by merging. You cannot point staging at a feature branch.

What you *do* have, in increasing order of "how close to real":

1. **`npm run dev` locally** — fastest loop, what you'll use 95% of the time.
2. **`npm run test:e2e`** — the same Playwright suite CI runs, against its own
   local stack (own ports, own database `keelapp_e2e`), before you even push.
   `npm run dev` can keep running.
3. **The CI `e2e` job itself, automatically, on every PR** — this is your
   real safety net for "does this actually work end-to-end," and it runs
   before anyone (including you) has to decide whether to merge.
4. **`deploy/compose/docker-compose.local.yml` + `local.Caddyfile`** — the
   closest thing to a real deploy without touching the VPS: builds the
   *actual* Docker images from your branch and runs the *actual* prod-style
   Compose stack (Caddy routing by hostname, migrations via the containerized
   `migrate.js`, etc.) locally over plain HTTP on a `*.localhost` domain — no
   `/etc/hosts` edit needed, no Cloudflare/ACME involved. Reach for this when
   you specifically want to rule out "works in `npm run dev` but might not
   work containerized" before merging something that touches Docker,
   env vars, or the reverse-proxy routing itself.

If a change is risky enough that you want a real, publicly-reachable URL to
test it on before it reaches production, the honest answer today is: it
doesn't exist yet. The mitigating factor is that "merge" always lands on
staging *first*, with an automated smoke test as a checkpoint before
production sees it — so even a merge is not instantly a production release,
it's "staging now, production in the next couple of minutes if staging's
smoke test passes."

## Things to watch out for before merging

- **New environment variables need updating in three places, not one** — a
  real bug hit exactly this: `EMAIL_FROM` was added to `sendEmail.js` and
  `deploy/env/app.env.example` but the `deploy.yml` heredocs that actually
  write `.env` on the VPS were forgotten, so the variable silently never
  reached staging/production. Checklist for a new backend env var:
  `deploy/env/app.env.example` (docs) → `deploy.yml`'s two `ENVFILE` heredocs
  (`staging` and `production` jobs) → the matching GitHub Environment secret,
  in both `staging` and `production`.
- **Data a feature needs on the servers is a manual step after the deploy** — a
  migration creates tables and columns, not content. Today one feature has such a
  step: the demo needs its template seeded once per environment, after the deploy
  and before the demo is turned on (see "Demo accounts" in
  [`02-environments-and-databases.md`](02-environments-and-databases.md)). CI and
  e2e seed their own copy, so they never wait for it.
- **Migrations must be expand/contract-safe** (see
  [`02-environments-and-databases.md`](02-environments-and-databases.md)) —
  because automatic rollback reverts images, never the database.
- **New dependencies can fail the `images` Trivy scan** in CI — if you add a
  package with a known HIGH/CRITICAL CVE, the PR won't be mergeable until
  it's fixed or (rarely, and only with a documented reason) added to
  `.trivyignore`.
- **Outbound network calls from the backend go through a firewall rule
  scoped to Cloudflare-inbound traffic** — this doesn't block outbound calls
  today (it's scoped to the VPS's external interface only, after a real bug
  where it briefly did), but if you ever touch
  `deploy/ansible/roles/platform/templates/docker-user-firewall.sh.j2`, be
  aware this exact class of bug (inbound-only rule accidentally also
  catching outbound container traffic) has bitten this project twice
  already — see [`05-troubleshooting-playbook.md`](05-troubleshooting-playbook.md).

## Manual / emergency deploy

`deploy/scripts/deploy.sh` is a plain script, not GitHub-Actions-only — it
can be run by hand from `/opt/ladu/<env>/` on the VPS if you ever need to
deploy or roll back outside the normal pipeline (e.g. GitHub Actions itself
is down, or you need to roll back to a specific older SHA immediately):

```bash
ssh -i ~/.ssh/ladu_deploy deploy@152.53.146.206
cd /opt/ladu/staging   # or /opt/ladu/prod
./deploy.sh staging <sha>   # or: ./deploy.sh prod <sha>
```

`<sha>` must be a commit whose images already exist in GHCR (i.e., it went
through `build-and-push` at some point) — the script does `docker compose
pull`, which fails outright if the tag doesn't exist.


## Updating dependencies

Dependabot (`.github/dependabot.yml`) opens the update PRs each week.

| Update | What arrives |
|---|---|
| npm minor and patch, root workspaces | One grouped PR |
| npm major, root workspaces | One PR for each package |
| `landing/`, GitHub Actions, the edge Caddy image | Their own PRs |
| Postgres patch | A PR (see "Keeping the server patched") |
| Major of TypeScript, `@types/node` or Postgres | Nothing. Each is a planned change |

Security updates arrive when GitHub finds an advisory.

**Before you merge an npm PR:**

- Check the release dates. Wait until each new release is **7 days old**, to
  reduce the risk of a malicious release. Dependabot does not do this. By hand,
  add `--min-release-age=7` to `npm install` and `npm update`.
- Use `npm`, not manual edits of `package-lock.json`. Then run `npm ci`: a green
  run can use old installed packages.
- Run lint and typecheck (`backend`, `frontend`, `admin`), the three test suites,
  both builds and `npm run test:e2e`.
- `npm ls react react-dom` and `npm ls vite` show **one** version of each.
  `react` and `react-dom` change in `frontend/` and `admin/` together. If two
  copies stay, run `npm dedupe`.
- `npm audit` is not worse than before. Do not use `--force`: it proposes an old
  `drizzle-kit`.
- After a lockfile change, build the backend image and **start it**. npm can move
  a package to `backend/node_modules`, and a built image does not prove that the
  app loads.
- Run the licence check again (`research/licence-study.md`, section 8).

**One major at a time.** Read the release notes of every version in between. Known
places that need care:

| Package | Check |
|---|---|
| `@sentry/*` | A major can collect more data by default. See "Sentry" in `04-dashboards-and-monitoring.md` |
| `english-verbs-*`, `german-*`, `spanish-verbs`, `rosaenlg-gender-es` | New data can change word forms, also in a minor release. A failing dictionary test is a real finding |
| `react-i18next`, `i18next` | Change them together |
| `@vitejs/plugin-react`, `vite` | Change them together. Compare both `THIRD-PARTY-NOTICES.txt` files before and after |
| `zustand` | A selector that returns a new list or object on each call loops. Return a stored value |
| `jsdom` | It can change style values and element roles in tests. It needs Node 24.15 or newer |

**After the merge:** check that the `Deploy` workflow and CI on `main` passed. To
roll back, revert the PR.

## Keeping the server patched

Two kinds of software run on the VPS, and they are updated in different ways.

**The operating system, Docker, containerd, runc and the kernel** update by
themselves. Ansible (`roles/base`) tells `unattended-upgrades` to cover Debian
**and** Docker's apt repository. The daily run starts between about 06:00 and
07:00 UTC. When an update needs a reboot (a new kernel), the server reboots
itself at `auto_reboot_time` (default 07:30 UTC, set in
`roles/base/defaults/main.yml`). It does not reboot while someone is logged
in over SSH. All containers use `restart: unless-stopped`, so they come back
in a few minutes.

**Postgres and the edge Caddy** do not update by themselves. Both are pinned
to an exact version (`deploy/compose/docker-compose.platform.yml`, `deploy/caddy/Dockerfile`).
This is on purpose: Compose only pulls an image that is missing, and Docker's
layer cache keeps the first Caddy build forever, so a floating tag
(`postgres:15-alpine`, `caddy:2-alpine`) silently fell behind. Dependabot opens
a PR when a new version appears. To apply it:

1. Merge the PR. (For Caddy, Dependabot changes both image tags in
   `deploy/caddy/Dockerfile`. Check that they show the same version. The
   compiled Caddy follows the builder tag, so nothing else needs a change.)
2. Take a backup first when the PR changes Postgres: `/opt/ladu/backup/backup.sh`
   on the VPS.
3. Run `ansible-playbook site.yml` from an up-to-date `main` (add `--check`
   first for a dry run). It is safe to repeat. It recreates only the
   container whose image changed. Expect a short restart of that container.
   The edge image tag is a hash of the files in `deploy/caddy/`
   (`ladu-platform-edge:<hash>`). A changed Dockerfile or Caddyfile gives a new
   tag, so Compose builds the image and recreates the edge. If nothing changed,
   nothing is built and nothing restarts, so a repeated run is quiet. (A
   rebuild of unchanged files would give a new image ID on Docker 29 and
   restart the edge on every run. That is why the tag is a hash.)
4. Check that the server runs the new image. The tag of the image must be the
   same as the tag in `.env`:

   ```bash
   docker inspect ladu-platform-edge-1 --format '{{.Config.Image}}'
   grep EDGE_IMAGE_TAG /opt/ladu/platform/.env
   ```

Checks you can run on the VPS at any time (they only read information):

```bash
docker exec ladu-platform-postgres-1 postgres --version
docker exec ladu-platform-edge-1 caddy version
apt list --upgradable 2>/dev/null          # anything waiting?
ls /var/run/reboot-required                # a reboot is pending if this exists
sudo unattended-upgrade --dry-run -d 2>&1 | grep -E "Allowed origins|Packages that will be upgraded"
```

The "Allowed origins" line must list a Docker origin. If it does not, the
Docker repository is not covered, and Docker updates will not install by
themselves.
