const {
    pgTable,
    pgEnum,
    uuid,
    varchar,
    text,
    boolean,
    integer,
    real,
    timestamp,
    date,
    jsonb,
    primaryKey,
    uniqueIndex,
    index,
    check,
}: typeof import('drizzle-orm/pg-core') = require('drizzle-orm/pg-core');
const { relations, sql }: typeof import('drizzle-orm') = require('drizzle-orm');
// Type-only import (erased at compile time) — needed to break the circular
// type inference a self-referencing FK's `.references(() => table.column)`
// callback would otherwise hit (`words.sourceWordId` -> `words.id`,
// `tags.sourceTagId` -> `tags.id`; .context/features/tags.md D11).
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

const { searchKeySql }: typeof import('../../lib/lexicon/searchKey') = require('../../lib/lexicon/searchKey');

// ---------------------------------------------------------------------------
// Enums (typed domain values that were previously free-form varchar)
// ---------------------------------------------------------------------------
export const friendshipStatusEnum = pgEnum('friendship_status', [
    'pending',
    'accepted',
    'declined',
    'cancelled',
]);

export const tagVisibilityEnum = pgEnum('tag_visibility', [
    'Public',
    'Private',
    'Friends-Only',
]);

export const tagShareStatusEnum = pgEnum('tag_share_status', [
    'pending',
    'accepted',
    'declined',
]);

// ---------------------------------------------------------------------------
// Helper: shared timestamp columns used on most tables
// ---------------------------------------------------------------------------
const timestamps = {
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
};

// ===========================================================================
// STAFF_ACCOUNTS
// Admin-dashboard staff logins (.context/features/admin.md §2). A
// separate table from `users` on purpose: a learner token can never open an
// admin route, and a staff account needs no vocabulary data. Staff are
// disabled (`disabledAt`), never deleted, so `audit_log` rows keep a valid FK.
// ===========================================================================
export const staffAccounts = pgTable('staff_accounts', {
    id:           uuid('id').primaryKey().defaultRandom(),
    // Stored lowercased; the unique constraint is therefore case-insensitive.
    email:        varchar('email', { length: 255 }).notNull().unique(),
    name:         varchar('name', { length: 255 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    // 'owner' | 'admin' | 'support' | 'viewer' — the role -> permission map
    // lives in lib/adminPermissions.ts, so a new role needs no migration.
    role:         varchar('role', { length: 32 }).notNull(),
    disabledAt:   timestamp('disabled_at'),
    lastLoginAt:  timestamp('last_login_at'),
    // Slice 8: an account made or reset by an owner starts with a temporary
    // password the owner knows. Until the person sets their own, every admin
    // route except `me` and `change-password` answers 403 (requireStaff).
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    passwordChangedAt:  timestamp('password_changed_at'),
    // Carried in the staff JWT as `tv`. Raised on a password change or reset
    // and on disable, so older tokens stop working at once.
    tokenVersion: integer('token_version').notNull().default(0),
    ...timestamps,
});

// ---------------------------------------------------------------------------
// AUDIT_LOG
// One row per admin action: who did what, to what, and why. `targetId` is
// plain text with no FK, because the target can be a user that a purge later
// deletes; `metadata` keeps what would otherwise be lost (email, username).
// ---------------------------------------------------------------------------
export const auditLog = pgTable(
    'audit_log',
    {
        id:         uuid('id').primaryKey().defaultRandom(),
        // NULL = the system (the nightly purge job), which has no staff account.
        staffId:    uuid('staff_id').references(() => staffAccounts.id, { onDelete: 'restrict' }),
        // e.g. 'staff.login', 'user.ban'
        action:     varchar('action', { length: 64 }).notNull(),
        targetType: varchar('target_type', { length: 32 }),
        targetId:   varchar('target_id', { length: 64 }),
        reason:     text('reason'),
        metadata:   jsonb('metadata'),
        createdAt:  timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [
        index('audit_log_created_idx').on(table.createdAt),
        index('audit_log_target_idx').on(table.targetType, table.targetId),
        index('audit_log_staff_idx').on(table.staffId, table.createdAt),
    ],
);

// ---------------------------------------------------------------------------
// Access gates (.context/features/access-control.md): the owner switches registration
// and login between 'open', 'closed' and 'limited' with no deploy. ONE row
// (id fixed to 1); the migration inserts it with both modes 'open'. Read on
// each request that needs it — no cache, so a change works at once.
// ---------------------------------------------------------------------------
export const accessSettings = pgTable(
    'access_settings',
    {
        id:                integer('id').primaryKey().default(1),
        registrationMode:  varchar('registration_mode', { length: 16 }).notNull().default('open'),
        // Plain text shown under the translated banner; never markup, not translated.
        registrationNote:  varchar('registration_note', { length: 300 }).notNull().default(''),
        loginMode:         varchar('login_mode', { length: 16 }).notNull().default('open'),
        loginNote:         varchar('login_note', { length: 300 }).notNull().default(''),
        // The demo gate (demo-access.md D2): independent of the two gates above,
        // off by default. The duration and caps apply to demos started after a change (D7).
        demoEnabled:          boolean('demo_enabled').notNull().default(false),
        demoDurationMinutes:  integer('demo_duration_minutes').notNull().default(15),
        demoMaxWords:         integer('demo_max_words').notNull().default(30),
        demoMaxTags:          integer('demo_max_tags').notNull().default(5),
        // The most demos that may be live at one time (not expired). Bounds load and storage
        // against many visitors or many IPs; slots free up as demos end.
        demoMaxLive:          integer('demo_max_live').notNull().default(200),
        // The first-login onboarding (onboarding.md D26): off by default. New accounts are marked
        // `pending` either way; the app opens /onboarding and the routes work only while this is on.
        onboardingEnabled:    boolean('onboarding_enabled').notNull().default(false),
        // The Turnstile captcha on demo start, registration and password reset (captcha.md C2): off by default.
        captchaEnabled:       boolean('captcha_enabled').notNull().default(false),
        updatedAt:        timestamp('updated_at').defaultNow().notNull(),
        updatedByStaffId:  uuid('updated_by_staff_id').references(() => staffAccounts.id, { onDelete: 'set null' }),
    },
    () => [
        check('access_settings_single_row', sql`id = 1`),
        check('access_settings_registration_mode_check', sql`registration_mode IN ('open', 'closed', 'limited')`),
        check('access_settings_login_mode_check', sql`login_mode IN ('open', 'closed', 'limited')`),
        // The upper bounds stop a typo from making long-lived or large anonymous accounts.
        check('access_settings_demo_duration_check', sql`demo_duration_minutes BETWEEN 1 AND 1440`),
        check('access_settings_demo_max_words_check', sql`demo_max_words BETWEEN 0 AND 500`),
        check('access_settings_demo_max_tags_check', sql`demo_max_tags BETWEEN 0 AND 50`),
        check('access_settings_demo_max_live_check', sql`demo_max_live BETWEEN 1 AND 1000`),
    ],
);

// Emails allowed to register while registration is 'limited'. Stored lowercase
// (unique = case-insensitive). The row is deleted when that person registers.
export const registrationInvites = pgTable('registration_invites', {
    id:               uuid('id').primaryKey().defaultRandom(),
    email:            varchar('email', { length: 255 }).notNull().unique(),
    createdAt:        timestamp('created_at').defaultNow().notNull(),
    createdByStaffId: uuid('created_by_staff_id').references(() => staffAccounts.id, { onDelete: 'set null' }),
});

// People who asked for access from the public /request page while a gate is limited or
// closed (.context/features/access-control.md). `kind` says which list the owner would add
// them to: 'registration' (invite list) or 'login' (allowed accounts). Stored lowercase.
// The row goes at approval, at removal, and when the person gets access by any other path.
export const accessRequests = pgTable(
    'access_requests',
    {
        id:        uuid('id').primaryKey().defaultRandom(),
        email:     varchar('email', { length: 255 }).notNull(),
        kind:      varchar('kind', { length: 20 }).notNull(),
        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex('access_requests_email_kind_unique').on(table.email, table.kind),
        check('access_requests_kind_check', sql`kind IN ('registration', 'login')`),
    ],
);

// ===========================================================================
// USERS
// Mapped from: backend/models/userModel.js
// ===========================================================================
export const users = pgTable('users', {
    id:             uuid('id').primaryKey().defaultRandom(),
    name:           varchar('name', { length: 255 }).notNull(),
    email:          varchar('email', { length: 255 }).notNull().unique(),
    username:       varchar('username', { length: 255 }).notNull().unique(),
    // Nullable since oauth-login-strategy.md Phase 1: a Google-only account
    // never sets a password hash. `loginUser` guards against NULL explicitly
    // (userController.ts) rather than letting bcrypt.compare see it.
    password:       varchar('password', { length: 255 }),
    // PostgreSQL native text[] array — mirrors the Mongoose [String] field
    languages:      text('languages').array().notNull().default([]),
    uiLanguage:     varchar('ui_language', { length: 50 }),
    // 'light' | 'dark' (validated in userController, like `uiLanguage`). NULL
    // means the user never chose one, so the client keeps following the OS
    // (.context/features/theme-and-language.md D1/D7).
    theme:          varchar('theme', { length: 10 }),
    nativeLanguage: varchar('native_language', { length: 50 }),
    // Pairs of the user's own languages that Practice never combines (.context/features/practice.md D8).
    // Each pair is two language labels, sorted, e.g. [["English","Spanish"]]. Validated in userController.
    masteredLanguagePairs: jsonb('mastered_language_pairs').$type<string[][]>().notNull().default([]),
    verified:       boolean('verified').default(false),
    // --- Admin dashboard, slice 1 (.context/features/admin.md §4) ---
    // Login capture. Country only (CF-IPCountry header) — IP addresses are
    // never stored. All NULL for accounts that have not logged in since this
    // column set was added.
    lastLoginAt:      timestamp('last_login_at'),
    lastLoginCountry: varchar('last_login_country', { length: 2 }),
    // Written by `protect`, at most once per hour per user.
    lastSeenAt:       timestamp('last_seen_at'),
    // Ban flag. Set by staff (slice 5); enforced by `protect` and both logins.
    bannedAt:         timestamp('banned_at'),
    banReason:        text('ban_reason'),
    // Soft delete (30-day grace, then a purge). The row stays, so the email
    // and username stay reserved.
    deletedAt:        timestamp('deleted_at'),
    deletedByStaffId: uuid('deleted_by_staff_id').references(() => staffAccounts.id, { onDelete: 'set null' }),
    // Carried in the JWT as `tv`. Raising it invalidates every older token.
    tokenVersion:     integer('token_version').notNull().default(0),
    // Terms acceptance, written by the server when the account is created
    // (lib/terms.ts). NULL for accounts that existed before the Terms page.
    termsAcceptedAt:  timestamp('terms_accepted_at'),
    termsVersion:     varchar('terms_version', { length: 16 }),
    // --- Demo access (.context/features/demo.md) ---
    // `isDemo` with `demoExpiresAt` NULL is the template (the clone source; it
    // never signs in and is never purged). With `demoExpiresAt` set, the row is
    // a live demo session: `protect` refuses it after that instant and the
    // nightly purge deletes it. The two limits are absolute caps (seed + the
    // configured maximum), frozen when the demo starts. All NULL for normal users.
    isDemo:           boolean('is_demo').notNull().default(false),
    demoExpiresAt:    timestamp('demo_expires_at'),
    demoWordLimit:    integer('demo_word_limit'),
    demoTagLimit:     integer('demo_tag_limit'),
    // --- First-login onboarding (.context/features/onboarding.md, D21) ---
    // 'pending' for accounts created since the feature (email and Google signup): the app opens
    // /onboarding. 'done' / 'skipped' afterwards. NULL (older, demo and template accounts): never shown.
    onboardingStatus: varchar('onboarding_status', { length: 16 }),
    ...timestamps,
}, (table) => [
    // Serves the count of live demos and the purge. Normal users are not in it.
    index('users_demo_expires_idx').on(table.demoExpiresAt).where(sql`${table.isDemo}`),
    check('users_onboarding_status_check', sql`onboarding_status IN ('pending', 'done', 'skipped')`),
]);

// ---------------------------------------------------------------------------
// USER_BADGES
// Account badges such as 'official' (.context/features/admin.md). Only
// staff grant them (admin API, permission `badge.manage`); no learner route
// writes this table. A revoke sets `revokedAt` and keeps the row. The partial
// unique index allows many revoked rows of one type per user, but only one
// active row. Not to be confused with `users.verified` (email verification).
// ---------------------------------------------------------------------------
export const userBadges = pgTable(
    'user_badges',
    {
        id:        uuid('id').primaryKey().defaultRandom(),
        userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        // 'official' for now — the allowed types live in lib/badges.ts, so a
        // new type needs no migration.
        type:      varchar('type', { length: 32 }).notNull(),
        grantedAt: timestamp('granted_at').defaultNow().notNull(),
        // NULL = the badge is active.
        revokedAt: timestamp('revoked_at'),
        // Staff are never deleted, so this FK stays valid.
        grantedBy: uuid('granted_by').notNull().references(() => staffAccounts.id, { onDelete: 'restrict' }),
    },
    (table) => [
        uniqueIndex('user_badges_active_unique')
            .on(table.userId, table.type)
            .where(sql`${table.revokedAt} IS NULL`),
    ],
);

// ---------------------------------------------------------------------------
// DEMO_STARTS
// One row per demo start (demo-access.md D19, D20): the source of the demo
// usage statistics in the admin Demo tab. The nightly purge deletes expired
// demo users, so this table keeps what the statistics need: the seed counts
// and limits (written at the start) and the final counts (written by the purge
// just before it deletes the user; `closedAt` set). `userId` becomes NULL when
// the user row goes. No IP and no other personal data.
// ---------------------------------------------------------------------------
export const demoStarts = pgTable(
    'demo_starts',
    {
        id:                    uuid('id').primaryKey().defaultRandom(),
        userId:                uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
        startedAt:             timestamp('started_at').notNull(),
        expiresAt:             timestamp('expires_at').notNull(),
        uiLanguage:            varchar('ui_language', { length: 50 }).notNull(),
        languages:             text('languages').array().notNull(),
        // What the copy of the template added, and the frozen caps (seed + maximum).
        seedWords:             integer('seed_words').notNull(),
        seedTags:              integer('seed_tags').notNull(),
        seedConfigs:           integer('seed_configs').notNull(),
        wordLimit:             integer('word_limit').notNull(),
        tagLimit:              integer('tag_limit').notNull(),
        // The final counts, written by the purge. NULL while the demo user exists.
        wordsAdded:            integer('words_added'),
        tagsAdded:             integer('tags_added'),
        configsAdded:          integer('configs_added'),
        translationsPractised: integer('translations_practised'),
        closedAt:              timestamp('closed_at'),
    },
    (table) => [
        index('demo_starts_started_idx').on(table.startedAt),
        index('demo_starts_user_idx').on(table.userId),
    ],
);

// ---------------------------------------------------------------------------
// DEMO_REFUSALS
// Refused demo starts, counted per UTC day and refusal code (demo-access.md
// D20): one row per (day, code), not one per request, so a flood of refused
// requests cannot fill the table (Review log S3-4).
// ---------------------------------------------------------------------------
export const demoRefusals = pgTable(
    'demo_refusals',
    {
        // A plain 'YYYY-MM-DD' string (UTC), like `user_activity_days.day`.
        day:   date('day', { mode: 'string' }).notNull(),
        code:  varchar('code', { length: 32 }).notNull(),
        count: integer('count').notNull().default(0),
    },
    (table) => [primaryKey({ columns: [table.day, table.code] })],
);

// ---------------------------------------------------------------------------
// LOGIN_EVENTS
// One row per successful login: the login history shown on the admin user
// page. Country only, never an IP. Rows older than 90 days are deleted by the
// nightly purge job (admin-dashboard.md slice 5).
// ---------------------------------------------------------------------------
export const loginEvents = pgTable(
    'login_events',
    {
        id:        uuid('id').primaryKey().defaultRandom(),
        userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        // 'password' | 'google'
        method:    varchar('method', { length: 16 }).notNull(),
        country:   varchar('country', { length: 2 }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [index('login_events_user_created_idx').on(table.userId, table.createdAt)],
);

// Accounts allowed to sign in while login is 'limited'. Holds USER ids, not emails, so
// it survives an email change; the row goes when the account is purged. Adding by
// email looks the account up first.
export const loginAllowedUsers = pgTable('login_allowed_users', {
    userId:           uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    addedAt:          timestamp('added_at').defaultNow().notNull(),
    addedByStaffId:   uuid('added_by_staff_id').references(() => staffAccounts.id, { onDelete: 'set null' }),
});

// ---------------------------------------------------------------------------
// WORDS
// Mapped from: backend/models/wordModel.js
// Translations & cases are extracted into their own tables (normalized).
// ---------------------------------------------------------------------------
export const words = pgTable(
    'words',
    {
        id:                uuid('id').primaryKey().defaultRandom(),
        userId:            uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        partOfSpeech:      varchar('part_of_speech', { length: 100 }).notNull(),
        clue:              text('clue'),
        isCloned:          boolean('is_cloned').notNull().default(false),
        // If this word was cloned from another user's word, store the original creator
        originalCreatorId: uuid('original_creator_id').references(() => users.id, { onDelete: 'set null' }),
        // The specific word row this one was cloned from (tag clone —
        // .context/features/tags.md D11), for display/auditing. Distinct from
        // `originalCreatorId`, which names a *user*, not a word: a word can
        // be re-cloned (clone-of-a-clone), so this always points one hop
        // back, not to some ultimate origin. `set null` rather than cascade
        // — deleting the source word must not delete every clone of it.
        sourceWordId:      uuid('source_word_id').references((): AnyPgColumn => words.id, { onDelete: 'set null' }),
        // The meaning key: which dictionary sense the word is
        // (.context/features/autocomplete.md §6; services/dictionary/meaning.ts).
        // The key is (partOfSpeech, meaningLemma, meaningSense): the English entry word and the
        // Wiktionary sense label (may be ''). The two orders are position hints only, never part of
        // the key: a lexicon rebuild can change them. No key: lemma, sense and status are all null.
        meaningLemma:      text('meaning_lemma'),
        meaningSense:      text('meaning_sense'),
        meaningEntryOrder: integer('meaning_entry_order'),
        meaningSenseOrder: integer('meaning_sense_order'),
        meaningStatus:     varchar('meaning_status', { length: 16 }),
        // "Do not ask again": an edit never changes or questions the key.
        meaningLocked:     boolean('meaning_locked').notNull().default(false),
        ...timestamps,
    },
    // Backs the keyset-pagination ORDER BY (created_at DESC, id DESC) used by
    // getWordsSimplified (Phase 3 Slice 5).
    (table) => [
        index('words_created_at_id_idx').on(table.createdAt, table.id),
        index('words_meaning_idx').on(table.userId, table.partOfSpeech, table.meaningLemma, table.meaningSense),
        // The clones of a word: the hiding rule reads them, a merge repoints them, and a word
        // delete sets them to null (.context/features/word-intake.md, O-2).
        index('words_source_word_id_idx').on(table.sourceWordId),
        check('words_meaning_status_check', sql`meaning_status IN ('chosen', 'inferred', 'inferred_tie')`),
        check(
            'words_meaning_key_check',
            sql`(meaning_lemma IS NULL) = (meaning_status IS NULL) AND (meaning_lemma IS NULL) = (meaning_sense IS NULL)`,
        ),
    ],
);

// ---------------------------------------------------------------------------
// TRANSLATIONS
// Mapped from: wordModel.js → translations[].language
// One word can have many translations (one per language).
// ---------------------------------------------------------------------------
export const translations = pgTable(
    'translations',
    {
        id:       uuid('id').primaryKey().defaultRandom(),
        wordId:   uuid('word_id').notNull().references(() => words.id, { onDelete: 'cascade' }),
        language: varchar('language', { length: 50 }).notNull(),
        ...timestamps,
    },
    (table) => [
        // The translations of a word: every word read, the word matcher, a merge and the cascade
        // of a word delete (.context/features/word-intake.md, DM-7).
        index('translations_word_id_idx').on(table.wordId),
    ],
);

// ---------------------------------------------------------------------------
// TRANSLATION_CASES
// Mapped from: wordModel.js → translations[].cases[]
// Each translation has one or more grammatical cases (e.g. nominative, genitive).
// ---------------------------------------------------------------------------
export const translationCases = pgTable(
    'translation_cases',
    {
        id:            uuid('id').primaryKey().defaultRandom(),
        translationId: uuid('translation_id').notNull().references(() => translations.id, { onDelete: 'cascade' }),
        caseName:      varchar('case_name', { length: 100 }).notNull(),
        word:          varchar('word', { length: 500 }).notNull(),
    },
    (table) => [
        // The cases of a translation: every word read and the cascade of a translation delete.
        index('translation_cases_translation_id_idx').on(table.translationId),
        // The candidate query of the word matcher: "which stored base forms have this search key"
        // (.context/features/word-intake.md, DM-7 and O-1).
        index('translation_cases_search_key_idx').on(table.caseName, searchKeySql(table.word)),
    ],
);

// ---------------------------------------------------------------------------
// TAGS
// Mapped from: backend/models/tagModel.js
// ---------------------------------------------------------------------------
export const tags = pgTable(
    'tags',
    {
        id:          uuid('id').primaryKey().defaultRandom(),
        authorId:    uuid('author_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        label:       varchar('label', { length: 255 }).notNull(),
        description: text('description'),
        // 'Public' | 'Private' | 'Friends-Only' — typed enum (study §8.3).
        visibility:  tagVisibilityEnum('visibility').notNull(),
        // The tag this one was cloned from (.context/features/tags.md D11), for
        // display ("Cloned from X by Y") and auditing. `set null` — deleting
        // the source tag must not delete every clone of it.
        sourceTagId: uuid('source_tag_id').references((): AnyPgColumn => tags.id, { onDelete: 'set null' }),
        ...timestamps,
    },
    (table) => [
        // Backs `GET /api/tags`'s `scope=owned` filter and the ownership
        // checks throughout tagController (.context/features/tags.md — missing before).
        index('tags_author_id_idx').on(table.authorId),
        // A user's tag labels are unique, case-insensitively (D13). Create/
        // rename maps this constraint's 23505 to a 409 with a clear message
        // (Slice 2); a clone whose label collides gets a numeric suffix
        // before insert (Slice 3), so this should never actually fire for a
        // clone in normal operation, only for a racing double-submit.
        uniqueIndex('tags_author_label_unique').on(table.authorId, sql`lower(${table.label})`),
    ],
);

// ---------------------------------------------------------------------------
// TAG_WORDS  (junction table: many-to-many between tags and words)
// Mapped from: backend/models/intermediary/tagWordModel.js
// ---------------------------------------------------------------------------
export const tagWords = pgTable(
    'tag_words',
    {
        tagId:     uuid('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
        wordId:    uuid('word_id').notNull().references(() => words.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [
        // Composite primary key enforces uniqueness (replaces the Mongoose unique index)
        primaryKey({ columns: [table.tagId, table.wordId] }),
        // The PK above only serves lookups by `tag_id` first. `removeTagsFromWords`
        // and the per-word tags list both look up by `word_id` alone
        // (.context/features/tags.md — missing before).
        index('tag_words_word_id_idx').on(table.wordId),
    ],
);

// ---------------------------------------------------------------------------
// USER_FOLLOWING_TAGS  (junction table: many-to-many between users and tags)
// Mapped from: backend/models/intermediary/userFollowingTagModel.js
// ---------------------------------------------------------------------------
export const userFollowingTags = pgTable(
    'user_following_tags',
    {
        tagId:          uuid('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
        followerUserId: uuid('follower_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        createdAt:      timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [
        // Composite primary key enforces uniqueness (replaces the Mongoose unique index)
        primaryKey({ columns: [table.tagId, table.followerUserId] }),
        // The PK above only serves lookups by `tag_id` first. Resolving "which
        // tags does this user follow" (every followed-word/followed-tag query)
        // looks up by `follower_user_id` alone (.context/features/tags.md — missing before).
        index('user_following_tags_follower_user_id_idx').on(table.followerUserId),
    ],
);

// ---------------------------------------------------------------------------
// FOLLOWED_WORD_REVEALS
// "Show anyway": a followed word that matches an own word is hidden
// (services/words/hiding.ts); a row here lets this user see it again. It affects only the match
// rule, not the copy rule. Unfollow removes the user's rows for the words of the tag
// (services/words/reveals.ts; .context/features/word-intake.md, FC-9 and FC-24).
// ---------------------------------------------------------------------------
export const followedWordReveals = pgTable(
    'followed_word_reveals',
    {
        userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        wordId:    uuid('word_id').notNull().references(() => words.id, { onDelete: 'cascade' }),
        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.userId, table.wordId] }),
        // A word delete cascades into this table: the primary key starts with `user_id`.
        index('followed_word_reveals_word_id_idx').on(table.wordId),
    ],
);

// ---------------------------------------------------------------------------
// MERGE_QUEUE (not used by any code: it stays for one release, so that a rollback is safe)
// It held the pairs of the removed merge queue (.context/features/word-intake.md, FC-30). Its removal is
// .context/backlog/deferred-ideas.md, I-26.
// ---------------------------------------------------------------------------
export const mergeQueue = pgTable(
    'merge_queue',
    {
        id:          uuid('id').primaryKey().defaultRandom(),
        userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        wordId:      uuid('word_id').notNull().references(() => words.id, { onDelete: 'cascade' }),
        otherWordId: uuid('other_word_id').notNull().references(() => words.id, { onDelete: 'cascade' }),
        // The new tag of the clone; null when the clone kept no tag, or when that tag is deleted.
        sourceTagId: uuid('source_tag_id').references(() => tags.id, { onDelete: 'set null' }),
        createdAt:   timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [
        // A new copy is in one pair only.
        uniqueIndex('merge_queue_word_id_idx').on(table.wordId),
        // A word delete cascades into this table.
        index('merge_queue_other_word_id_idx').on(table.otherWordId),
        index('merge_queue_user_id_source_tag_id_idx').on(table.userId, table.sourceTagId),
    ],
);

// ---------------------------------------------------------------------------
// TAG_SHARES
// Redesigned (study §8.3): the tag-share lifecycle is an explicit table, not a
// notification-as-carrier. `senderId` shares `tagId` with `recipientId`;
// accept clones the tag + words + translations + cases server-side.
// One outstanding share per (tag, recipient): partial UNIQUE WHERE pending.
// ---------------------------------------------------------------------------
export const tagShares = pgTable(
    'tag_shares',
    {
        id:          uuid('id').primaryKey().defaultRandom(),
        tagId:       uuid('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
        senderId:    uuid('sender_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        recipientId: uuid('recipient_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        status:      tagShareStatusEnum('status').notNull(),
        ...timestamps,
    },
    (table) => [
        uniqueIndex('tag_shares_pending_unique')
            .on(table.tagId, table.recipientId)
            .where(sql`${table.status} = 'pending'`),
    ],
);

// ---------------------------------------------------------------------------
// FRIENDSHIPS
// Redesigned (study §8.2): a directed relationship with an explicit requester
// and addressee, a NOT NULL status enum, and database-enforced uniqueness.
//   - One outstanding request per direction: partial UNIQUE (requester, addressee)
//     WHERE status = 'pending'.
//   - One friendship per unordered pair: expression UNIQUE (LEAST, GREATEST)
//     WHERE status = 'accepted'.
// `declined` / `cancelled` rows are kept for history and are not uniqueness-
// constrained; re-requesting after decline/cancel inserts a fresh row.
// ---------------------------------------------------------------------------
export const friendships = pgTable(
    'friendships',
    {
        id:          uuid('id').primaryKey().defaultRandom(),
        requesterId: uuid('requester_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        addresseeId: uuid('addressee_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        status:      friendshipStatusEnum('status').notNull(),
        ...timestamps,
    },
    (table) => [
        uniqueIndex('friendships_pending_unique')
            .on(table.requesterId, table.addresseeId)
            .where(sql`${table.status} = 'pending'`),
        uniqueIndex('friendships_accepted_unique')
            .on(
                sql`least(${table.requesterId}, ${table.addresseeId})`,
                sql`greatest(${table.requesterId}, ${table.addresseeId})`,
            )
            .where(sql`${table.status} = 'accepted'`),
    ],
);

// ---------------------------------------------------------------------------
// NOTIFICATIONS
// Mapped from: backend/models/notificationModel.js
// The 'content' field uses jsonb to store arbitrary payload (Mixed in Mongoose).
// ---------------------------------------------------------------------------
export const notifications = pgTable('notifications', {
    id:        uuid('id').primaryKey().defaultRandom(),
    userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    variant:   varchar('variant', { length: 100 }).notNull(),
    dismissed: boolean('dismissed').notNull().default(false),
    // Flexible JSONB payload — structure varies by variant (e.g. friend requests, tag invites)
    content:   jsonb('content'),
    ...timestamps,
});

// ---------------------------------------------------------------------------
// TOKENS
// Mapped from: backend/models/tokenModel.js
// Used for email verification. Verification links never expire (a deliberate
// product decision, 2026-09-22) — no TTL is enforced anywhere against
// `createdAt`, and `userId` stays UNIQUE (one outstanding token per user).
// ---------------------------------------------------------------------------
export const tokens = pgTable('tokens', {
    id:        uuid('id').primaryKey().defaultRandom(),
    userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }).unique(),
    token:     varchar('token', { length: 512 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// PASSWORD_RESET_TOKENS
// Replaces the old `users.password_tokens` text[] column (2026-09-22): reset
// links now expire 30 minutes after `createdAt` and are single-use, enforced
// by `updatePassword` checking `usedAt IS NULL` + the age window. Unlike
// `tokens.userId`, `userId` here is NOT unique — a user may have several
// outstanding reset requests at once (e.g. one per device); a successful
// reset invalidates all of a user's other outstanding rows, not just the one
// used.
// ---------------------------------------------------------------------------
export const passwordResetTokens = pgTable('password_reset_tokens', {
    id:        uuid('id').primaryKey().defaultRandom(),
    userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    token:     varchar('token', { length: 512 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    usedAt:    timestamp('used_at'),
});

// ---------------------------------------------------------------------------
// OAUTH_IDENTITIES
// New in Phase 1 (.context/features/oauth-login-strategy.md) — one row per linked
// external sign-in provider per user, supporting password + OAuth
// simultaneously rather than one method per account. Empty until Phase 2
// starts inserting rows. `provider` stays a plain varchar rather than a typed
// enum with one value ('google' today) — negligible cost, and what would let
// a future provider be added without another migration, should one ever be
// wanted. **Identity lookup is always by `(provider, providerUserId)`, never
// by email** — a provider's email can change; its `sub` cannot.
// ---------------------------------------------------------------------------
export const oauthIdentities = pgTable(
    'oauth_identities',
    {
        id:             uuid('id').primaryKey().defaultRandom(),
        userId:         uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        provider:       varchar('provider', { length: 32 }).notNull(),
        providerUserId: varchar('provider_user_id', { length: 255 }).notNull(),
        // Audit trail only — never used for lookup (see above).
        emailAtLink:    varchar('email_at_link', { length: 255 }).notNull(),
        ...timestamps,
    },
    (table) => [
        uniqueIndex('oauth_identities_provider_sub_unique').on(table.provider, table.providerUserId),
        index('oauth_identities_user_id_idx').on(table.userId),
    ],
);

// ---------------------------------------------------------------------------
// EXERCISE_PERFORMANCES
// Mapped from: backend/models/exercisePerformanceModel.js
// Tracks per-user, per-translation performance metrics.
// statsByCase[] is extracted into exercise_performance_cases (normalized).
// ---------------------------------------------------------------------------
export const exercisePerformances = pgTable(
    'exercise_performances',
    {
        id:                           uuid('id').primaryKey().defaultRandom(),
        userId:                       uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        wordId:                       uuid('word_id').notNull().references(() => words.id, { onDelete: 'cascade' }),
        translationId:                uuid('translation_id').notNull().references(() => translations.id, { onDelete: 'cascade' }),
        // 'Mastered' | 'Revise'
        performanceModifier:          varchar('performance_modifier', { length: 50 }),
        // Counts correct answers since the user last marked as 'Revise'
        reviseCounter:                integer('revise_counter'),
        // Averaged, time-decayed knowledge score across all cases
        averageTranslationKnowledge:  real('average_translation_knowledge'),
        lastDateModifiedTranslation:  timestamp('last_date_modified_translation'),
        translationLanguage:          varchar('translation_language', { length: 50 }),
        ...timestamps,
    },
    (table) => [
        // Mirrors the MongoDB compound index on { user, word }
        index('ep_user_word_idx').on(table.userId, table.wordId),
        // One performance row per (user, translation) — phase-5-practice.md defect 8.
        uniqueIndex('ep_user_translation_unique').on(table.userId, table.translationId),
        // The history of a translation, for all users: a merge moves it, and a translation delete
        // cascades into it (.context/features/word-intake.md, O-2).
        index('ep_translation_idx').on(table.translationId),
        check('ep_modifier_check', sql`${table.performanceModifier} IN ('Mastered', 'Revise')`),
    ],
);

// ---------------------------------------------------------------------------
// EXERCISE_PERFORMANCE_CASES
// Mapped from: exercisePerformanceModel.js → statsByCase[]
// Each case (nominative, genitive, etc.) for a given exercise performance entry.
// ---------------------------------------------------------------------------
export const exercisePerformanceCases = pgTable(
    'exercise_performance_cases',
    {
        id:                   uuid('id').primaryKey().defaultRandom(),
        exercisePerformanceId: uuid('exercise_performance_id').notNull().references(() => exercisePerformances.id, { onDelete: 'cascade' }),
        caseName:             varchar('case_name', { length: 100 }).notNull(),
        // PostgreSQL native boolean[] array — mirrors the Mongoose [Boolean] field
        record:               boolean('record').array().notNull().default([]),
        lastDate:             timestamp('last_date'),
        knowledge:            real('knowledge'),
    },
    (table) => [
        // One case stat per (performance, case) — phase-5-practice.md defect 8.
        uniqueIndex('epc_performance_case_unique').on(table.exercisePerformanceId, table.caseName),
    ],
);

// ---------------------------------------------------------------------------
// PRACTICE_CONFIGS
// Phase 5.5 (phase-5-5-saved-practice.md §4): a named set of practice settings,
// with or without pre-selected words. Private to its owner.
// `word_ids` has no FK on purpose (D8): words can be deleted later, and the
// list endpoint reports how many saved words are no longer visible.
// ---------------------------------------------------------------------------
export const practiceConfigs = pgTable(
    'practice_configs',
    {
        id:          uuid('id').primaryKey().defaultRandom(),
        userId:      uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        name:        varchar('name', { length: 60 }).notNull(),
        description: varchar('description', { length: 200 }),
        // The validated settings, including the client-only `strictnessTI`.
        params:      jsonb('params').notNull(),
        // NULL = no pre-selected words.
        wordIds:     uuid('word_ids').array(),
        // NULL = the words were not chosen by tag. Not foreign keys: a tag can be deleted later,
        // and the client then drops it (the words stay in `word_ids`).
        tagIds:      uuid('tag_ids').array(),
        ...timestamps,
    },
    (table) => [
        // Names are unique per user, ignoring letter case (D6).
        uniqueIndex('pc_user_name_unique').on(table.userId, sql`lower(${table.name})`),
    ],
);

// ---------------------------------------------------------------------------
// PRACTICE_SESSIONS
// Phase 5.5 (phase-5-5-saved-practice.md §4): an unfinished practice session the
// user chose to keep. `snapshot` is the client's whole session (resume must show
// the same exercises); `summary` is built by the server from it, so the list
// stays light and never trusts a client-written summary. Private to its owner.
// At most 10 per user and 7 days of life: both enforced in the service.
// ---------------------------------------------------------------------------
export const practiceSessions = pgTable(
    'practice_sessions',
    {
        id:        uuid('id').primaryKey().defaultRandom(),
        userId:    uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        snapshot:  jsonb('snapshot').notNull(),
        summary:   jsonb('summary').notNull(),
        expiresAt: timestamp('expires_at').notNull(),
        ...timestamps,
    },
    (table) => [
        index('ps_user_updated_idx').on(table.userId, table.updatedAt),
    ],
);

// ===========================================================================
// RELATIONS
// Drizzle's relational API — used by the Drizzle query builder (db.query.*)
// ===========================================================================

export const usersRelations = relations(users, ({ many }) => ({
    words:              many(words),
    tags:               many(tags),
    userFollowingTags:  many(userFollowingTags),
    friendshipsAsRequester: many(friendships, { relationName: 'requester' }),
    friendshipsAsAddressee: many(friendships, { relationName: 'addressee' }),
    tagSharesSent:      many(tagShares, { relationName: 'sender' }),
    tagSharesReceived:  many(tagShares, { relationName: 'recipient' }),
    notifications:      many(notifications),
    tokens:             many(tokens),
    passwordResetTokens: many(passwordResetTokens),
    oauthIdentities:    many(oauthIdentities),
    exercisePerformances: many(exercisePerformances),
}));

export const wordsRelations = relations(words, ({ one, many }) => ({
    user:        one(users, { fields: [words.userId], references: [users.id] }),
    originalCreator: one(users, { fields: [words.originalCreatorId], references: [users.id] }),
    sourceWord:  one(words, { fields: [words.sourceWordId], references: [words.id], relationName: 'wordClone' }),
    clones:      many(words, { relationName: 'wordClone' }),
    translations: many(translations),
    tagWords:    many(tagWords),
    exercisePerformances: many(exercisePerformances),
}));

export const translationsRelations = relations(translations, ({ one, many }) => ({
    word:   one(words, { fields: [translations.wordId], references: [words.id] }),
    cases:  many(translationCases),
    exercisePerformances: many(exercisePerformances),
}));

export const translationCasesRelations = relations(translationCases, ({ one }) => ({
    translation: one(translations, { fields: [translationCases.translationId], references: [translations.id] }),
}));

export const tagsRelations = relations(tags, ({ one, many }) => ({
    author:            one(users, { fields: [tags.authorId], references: [users.id] }),
    sourceTag:         one(tags, { fields: [tags.sourceTagId], references: [tags.id], relationName: 'tagClone' }),
    clones:            many(tags, { relationName: 'tagClone' }),
    tagWords:          many(tagWords),
    userFollowingTags: many(userFollowingTags),
    tagShares:         many(tagShares),
}));

export const tagWordsRelations = relations(tagWords, ({ one }) => ({
    tag:  one(tags,  { fields: [tagWords.tagId],  references: [tags.id] }),
    word: one(words, { fields: [tagWords.wordId], references: [words.id] }),
}));

export const userFollowingTagsRelations = relations(userFollowingTags, ({ one }) => ({
    tag:          one(tags,  { fields: [userFollowingTags.tagId],          references: [tags.id] }),
    followerUser: one(users, { fields: [userFollowingTags.followerUserId], references: [users.id] }),
}));

export const friendshipsRelations = relations(friendships, ({ one }) => ({
    requester: one(users, { fields: [friendships.requesterId], references: [users.id], relationName: 'requester' }),
    addressee: one(users, { fields: [friendships.addresseeId], references: [users.id], relationName: 'addressee' }),
}));

export const tagSharesRelations = relations(tagShares, ({ one }) => ({
    tag:       one(tags,  { fields: [tagShares.tagId],       references: [tags.id] }),
    sender:    one(users, { fields: [tagShares.senderId],    references: [users.id], relationName: 'sender' }),
    recipient: one(users, { fields: [tagShares.recipientId], references: [users.id], relationName: 'recipient' }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
    user: one(users, { fields: [notifications.userId], references: [users.id] }),
}));

export const tokensRelations = relations(tokens, ({ one }) => ({
    user: one(users, { fields: [tokens.userId], references: [users.id] }),
}));

export const passwordResetTokensRelations = relations(passwordResetTokens, ({ one }) => ({
    user: one(users, { fields: [passwordResetTokens.userId], references: [users.id] }),
}));

export const oauthIdentitiesRelations = relations(oauthIdentities, ({ one }) => ({
    user: one(users, { fields: [oauthIdentities.userId], references: [users.id] }),
}));

export const exercisePerformancesRelations = relations(exercisePerformances, ({ one, many }) => ({
    user:        one(users,        { fields: [exercisePerformances.userId],        references: [users.id] }),
    word:        one(words,        { fields: [exercisePerformances.wordId],        references: [words.id] }),
    translation: one(translations, { fields: [exercisePerformances.translationId], references: [translations.id] }),
    cases:       many(exercisePerformanceCases),
}));

export const exercisePerformanceCasesRelations = relations(exercisePerformanceCases, ({ one }) => ({
    exercisePerformance: one(exercisePerformances, {
        fields: [exercisePerformanceCases.exercisePerformanceId],
        references: [exercisePerformances.id],
    }),
}));

// ---------------------------------------------------------------------------
// OPS_EVENTS
// Facts about the deployment that only the VPS scripts know: one row for each
// nightly backup and each weekly restore test (deploy/scripts/record-event.sh
// writes them as the DB superuser, after the run). The admin health page reads
// the newest row of each kind. Only production is backed up, so staging has none.
// ---------------------------------------------------------------------------
export const opsEvents = pgTable(
    'ops_events',
    {
        id:        uuid('id').primaryKey().defaultRandom(),
        // 'backup' | 'restore_test'
        kind:      varchar('kind', { length: 32 }).notNull(),
        ok:        boolean('ok').notNull(),
        // A short human-readable line: the dump file name, or why the run failed.
        detail:    text('detail'),
        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (table) => [index('ops_events_kind_created_idx').on(table.kind, table.createdAt)],
);

// ---------------------------------------------------------------------------
// USER_ACTIVITY_DAYS
// One row for each user for each UTC day on which they used the app (admin
// dashboard, slice 9). `users.last_seen_at` holds only the LAST time, so it
// cannot answer "how many users were active on 12 September?". This table can.
// `protect` writes the row at the first request of each day (on conflict, it
// does nothing). History starts on the day this table was deployed. The nightly
// purge deletes rows older than 400 days; a purged account's rows cascade away.
// ---------------------------------------------------------------------------
export const userActivityDays = pgTable(
    'user_activity_days',
    {
        userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
        // A plain 'YYYY-MM-DD' string (UTC), not a JS Date: a day has no time zone to get wrong.
        day:    date('day', { mode: 'string' }).notNull(),
    },
    (table) => [
        primaryKey({ columns: [table.userId, table.day] }),
        // Backs "who was active in this range of days".
        index('user_activity_days_day_idx').on(table.day),
    ],
);

// ---------------------------------------------------------------------------
// LEXEMES
// The autocomplete dictionary (autocomplete-data-source-strategy.md, Slice B;
// decisions D11–D14). One row per lemma entry of one source, with every app
// case value in `forms` ({ caseName: word }). Reference data, not user data:
// it is rebuilt from a versioned file by `scripts/lexicon/load.js`, the nightly
// backup skips its rows, and nothing references it.
// Homographs are separate rows (German "See" is der and die), so
// (language, part_of_speech, search_key) is NOT unique.
// ---------------------------------------------------------------------------
export const lexemes = pgTable(
    'lexemes',
    {
        id:            uuid('id').primaryKey().defaultRandom(),
        // The app's own values (Lang / PartOfSpeech in frontend/src/ts/enums.ts): 'German', 'Noun'.
        language:      varchar('language', { length: 16 }).notNull(),
        partOfSpeech:  varchar('part_of_speech', { length: 16 }).notNull(),
        lemma:         text('lemma').notNull(),
        // lib/lexicon/searchKey.ts — the lookup applies the same function to the query.
        searchKey:     text('search_key').notNull(),
        forms:         jsonb('forms').$type<Record<string, string>>().notNull(),
        // Rank in the source frequency list (1 = most common); NULL when the list does not have it.
        frequencyRank: integer('frequency_rank'),
        // Position among the source's entries for the same lemma and part of speech (0 = first =
        // Wiktionary's main sense). Breaks ties between homographs (decision D15).
        entryOrder:    integer('entry_order').notNull().default(0),
        // Where the row came from, under which licence (licence-study.md option C), and which version.
        source:        varchar('source', { length: 32 }).notNull(),
        licence:       varchar('licence', { length: 32 }).notNull(),
        sourceVersion: varchar('source_version', { length: 32 }).notNull(),
    },
    (table) => [
        // Backs the autocomplete lookup (one typed word: `=`) and the type-ahead list (a prefix:
        // `LIKE 'ta%'`, Slice E). `text_pattern_ops` compares characters, not the database
        // collation, so Postgres can use the index for a prefix. Equality still works.
        index('lexemes_lookup_idx').on(table.language, table.partOfSpeech, table.searchKey.op('text_pattern_ops')),
    ],
);

// ---------------------------------------------------------------------------
// LEXEME FORMS
// The reverse index of `lexemes.forms` (word intake step 4, decisions PT-11 and
// PT-12): one row for each different (language, form, base form, part of
// speech), so that "wrote" finds "write" in one indexed query. The base form is
// also a row of itself. Only the cases of lib/lexicon/formKeys.ts are indexed.
// Reference data like `lexemes`: filled by `scripts/lexicon/load.js` in the same
// transaction as the lexemes, and by migration `0040`; skipped by the nightly
// backup; no primary key, and nothing refers to it.
// ---------------------------------------------------------------------------
export const lexemeForms = pgTable(
    'lexeme_forms',
    {
        language:      varchar('language', { length: 16 }).notNull(),
        // The search key of the form (lib/lexicon/searchKey.ts).
        formKey:       text('form_key').notNull(),
        // The base form: `lexemes.lemma` and `lexemes.search_key`.
        lemma:         text('lemma').notNull(),
        lemmaKey:      text('lemma_key').notNull(),
        partOfSpeech:  varchar('part_of_speech', { length: 16 }).notNull(),
        // The best (lowest) rank of the lexemes with this lemma and part of speech.
        frequencyRank: integer('frequency_rank'),
        // Only LAST_CHOICE_CASES give this form: the base form goes after the others of the form.
        lastChoice:    boolean('last_choice').notNull().default(false),
    },
    (table) => [
        index('lexeme_forms_lookup_idx').on(table.language, table.formKey),
    ],
);

// ---------------------------------------------------------------------------
// Lexeme translations (autocomplete-data-source-strategy.md Slice F, decision D22).
// The `translations[]` of the English Wiktionary entries: one row per (English
// entry, sense, target word). English is the hub: a lookup from Spanish finds the
// English senses that list the Spanish word, then the other languages' words of
// those senses. Reference data like `lexemes`: rebuilt from a versioned file by
// `scripts/lexicon/load.js`, skipped by the nightly backup, referenced by nothing.
// ---------------------------------------------------------------------------
export const lexemeTranslations = pgTable(
    'lexeme_translations',
    {
        id:               uuid('id').primaryKey().defaultRandom(),
        // The English entry the row comes from: lemma, part of speech ('Noun', …) and its position
        // among the source's entries for that lemma and part of speech (0 = first).
        englishLemma:     text('english_lemma').notNull(),
        englishSearchKey: text('english_search_key').notNull(),
        partOfSpeech:     varchar('part_of_speech', { length: 16 }).notNull(),
        entryOrder:       integer('entry_order').notNull().default(0),
        // The sense, as Wiktionary labels its translation table ("body of water"), and its position
        // in the entry (0 = the first table = usually the main sense).
        sense:            text('sense').notNull(),
        senseOrder:       integer('sense_order').notNull(),
        // The translation: target language (the app's value, 'Spanish'), the word, its search key
        // (lib/lexicon/searchKey.ts), the noun gender as the form stores it (der/die/das, el/la/el/la;
        // NULL when not given or ambiguous), and Wiktionary's own tags (["masculine", "plural"]).
        language:         varchar('language', { length: 16 }).notNull(),
        word:             text('word').notNull(),
        // Position of the word among the sense's words in the same language (0 = listed first,
        // usually the most common: "run" → correr before apeonar). Step F2.
        wordOrder:        integer('word_order').notNull().default(0),
        searchKey:        text('search_key').notNull(),
        gender:           varchar('gender', { length: 8 }),
        tags:             jsonb('tags').$type<string[]>().notNull().default([]),
        // Wiktionary's register tags of the English sense (["slang"]), not of the target word; the
        // same for every row of one sense (`senseTagsByLabel`, lib/lexicon/translations.ts).
        senseTags:        jsonb('sense_tags').$type<string[]>().notNull().default([]),
        source:           varchar('source', { length: 32 }).notNull(),
        licence:          varchar('licence', { length: 32 }).notNull(),
        sourceVersion:    varchar('source_version', { length: 32 }).notNull(),
    },
    (table) => [
        // From English: every sense of an English word.
        index('lexeme_translations_english_idx').on(table.partOfSpeech, table.englishSearchKey),
        // From another language: the English senses that list the word (reverse lookup).
        index('lexeme_translations_word_idx').on(table.language, table.partOfSpeech, table.searchKey),
        // The sense type-ahead (Slice G, G1): a prefix of the typed word (`LIKE 'ba%'`). Same reason
        // as `lexemes_lookup_idx`: only `text_pattern_ops` can serve a prefix under the en_US collation.
        index('lexeme_translations_word_prefix_idx').on(table.language, table.searchKey.op('text_pattern_ops')),
        index('lexeme_translations_english_prefix_idx').on(table.englishSearchKey.op('text_pattern_ops')),
    ],
);

// ---------------------------------------------------------------------------
// Ekilex cache (Estonian data plan, slice B3a): one stored answer of the Ekilex
// API for each request path, with only the fields that the app reads
// (services/dictionary/ekiCache.ts). Dictionary data, no user data: skipped by
// the nightly backup, referenced by nothing, safe to empty at any time.
// ---------------------------------------------------------------------------
export const ekilexCache = pgTable('ekilex_cache', {
    // "<version of the stored shape>:<request path>".
    key:       text('key').primaryKey(),
    answer:    jsonb('answer').notNull(),
    fetchedAt: timestamp('fetched_at').notNull().defaultNow(),
});
