import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { server } from './msw/server';
import { queryClient } from '@/app/query-client';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { restoreViewport } from './viewport';
import { autoRunTiming } from '@/features/intake/autoRunTiming';

// The automatic run of a pasted text waits no shortest time in tests; one test sets its own.
autoRunTiming.minMs = 0;

// jsdom's scrollTo throws "Not implemented"; TanStack Router's scroll
// restoration calls it on every navigation. Replace it with a no-op.
Object.defineProperty(window, 'scrollTo', { value: () => {}, writable: true, configurable: true });

// One MSW server for the whole suite. Unhandled requests are an error — the
// app must never reach the real network in tests.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));

// The word editor sidebar starts collapsed in the app (`uiStore`); most tests
// work with its fields, so they start expanded. `SidebarFields.test.tsx` covers
// the collapsed default explicitly.
beforeEach(() => {
    useUiStore.setState({ sidebarCollapsed: { review: false, tag: false, word: false, practice: false, practiceResults: false, intakeText: false } });
});

afterEach(() => {
    restoreViewport();
    server.resetHandlers();
    cleanup();
    // The router guards read the app-wide client (onboarding switch): nothing may leak between tests.
    queryClient.clear();
    useAuthStore.getState().clearSession();
    try {
        localStorage.clear();
    } catch {
        /* jsdom always provides localStorage; ignore if a test stubbed it out */
    }
});

afterAll(() => server.close());
