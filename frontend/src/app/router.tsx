/**
 * The code-based typed route tree (decision D1 — no file-based router plugin).
 *
 * Shape:
 *   root
 *   ├── _public     (pathless layout, no header)   → login, register, verify, reset,
 *   │                                                 demo, demo/ended
 *   ├── _protected  (pathless layout, AppShell)    → dashboard, addWord, word,
 *   │                                                 words, practice, account,
 *   │                                                 notifications, tag
 *   └── /onboarding (full screen, no shell)        → first-login onboarding (onboarding.md D27)
 *
 * `_protected.beforeLoad` is the single centralised auth gate (fixes the old
 * app's per-page guards and its four unguarded pages). Most leaves below it
 * were thin placeholders as of Slice 2 — the Phase-1 gate is literally
 * "visiting *any* protected route unauthenticated redirects", which needed
 * the routes to exist before their real pages did. `addWord` got its real
 * page in Phase 2 Slice 4, `word` in Slice 5; the rest still await later
 * slices/phases.
 */
import {
    createRootRoute,
    createRoute,
    createRouter,
    redirect,
    type RouterHistory,
} from '@tanstack/react-router';
import { authStore } from '@/stores/authStore';
import { isTokenExpired } from '@/lib/jwt';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { PublicLayout } from '@/routes/public-layout';
import { ProtectedLayout } from '@/routes/protected-layout';
import { NotFoundPage } from '@/routes/not-found';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { RegisterPage } from '@/features/auth/pages/RegisterPage';
import { VerifyEmailPage } from '@/features/auth/pages/VerifyEmailPage';
import { ResetPasswordPage } from '@/features/auth/pages/ResetPasswordPage';
import { RequestAccessPage } from '@/features/auth/pages/RequestAccessPage';
import { OAuthCallbackPage } from '@/features/auth/pages/OAuthCallbackPage';
import { DemoPage } from '@/features/demo/pages/DemoPage';
import { DemoEndedPage } from '@/features/demo/pages/DemoEndedPage';
import { mustOnboard } from '@/features/onboarding/gate';
import { OnboardingPage } from '@/features/onboarding/pages/OnboardingPage';
import { DashboardPage } from '@/features/metrics/pages/DashboardPage';
import { AccountPage } from '@/features/account/pages/AccountPage';
import { AddWordPage } from '@/features/words/pages/AddWordPage';
import { AddWordsPage } from '@/features/intake/pages/AddWordsPage';
import { WordPage } from '@/features/words/pages/WordPage';
import { MergePage } from '@/features/words/pages/MergePage';
import { MergeQueuePage } from '@/features/words/pages/MergeQueuePage';
import { PracticePage } from '@/features/practice/pages/PracticePage';
import { validatePracticeSearch } from '@/features/practice/search';
import { usePracticeSessionStore } from '@/features/practice/sessionStore';
import { ReviewPage } from '@/features/words/pages/ReviewPage';
import { validateReviewSearch } from '@/features/words/review/search';
import { TagsPage } from '@/features/tags/pages/TagsPage';
import { CloneReviewPage } from '@/features/tags/pages/CloneReviewPage';
import { TagViewPage } from '@/features/tags/pages/TagViewPage';
import { validateTagSearch } from '@/features/tags/search';
import { isAuthorBadgeType, type AuthorBadgeType, type TagScope } from '@/features/tags/types';

const SCOPE_VALUES = new Set<string>(['all', 'owned', 'followed', 'discover'] satisfies TagScope[]);

/** `staticData.wide` opts a leaf route into `AppShell`'s wider `max-w-7xl` container — the word
 * compose/edit/detail pages need it for the verb tense-column grid. Read by `ProtectedLayout`. */
declare module '@tanstack/react-router' {
    interface StaticDataRouteOption {
        wide?: boolean;
        /** The page renders its own `SidebarLayout`: `AppShell` gives it the full window width. */
        sidebar?: boolean;
    }
}

/** Temporary leaf for routes whose real page lands in a later slice. */
function Placeholder({ title, note }: { title: string; note?: string }) {
    return (
        <div className="flex flex-col gap-2">
            <h1 className="h1">{title}</h1>
            <p className="meta">{note ?? 'Placeholder — built in a later slice.'}</p>
        </div>
    );
}

const rootRoute = createRootRoute();

/**
 * Guard for the sign-in screens (login, register, request access): someone with a valid session
 * has no use for them, so they go to the dashboard. `/demo` is left open on purpose (a signed-in
 * user can try the demo), and so are the emailed-link pages (verify, reset password) and the
 * OAuth callback, which must work whatever the session state is.
 */
function redirectIfSignedIn() {
    if (!isTokenExpired(authStore.getState().token)) {
        throw redirect({ to: '/' });
    }
}

// ── Public ─────────────────────────────────────────────────────────────────
const publicLayoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_public',
    component: PublicLayout,
});

const loginRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/login',
    beforeLoad: redirectIfSignedIn,
    validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
        redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
    }),
    component: LoginPage,
});

const registerRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/register',
    beforeLoad: redirectIfSignedIn,
    component: RegisterPage,
});

// Request access (access-requests.md): a visitor asks for access while a gate is limited or closed.
// `?account=true` (from the login page) ticks "I have an account".
const requestRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/request',
    beforeLoad: redirectIfSignedIn,
    validateSearch: (search: Record<string, unknown>): { account?: boolean } => ({
        account: search.account === true || search.account === 'true' ? true : undefined,
    }),
    component: RequestAccessPage,
});

const verifyRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/user/$userId/verify/$tokenId',
    component: VerifyEmailPage,
});

const resetPasswordRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/resetPassword/{-$userId}/{-$tokenId}',
    component: ResetPasswordPage,
});

const oauthCallbackRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/auth/callback',
    component: OAuthCallbackPage,
});

// Demo access (demo-access.md): the start screen and the page a demo ends on. Public: the
// visitor has no account, and a demo whose time is over has no session any more.
const demoRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/demo',
    component: DemoPage,
});

const demoEndedRoute = createRoute({
    getParentRoute: () => publicLayoutRoute,
    path: '/demo/ended',
    component: DemoEndedPage,
});

// ── Protected ──────────────────────────────────────────────────────────────
const protectedLayoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_protected',
    beforeLoad: async ({ location }) => {
        const { token } = authStore.getState();
        if (isTokenExpired(token)) {
            throw redirect({ to: '/login', search: { redirect: location.href } });
        }
        // A new account goes through the onboarding first (only while the admin switch is on).
        if (await mustOnboard()) {
            throw redirect({ to: '/onboarding' });
        }
    },
    component: ProtectedLayout,
});

// First-login onboarding: needs a session, but has no app shell (D27). It is only for a `pending`
// account while the switch is on; anyone else who types the address goes to the dashboard.
const onboardingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/onboarding',
    beforeLoad: async ({ location }) => {
        const { token } = authStore.getState();
        if (isTokenExpired(token)) {
            throw redirect({ to: '/login', search: { redirect: location.href } });
        }
        if (!(await mustOnboard())) {
            throw redirect({ to: '/' });
        }
    },
    component: OnboardingPage,
});

const dashboardRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/',
    component: DashboardPage,
});

const addWordRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/addWord/{-$partOfSpeech}',
    // `intake`: one word of a pasted list, completed before the list is saved.
    validateSearch: (search: Record<string, unknown>): { intake?: string } => ({
        intake: typeof search.intake === 'string' ? search.intake : undefined,
    }),
    component: AddWordPage,
    staticData: { wide: true, sidebar: true },
});

// "Add all words from a list" (word intake): many words at once.
const addWordsRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/add-words',
    component: AddWordsPage,
});

const wordRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/word/$wordId',
    component: WordPage,
    staticData: { wide: true, sidebar: true },
});

const mergeRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/merge',
    // The two words to join. A missing one makes the page show the error of the preview.
    // `from=queue`: after the merge the app returns to the merge queue, with the same `sourceTag`.
    // `from=list`: the second word is the row `row` of a pasted list, not saved yet.
    // `from=clone`: the second word `b` is a word of the tag `tag`, not copied yet.
    validateSearch: (search: Record<string, unknown>): { a?: string; b?: string; from?: 'queue' | 'list' | 'clone'; sourceTag?: string; row?: string; tag?: string } => ({
        a: typeof search.a === 'string' ? search.a : undefined,
        b: typeof search.b === 'string' ? search.b : undefined,
        from: search.from === 'queue' || search.from === 'list' || search.from === 'clone' ? search.from : undefined,
        row: typeof search.row === 'string' ? search.row : undefined,
        tag: typeof search.tag === 'string' ? search.tag : undefined,
        sourceTag: typeof search.sourceTag === 'string' ? search.sourceTag : undefined,
    }),
    component: MergePage,
    staticData: { wide: true },
});

const mergeQueueRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/merge-queue',
    // A tag id, or `none` for the pairs with no tag. Without it, every pair.
    validateSearch: (search: Record<string, unknown>): { sourceTag?: string } => ({
        sourceTag: typeof search.sourceTag === 'string' ? search.sourceTag : undefined,
    }),
    component: MergeQueuePage,
});

const reviewRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/words',
    validateSearch: validateReviewSearch,
    component: ReviewPage,
    staticData: { sidebar: true },
});

// The word list used to live at `/review`: old links and bookmarks keep their filters.
const legacyReviewRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/review',
    validateSearch: validateReviewSearch,
    beforeLoad: ({ search }) => {
        throw redirect({ to: '/words', search });
    },
});

const practiceRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/practice',
    validateSearch: validatePracticeSearch,
    component: PracticePage,
    // Stage 1 renders a `SidebarLayout`; stages 2 and 3 wrap themselves in `PageColumn`.
    staticData: { sidebar: true },
    // Only a navigation fires this; a reload does not, so a reload keeps the session open.
    onLeave: () => usePracticeSessionStore.getState().park(),
});

const accountRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/user',
    component: AccountPage,
});

const notificationsRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/user/$userId/notifications',
    component: () => <Placeholder title="Notifications" note="Inbox lands in Phase 6." />,
});

const tagsRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/tags',
    // `scope` (D2) and `badge` (the author filter, verified-badges.md) are
    // URL-persisted, so a view like "official tags" can be shared. `q`/`sort`
    // stay local page state, matching MOCKUPS/tags.html's own persistence.
    // Kept inline (no separate search.ts): two scalar fields, unlike Review's
    // multi-field, array-valued contract. A `badge` this build does not know is dropped.
    validateSearch: (search: Record<string, unknown>): { scope?: TagScope; badge?: AuthorBadgeType } => {
        const raw = typeof search.scope === 'string' ? search.scope : undefined;
        const scope = raw && SCOPE_VALUES.has(raw) ? (raw as TagScope) : undefined;
        const badge = typeof search.badge === 'string' && isAuthorBadgeType(search.badge) ? search.badge : undefined;
        return { scope, badge };
    },
    component: TagsPage,
});

const tagRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/tag/$tagId',
    validateSearch: validateTagSearch,
    component: TagViewPage,
    staticData: { sidebar: true },
});

// The review before a tag clone, when the tag has words that the user already has.
const tagCloneRoute = createRoute({
    getParentRoute: () => protectedLayoutRoute,
    path: '/tag/$tagId/clone',
    component: CloneReviewPage,
});

const routeTree = rootRoute.addChildren([
    publicLayoutRoute.addChildren([
        loginRoute,
        registerRoute,
        requestRoute,
        verifyRoute,
        resetPasswordRoute,
        oauthCallbackRoute,
        demoRoute,
        demoEndedRoute,
    ]),
    protectedLayoutRoute.addChildren([
        dashboardRoute,
        addWordRoute,
        addWordsRoute,
        wordRoute,
        mergeRoute,
        mergeQueueRoute,
        reviewRoute,
        legacyReviewRoute,
        practiceRoute,
        accountRoute,
        notificationsRoute,
        tagsRoute,
        tagRoute,
        tagCloneRoute,
    ]),
    onboardingRoute,
]);

export function createAppRouter(history?: RouterHistory) {
    return createRouter({
        routeTree,
        history,
        defaultNotFoundComponent: NotFoundPage,
        defaultPendingComponent: LoadingScreen,
    });
}

export const router = createAppRouter();

declare module '@tanstack/react-router' {
    interface Register {
        router: typeof router;
    }
}
