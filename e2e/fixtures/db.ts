/**
 * Direct read/write access to the **e2e** database (`keelapp_e2e`, see `fixtures/env.ts`) for the
 * e2e suite. The full stack runs against that database (see `playwright.config.ts`),
 * and these tests need two things the UI can't give them:
 *
 *  - the email-verification token (there is no inbox — read it from `tokens`);
 *  - teardown of the accounts each run creates (unique `e2e-*@ladu.test` emails).
 */
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { e2eDatabaseUrl } from './env';

const connectionString = e2eDatabaseUrl();

// A lazy, re-creatable singleton, NOT a plain module-scope `pool` — Playwright
// runs multiple `*.spec.ts` files inside the same worker process (guaranteed
// under `workers: 1`, the CI setting above, and possible locally whenever
// there are more spec files than workers). Every file imports this same
// module instance, so a plain `pool.end()` in one file's `afterAll` would
// kill the connection out from under every other file sharing that worker.
// `getPool()` transparently reopens after a close instead.
let pool: pg.Pool | undefined;

function getPool(): pg.Pool {
    if (!pool) pool = new pg.Pool({ connectionString });
    return pool;
}

/** The email-verification token minted for `email` at registration. */
export async function getVerifyToken(email: string): Promise<{ userId: string; token: string }> {
    const { rows } = await getPool().query<{ userId: string; token: string }>(
        `SELECT u.id AS "userId", t.token
           FROM users u
           JOIN tokens t ON t.user_id = u.id
          WHERE lower(u.email) = lower($1)`,
        [email],
    );
    if (!rows[0]) throw new Error(`no verification token found for ${email}`);
    return rows[0];
}

/**
 * Inserts a password-less, verified account directly — there's no signup
 * flow that creates one yet (Phase 2/3 of oauth-login-strategy.md), but the
 * row shape (password NULL, verified true, matching a real OAuth signup) is
 * exactly what Phase 1's login guard has to handle.
 */
export async function createPasswordlessUser(email: string, opts: { name?: string; username?: string } = {}): Promise<{ userId: string }> {
    const { rows } = await getPool().query<{ id: string }>(
        `INSERT INTO users (name, email, username, password, languages, ui_language, verified)
         VALUES ($1, $2, $3, NULL, ARRAY['English', 'Spanish'], 'English', true)
         RETURNING id`,
        [opts.name ?? 'OAuth Only', email, opts.username ?? email.split('@')[0]],
    );
    if (!rows[0]) throw new Error(`failed to seed password-less user ${email}`);
    return { userId: rows[0].id };
}

/**
 * Inserts a password-less, verified account already linked to an OAuth
 * identity — `(provider, providerUserId)` must match what the stub issuer
 * will mint (its `/authorize` accepts `login_hint`/`sub` query params to
 * control exactly this). Phase 2's scope is deliberately limited to this
 * already-linked case (oauth-login-strategy.md) — there's no signup/link
 * flow yet to create this row through the UI.
 */
export async function createLinkedOAuthUser(
    email: string,
    provider: string,
    providerUserId: string,
    opts: { name?: string; username?: string } = {},
): Promise<{ userId: string }> {
    const { userId } = await createPasswordlessUser(email, opts);
    await getPool().query(
        `INSERT INTO oauth_identities (user_id, provider, provider_user_id, email_at_link)
         VALUES ($1, $2, $3, $4)`,
        [userId, provider, providerUserId, email],
    );
    return { userId };
}

/**
 * The row shape Phase 3's `oauth-3-google-signup.spec.ts` gate checks
 * directly: `password IS NULL`, `verified = true`, and how many
 * `oauth_identities` rows the account ended up with.
 */
export async function getUserAccountShape(
    email: string,
): Promise<{ userId: string; passwordIsNull: boolean; verified: boolean; oauthIdentityCount: number } | undefined> {
    const { rows } = await getPool().query<{
        id: string;
        password: string | null;
        verified: boolean;
        identity_count: string;
    }>(
        `SELECT u.id, u.password, u.verified, count(oi.id) AS identity_count
           FROM users u
           LEFT JOIN oauth_identities oi ON oi.user_id = u.id
          WHERE lower(u.email) = lower($1)
          GROUP BY u.id`,
        [email],
    );
    if (!rows[0]) return undefined;
    return {
        userId: rows[0].id,
        passwordIsNull: rows[0].password === null,
        verified: rows[0].verified,
        oauthIdentityCount: Number(rows[0].identity_count),
    };
}

/** True if a verification-token row exists for this email — Phase 3's proof that OAuth signup never sends mail. */
export async function hasVerificationToken(email: string): Promise<boolean> {
    const { rows } = await getPool().query(
        `SELECT 1 FROM users u JOIN tokens t ON t.user_id = u.id WHERE lower(u.email) = lower($1)`,
        [email],
    );
    return rows.length > 0;
}

/** Backdates `words.created_at` for the given ids — lets a spec put a word outside the current calendar month without waiting for real time to pass (used to exercise the Dashboard's month-range selector, which is otherwise a single-option no-op on an account created during the run). */
export async function backdateWordsCreatedAt(wordIds: string[], date: Date): Promise<void> {
    await getPool().query(`UPDATE words SET created_at = $2 WHERE id = ANY($1::uuid[])`, [wordIds, date]);
}

/** The `users.theme` value for an account (`null` = the user never chose one) — Phase 3.9's proof that a theme choice reached the row, and that a login without a choice did not overwrite it. */
export async function getUserTheme(email: string): Promise<string | null> {
    const { rows } = await getPool().query<{ theme: string | null }>(
        `SELECT theme FROM users WHERE lower(email) = lower($1)`,
        [email],
    );
    if (!rows[0]) throw new Error(`no user found for ${email}`);
    return rows[0].theme;
}

/**
 * The Terms record the server wrote when the account was created
 * (`users.terms_accepted_at` / `terms_version`; both `null` for accounts older
 * than the Terms page). `acceptedRecently` is worked out in SQL on purpose: the
 * backend (Drizzle) stores `timestamp` columns as UTC wall-clock time, and a
 * plain `pg` read would parse that as local time and be off by the UTC offset.
 */
export async function getUserTerms(email: string): Promise<{ acceptedRecently: boolean; version: string | null }> {
    const { rows } = await getPool().query<{ accepted_recently: boolean | null; terms_version: string | null }>(
        `SELECT terms_accepted_at > (now() AT TIME ZONE 'UTC') - interval '5 minutes' AS accepted_recently, terms_version
         FROM users WHERE lower(email) = lower($1)`,
        [email],
    );
    if (!rows[0]) throw new Error(`no user found for ${email}`);
    return { acceptedRecently: rows[0].accepted_recently === true, version: rows[0].terms_version };
}

/** Best-effort teardown — never throws, so a cleanup failure can't fail a run. */
export async function deleteUsersByEmail(emails: string[]): Promise<void> {
    if (emails.length === 0) return;
    try {
        // FK cascade removes the matching `tokens` rows; Phase-1 accounts have
        // no words / tags / friendships attached.
        await getPool().query(`DELETE FROM users WHERE lower(email) = ANY($1::text[])`, [
            emails.map((e) => e.toLowerCase()),
        ]);
    } catch (error) {
        console.warn('[e2e] user cleanup failed:', (error as Error).message);
    }
}

/** Safe to call from every spec file's `afterAll`, in any order — a no-op once already closed, and `getPool()` reopens transparently if another file still needs it after. */
export async function closePool(): Promise<void> {
    if (!pool) return;
    const current = pool;
    pool = undefined;
    await current.end();
}

/** Makes every saved practice session of an account expired (Phase 5.5) without waiting 7 days. Returns how many rows changed. */
export async function expirePracticeSessions(email: string): Promise<number> {
    const { rowCount } = await getPool().query(
        `UPDATE practice_sessions SET expires_at = now() - interval '1 hour'
          WHERE user_id = (SELECT id FROM users WHERE lower(email) = lower($1))`,
        [email],
    );
    return rowCount ?? 0;
}

// ---------------------------------------------------------------------------
// Admin dashboard (.context/features/admin.md) — rows the admin specs
// need that no UI creates: a staff account (the first `owner` comes from a
// server-side script, never the UI) and users with a known history.
// ---------------------------------------------------------------------------

/** Inserts a staff account; the password is hashed here with the same bcrypt the backend checks against. */
export async function createStaffAccount(email: string, role: string, password: string, name = `E2E ${role}`): Promise<{ staffId: string }> {
    const { rows } = await getPool().query<{ id: string }>(
        `INSERT INTO staff_accounts (email, name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id`,
        [email.toLowerCase(), name, await bcrypt.hash(password, 4), role],
    );
    if (!rows[0]) throw new Error(`failed to seed staff ${email}`);
    return { staffId: rows[0].id };
}

/** Removes staff accounts and the rows that reference them (`audit_log.staff_id` and `user_badges.granted_by` are `ON DELETE RESTRICT`). */
export async function deleteStaffByEmail(emails: string[]): Promise<void> {
    if (emails.length === 0) return;
    try {
        const lowered = emails.map((e) => e.toLowerCase());
        await getPool().query(
            `DELETE FROM user_badges WHERE granted_by IN (SELECT id FROM staff_accounts WHERE email = ANY($1::text[]))`,
            [lowered],
        );
        await getPool().query(
            `DELETE FROM audit_log WHERE staff_id IN (SELECT id FROM staff_accounts WHERE email = ANY($1::text[]))`,
            [lowered],
        );
        await getPool().query(`DELETE FROM staff_accounts WHERE email = ANY($1::text[])`, [lowered]);
    } catch (error) {
        console.warn('[e2e] staff cleanup failed:', (error as Error).message);
    }
}

export interface SeedUserOptions {
    name: string;
    username: string;
    /** false = a Google-only account (NULL password hash). */
    hasPassword?: boolean;
    verified?: boolean;
    banned?: boolean;
    deleted?: boolean;
    lastLoginCountry?: string;
    /** A real password, so the account can sign in through the learner API. Without it the hash is a placeholder. */
    learnerPassword?: string;
    /** When the account was created, as an ISO string (UTC). Default: now. */
    createdAt?: string;
    /** The languages the user chose. Default: English and Estonian. */
    languages?: string[];
}

/** Inserts a user row directly, with the admin columns set as asked. */
export async function seedUser(email: string, opts: SeedUserOptions): Promise<{ userId: string }> {
    const { rows } = await getPool().query<{ id: string }>(
        `INSERT INTO users (name, email, username, password, languages, ui_language, verified,
                            banned_at, ban_reason, deleted_at, last_login_at, last_login_country, created_at)
         VALUES ($1, $2, $3, $4, $11::text[], 'English', $5,
                 $6, $7, $8, $9, $10, COALESCE($12::timestamp, now()))
         RETURNING id`,
        [
            opts.name,
            email,
            opts.username,
            opts.hasPassword === false ? null : opts.learnerPassword ? await bcrypt.hash(opts.learnerPassword, 4) : 'not-a-real-hash',
            opts.verified ?? true,
            opts.banned ? new Date() : null,
            opts.banned ? 'spam' : null,
            opts.deleted ? new Date() : null,
            opts.lastLoginCountry ? new Date() : null,
            opts.lastLoginCountry ?? null,
            opts.languages ?? ['English', 'Estonian'],
            opts.createdAt ?? null,
        ],
    );
    if (!rows[0]) throw new Error(`failed to seed user ${email}`);
    return { userId: rows[0].id };
}

/** A word with one translation per language — feeds the `words` and `translations` counts. */
export async function seedWord(userId: string, languages: string[]): Promise<void> {
    const { rows } = await getPool().query<{ id: string }>(
        `INSERT INTO words (user_id, part_of_speech) VALUES ($1, 'Noun') RETURNING id`,
        [userId],
    );
    const wordId = rows[0]?.id;
    for (const language of languages) {
        await getPool().query(`INSERT INTO translations (word_id, language) VALUES ($1, $2)`, [wordId, language]);
    }
}

/** A tag with no words. Private unless asked. Returns its id. */
export async function seedTag(userId: string, label: string, visibility: 'Private' | 'Public' = 'Private'): Promise<string> {
    const { rows } = await getPool().query<{ id: string }>(
        `INSERT INTO tags (author_id, label, visibility) VALUES ($1, $2, $3) RETURNING id`,
        [userId, label, visibility],
    );
    if (!rows[0]) throw new Error(`failed to seed tag ${label}`);
    return rows[0].id;
}

/**
 * The account-badge rows of one user, oldest first (verified-badges.md). `revoked` is true once
 * `revoked_at` is set: a revoke keeps the row, so history stays.
 */
export async function getBadgeRows(userId: string): Promise<{ type: string; revoked: boolean }[]> {
    const { rows } = await getPool().query<{ type: string; revoked: boolean }>(
        `SELECT type, revoked_at IS NOT NULL AS revoked FROM user_badges WHERE user_id = $1 ORDER BY granted_at, id`,
        [userId],
    );
    return rows;
}

export async function seedLoginEvent(userId: string, method: 'password' | 'google', country: string | null): Promise<void> {
    await getPool().query(`INSERT INTO login_events (user_id, method, country) VALUES ($1, $2, $3)`, [userId, method, country]);
}

export async function seedGoogleIdentity(userId: string, email: string): Promise<void> {
    await getPool().query(
        `INSERT INTO oauth_identities (user_id, provider, provider_user_id, email_at_link) VALUES ($1, 'google', $2, $3)`,
        [userId, `e2e-sub-${userId}`, email],
    );
}

export async function seedAuditEntry(staffId: string, userId: string, action: string, reason: string): Promise<void> {
    await getPool().query(
        `INSERT INTO audit_log (staff_id, action, target_type, target_id, reason) VALUES ($1, $2, 'user', $3, $4)`,
        [staffId, action, userId, reason],
    );
}

/** The audit rows written about one user (`target_type = 'user'`), oldest first. Survives the user's purge. */
export async function getAuditForUser(
    userId: string,
): Promise<{ action: string; reason: string | null; staffId: string | null; metadata: Record<string, unknown> | null }[]> {
    const { rows } = await getPool().query(
        `SELECT action, reason, staff_id AS "staffId", metadata
           FROM audit_log WHERE target_type = 'user' AND target_id = $1 ORDER BY created_at, id`,
        [userId],
    );
    return rows;
}

/** How many password-reset token rows a user has (the admin "Send password reset" action adds one each time). */
export async function countResetTokens(userId: string): Promise<number> {
    const { rows } = await getPool().query<{ n: number }>(
        `SELECT count(*)::int AS n FROM password_reset_tokens WHERE user_id = $1`,
        [userId],
    );
    return rows[0]?.n ?? 0;
}

/** An `ops_events` row as the VPS backup scripts write it, `hoursAgo` hours in the past. */
export async function seedOpsEvent(kind: 'backup' | 'restore_test', ok: boolean, detail: string, hoursAgo: number): Promise<void> {
    await getPool().query(
        `INSERT INTO ops_events (kind, ok, detail, created_at) VALUES ($1, $2, $3, now() - make_interval(hours => $4))`,
        [kind, ok, detail, hoursAgo],
    );
}

export async function deleteOpsEventsByDetail(prefix: string): Promise<void> {
    try {
        await getPool().query(`DELETE FROM ops_events WHERE detail LIKE $1`, [`${prefix}%`]);
    } catch (error) {
        console.warn('[e2e] ops_events cleanup failed:', (error as Error).message);
    }
}

/** True if `text` appears anywhere in the audit log (action, reason or metadata). Used to prove that no password is ever written there. */
export async function auditLogContains(text: string): Promise<boolean> {
    const { rows } = await getPool().query<{ n: string }>(
        `SELECT count(*) AS n FROM audit_log WHERE metadata::text LIKE $1 OR reason LIKE $1 OR action LIKE $1 OR target_id LIKE $1`,
        [`%${text}%`],
    );
    return Number(rows[0]?.n ?? 0) > 0;
}

/** One row of `user_activity_days`: the user was active on `day` (a UTC `YYYY-MM-DD`). */
export async function seedActivityDay(userId: string, day: string): Promise<void> {
    await getPool().query(`INSERT INTO user_activity_days (user_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, day]);
}

/** The rows `protect` wrote for a user: proves a real request recorded today. */
export async function getActivityDays(userId: string): Promise<string[]> {
    const { rows } = await getPool().query<{ day: string }>(
        `SELECT to_char(day, 'YYYY-MM-DD') AS day FROM user_activity_days WHERE user_id = $1 ORDER BY day`,
        [userId],
    );
    return rows.map((r) => r.day);
}

/**
 * The access gates (access-gates.md) are ONE row of global state, so the specs that change them
 * (`*-gate.spec.ts`) run in their own Playwright project, after every other spec.
 */
export async function setAccessSettings(registrationMode: 'open' | 'closed' | 'limited', registrationNote = ''): Promise<void> {
    await getPool().query(`UPDATE access_settings SET registration_mode = $1, registration_note = $2 WHERE id = 1`, [
        registrationMode,
        registrationNote,
    ]);
}

export async function getRegistrationSettings(): Promise<{ mode: string; note: string }> {
    const { rows } = await getPool().query<{ mode: string; note: string }>(
        `SELECT registration_mode AS mode, registration_note AS note FROM access_settings WHERE id = 1`,
    );
    if (!rows[0]) throw new Error('access_settings has no row');
    return rows[0];
}

export async function hasInvite(email: string): Promise<boolean> {
    const { rows } = await getPool().query(`SELECT 1 FROM registration_invites WHERE email = lower($1)`, [email]);
    return rows.length > 0;
}

export async function userExists(email: string): Promise<boolean> {
    const { rows } = await getPool().query(`SELECT 1 FROM users WHERE lower(email) = lower($1)`, [email]);
    return rows.length > 0;
}

/** Audit rows of one action about one email (`access.invite_used` has no staff member, so a staff cleanup would miss it). */
export async function countAuditByEmail(action: string, email: string): Promise<number> {
    const { rows } = await getPool().query<{ n: number }>(
        `SELECT count(*)::int AS n FROM audit_log WHERE action = $1 AND metadata->>'email' = lower($2)`,
        [action, email],
    );
    return rows[0]?.n ?? 0;
}

/** The access requests (access-requests.md) saved for this email: one kind for each row, oldest first. */
export async function getAccessRequestKinds(email: string): Promise<string[]> {
    const { rows } = await getPool().query<{ kind: string }>(`SELECT kind FROM access_requests WHERE email = lower($1) ORDER BY created_at`, [email]);
    return rows.map((r) => r.kind);
}

/** Best-effort teardown of what a gate spec made: the invites, the access requests, and the staff-less audit rows (`access.invite_used`, `access.request_create`). */
export async function deleteAccessTestData(emails: string[]): Promise<void> {
    if (emails.length === 0) return;
    try {
        const lowered = emails.map((e) => e.toLowerCase());
        await getPool().query(`DELETE FROM registration_invites WHERE email = ANY($1::text[])`, [lowered]);
        await getPool().query(`DELETE FROM access_requests WHERE email = ANY($1::text[])`, [lowered]);
        await getPool().query(
            `DELETE FROM audit_log WHERE action IN ('access.invite_used', 'access.request_create') AND metadata->>'email' = ANY($1::text[])`,
            [lowered],
        );
    } catch (error) {
        console.warn('[e2e] access cleanup failed:', (error as Error).message);
    }
}

/** The login gate's state (access-gates.md). Like `setAccessSettings`, this is global state: only the `*-gate.spec.ts` specs may change it. */
export async function setLoginAccess(loginMode: 'open' | 'closed' | 'limited', loginNote = ''): Promise<void> {
    await getPool().query(`UPDATE access_settings SET login_mode = $1, login_note = $2 WHERE id = 1`, [loginMode, loginNote]);
}

export async function getLoginSettings(): Promise<{ mode: string; note: string }> {
    const { rows } = await getPool().query<{ mode: string; note: string }>(
        `SELECT login_mode AS mode, login_note AS note FROM access_settings WHERE id = 1`,
    );
    if (!rows[0]) throw new Error('access_settings has no row');
    return rows[0];
}

/** Is this account on the login allowed list? */
export async function hasLoginAllowed(email: string): Promise<boolean> {
    const { rows } = await getPool().query(
        `SELECT 1 FROM login_allowed_users l JOIN users u ON u.id = l.user_id WHERE lower(u.email) = lower($1)`,
        [email],
    );
    return rows.length > 0;
}

/** `users.token_version`: the "sign everyone out" button adds 1 to it for every account. */
export async function getTokenVersion(email: string): Promise<number> {
    const { rows } = await getPool().query<{ v: number }>(`SELECT token_version AS v FROM users WHERE lower(email) = lower($1)`, [email]);
    if (!rows[0]) throw new Error(`no user found for ${email}`);
    return rows[0].v;
}

export async function isVerified(email: string): Promise<boolean> {
    const { rows } = await getPool().query<{ verified: boolean | null }>(`SELECT verified FROM users WHERE lower(email) = lower($1)`, [email]);
    return rows[0]?.verified === true;
}

/** Audit rows of one action with this exact reason (a spec uses a reason that carries its own run id). */
export async function getAuditByReason(
    action: string,
    reason: string,
): Promise<{ action: string; reason: string | null; metadata: Record<string, unknown> | null }[]> {
    const { rows } = await getPool().query(`SELECT action, reason, metadata FROM audit_log WHERE action = $1 AND reason = $2`, [action, reason]);
    return rows;
}

/**
 * The demo gate (demo-access.md) lives on the same global `access_settings` row, so only the
 * `*-gate.spec.ts` specs may change it. Puts all five values back to the migration defaults.
 */
export async function resetDemoSettings(): Promise<void> {
    await getPool().query(
        `UPDATE access_settings SET demo_enabled = false, demo_duration_minutes = 15, demo_max_words = 30, demo_max_tags = 5, demo_max_live = 200 WHERE id = 1`,
    );
}

export interface DemoSettingsRow {
    enabled: boolean;
    durationMinutes: number;
    maxWords: number;
    maxTags: number;
    maxLive: number;
}

export async function getDemoSettings(): Promise<DemoSettingsRow> {
    const { rows } = await getPool().query<DemoSettingsRow>(
        `SELECT demo_enabled AS "enabled", demo_duration_minutes AS "durationMinutes", demo_max_words AS "maxWords",
                demo_max_tags AS "maxTags", demo_max_live AS "maxLive"
         FROM access_settings WHERE id = 1`,
    );
    if (!rows[0]) throw new Error('access_settings has no row');
    return rows[0];
}

/**
 * A demo account row as the demo bootstrap makes it (Slice 1), with no data. `expiresInMinutes`
 * negative = expired but not purged yet; `null` = a template (never expires). Remove it with
 * `deleteUsersByEmail`.
 */
export async function seedDemoUser(email: string, username: string, expiresInMinutes: number | null): Promise<void> {
    await getPool().query(
        `INSERT INTO users (name, email, username, languages, verified, is_demo, demo_expires_at)
         VALUES ('Demo', $1, $2, ARRAY['English','Spanish'], true, true,
                 CASE WHEN $3::int IS NULL THEN NULL ELSE now() + make_interval(mins => $3::int) END)`,
        [email, username, expiresInMinutes],
    );
}

/** The demos live now (not expired; the template has no expiry), as the admin Demo tab counts them. */
export async function countLiveDemos(): Promise<number> {
    const { rows } = await getPool().query(`SELECT count(*)::int AS n FROM users WHERE is_demo AND demo_expires_at > now()`);
    return rows[0].n;
}

/** Turns the demo gate on or off. Global state: only `*-gate.spec.ts` specs may call it. */
export async function setDemoEnabled(enabled: boolean): Promise<void> {
    await getPool().query(`UPDATE access_settings SET demo_enabled = $1 WHERE id = 1`, [enabled]);
}

/** Moves a demo's expiry into the past: `protect` refuses its token at the next request. */
export async function expireDemoSession(userId: string): Promise<void> {
    await getPool().query(`UPDATE users SET demo_expires_at = now() - interval '1 second' WHERE id = $1 AND is_demo`, [userId]);
}

/**
 * Best-effort teardown of the demo sessions a spec started, by id (only demo rows, never the template).
 * Their start-log rows go first: the log outlives the user (it only loses `user_id`), so without this
 * every run would add to the admin demo statistics of the local database.
 */
export async function deleteDemoSessions(userIds: string[]): Promise<void> {
    if (userIds.length === 0) return;
    try {
        await getPool().query(`DELETE FROM demo_starts WHERE user_id = ANY($1::uuid[])`, [userIds]);
        await getPool().query(`DELETE FROM users WHERE is_demo AND demo_expires_at IS NOT NULL AND id = ANY($1::uuid[])`, [userIds]);
    } catch (error) {
        console.warn('[e2e] demo cleanup failed:', (error as Error).message);
    }
}

/** The word and tag caps for demos started after this call (frozen at start, D7). */
export async function setDemoCaps(caps: { maxWords: number; maxTags: number }): Promise<void> {
    await getPool().query(`UPDATE access_settings SET demo_max_words = $1, demo_max_tags = $2 WHERE id = 1`, [caps.maxWords, caps.maxTags]);
}

/**
 * The onboarding switch (onboarding.md D26) lives on the same global `access_settings` row as the gates, so
 * only the `*-gate.spec.ts` specs may turn it on. `global-setup.ts` and the gate spec put it back off.
 */
export async function setOnboardingEnabled(enabled: boolean): Promise<void> {
    await getPool().query(`UPDATE access_settings SET onboarding_enabled = $1 WHERE id = 1`, [enabled]);
}

/**
 * The captcha switch (captcha.md C2) is global state too. While it is on, every demo start, sign-up and
 * password-reset request needs a Turnstile token, which breaks each spec that does one of them. So only
 * `captcha-gate.spec.ts` turns it on; `global-setup.ts` and that spec put it back off.
 */
export async function setCaptchaEnabled(enabled: boolean): Promise<void> {
    await getPool().query(`UPDATE access_settings SET captcha_enabled = $1 WHERE id = 1`, [enabled]);
}

/** `seedUser` rows have no onboarding status (the app sets `pending` at signup), so a spec asks for it here. */
export async function setOnboardingPending(email: string): Promise<void> {
    await getPool().query(`UPDATE users SET onboarding_status = 'pending' WHERE lower(email) = $1`, [email.toLowerCase()]);
}

export interface OnboardingState {
    status: string | null;
    words: number;
    /** The tag labels of the account, sorted. */
    tags: string[];
    /** How many words are linked to a tag. */
    taggedWords: number;
}

/** What onboarding left on an account: its status, its words and its tags. */
export async function getOnboardingState(email: string): Promise<OnboardingState> {
    const { rows } = await getPool().query<{ id: string; status: string | null }>(
        `SELECT id, onboarding_status AS status FROM users WHERE lower(email) = $1`,
        [email.toLowerCase()],
    );
    if (!rows[0]) throw new Error(`no user found for ${email}`);
    const { id, status } = rows[0];
    const words = await getPool().query(`SELECT count(*)::int AS n FROM words WHERE user_id = $1`, [id]);
    const tags = await getPool().query<{ label: string }>(`SELECT label FROM tags WHERE author_id = $1 ORDER BY label`, [id]);
    const tagged = await getPool().query(
        `SELECT count(DISTINCT tw.word_id)::int AS n FROM tag_words tw JOIN tags t ON t.id = tw.tag_id WHERE t.author_id = $1`,
        [id],
    );
    return { status, words: words.rows[0].n, tags: tags.rows.map((r) => r.label), taggedWords: tagged.rows[0].n };
}

// ---------------------------------------------------------------------------
// Dictionary rows (word intake): a spec seeds invented words, because a local
// e2e database keeps the full lexicon and CI has the small fixtures, so the
// senses of a real word differ between the two.
// ---------------------------------------------------------------------------

export interface SeedSense {
    english: string;
    sense: string;
    senseOrder?: number;
    /** The plural of the English word, as a form that finds it (`lexeme_forms`). */
    plural?: string;
    /**
     * Language → the word of the sense. `forms` (case name → form) also gives that word its own
     * dictionary entry and rows of the form index, so a text in that language can find it.
     */
    words: Record<string, { word: string; gender?: string; forms?: Record<string, string> }>;
}

/** The same key as `backend/lib/lexicon/searchKey.ts`. */
const searchKey = (word: string) => word.normalize('NFC').trim().toLowerCase();

/**
 * Noun senses, plus the English dictionary entry of each English word (an English noun has no
 * fallback: without an entry its translation cannot be filled) and its rows of the form index.
 * A word with `forms` gets the same in its own language.
 */
export async function seedDictionaryNouns(senses: SeedSense[]): Promise<void> {
    for (const { english, sense, senseOrder = 0, words } of senses) {
        for (const [language, { word, gender }] of Object.entries(words)) {
            await getPool().query(
                `INSERT INTO lexeme_translations (english_lemma, english_search_key, part_of_speech, entry_order, sense, sense_order,
                                                  language, word, word_order, search_key, gender, source, licence, source_version)
                 VALUES ($1, $2, 'Noun', 0, $3, $4, $5, $6, 0, $7, $8, 'e2e', 'test', 'e2e')`,
                [english, searchKey(english), sense, senseOrder, language, word, searchKey(word), gender ?? null],
            );
        }
    }
    for (const english of new Set(senses.map((s) => s.english))) {
        const plural = senses.find((s) => s.english === english && s.plural)?.plural;
        await getPool().query(
            `INSERT INTO lexemes (language, part_of_speech, lemma, search_key, forms, source, licence, source_version)
             VALUES ('English', 'Noun', $1, $2, $3, 'e2e', 'test', 'e2e')`,
            [english, searchKey(english), JSON.stringify({ singularEN: english, ...(plural ? { pluralEN: plural } : {}) })],
        );
        // As the lexicon load: the word is a form of itself.
        for (const form of plural ? [english, plural] : [english]) {
            await getPool().query(
                `INSERT INTO lexeme_forms (language, form_key, lemma, lemma_key, part_of_speech)
                 VALUES ('English', $1, $2, $3, 'Noun')`,
                [searchKey(form), english, searchKey(english)],
            );
        }
    }
    for (const [language, { word, forms }] of senses.flatMap((s) => Object.entries(s.words))) {
        if (!forms) continue;
        await getPool().query(
            `INSERT INTO lexemes (language, part_of_speech, lemma, search_key, forms, source, licence, source_version)
             VALUES ($1, 'Noun', $2, $3, $4, 'e2e', 'test', 'e2e')`,
            [language, word, searchKey(word), JSON.stringify(forms)],
        );
        for (const form of new Set([word, ...Object.values(forms)])) {
            await getPool().query(
                `INSERT INTO lexeme_forms (language, form_key, lemma, lemma_key, part_of_speech)
                 VALUES ($1, $2, $3, $4, 'Noun')`,
                [language, searchKey(form), word, searchKey(word)],
            );
        }
    }
}

/** Removes the rows of `seedDictionaryNouns` whose words start with `prefix`. */
export async function deleteDictionaryNouns(prefix: string): Promise<void> {
    await getPool().query(`DELETE FROM lexeme_translations WHERE source = 'e2e' AND english_search_key LIKE $1`, [`${prefix}%`]);
    await getPool().query(`DELETE FROM lexemes WHERE source = 'e2e' AND search_key LIKE $1`, [`${prefix}%`]);
    // No `source` column: the prefix of the invented words is the mark.
    await getPool().query(`DELETE FROM lexeme_forms WHERE lemma_key LIKE $1`, [`${prefix}%`]);
}
