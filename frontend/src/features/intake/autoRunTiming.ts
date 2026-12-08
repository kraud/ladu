/**
 * The timing of the loading screen of the automatic run (`AutoRunScreen`), and its lines. A plain module, so that
 * `useAutoFinish` and the screen share one source, and tests can make it short.
 */

/** The run lasts `minMs` or longer (a slower server), and the line changes every `lineMs`. */
export const autoRunTiming = { minMs: 2000, lineMs: 1000 };

/** The line keys: `wordRelated:addWordsPage.auto.lines.*`. */
export const AUTO_RUN_LINES = ['line1', 'line2', 'line3', 'line4', 'line5', 'line6', 'line7', 'line8'] as const;
