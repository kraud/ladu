/**
 * Word Controller — Drizzle ORM (PostgreSQL)
 *
 * Migration notes (MongoDB → PostgreSQL schema changes):
 *   - MongoDB stored translations nested inside each Word document as
 *     `translations: [{ language, cases: [{ word, caseName }] }]`.
 *   - PostgreSQL normalises this into three levels: `words` → `translations` →
 *     `translation_cases`. Every endpoint that returns a word must reconstruct
 *     the legacy nested shape so the front-end contract is unchanged.
 *   - The many-to-many link between words and tags lives in the `tag_words`
 *     junction table (moved out of a virtual into its own physical table).
 *   - `isCloned` and `originalCreatorId` are stored directly on the word row;
 *     the old `originalCreator` ObjectId is now a UUID FK.
 *
 * Route usage is declared in ../routes/wordRoutes.js (still CJS).
 */

const { db }: typeof import("../src/db") = require("../src/db");
const {
  tags,
  tagWords,
  translationCases,
  translations,
  words,
  exercisePerformances,
  exercisePerformanceCases,
}: typeof import("../src/db/schema") = require("../src/db/schema");

// Re-exported helper from the migrated tag controller.
const { getWordsIdFromFollowedTagsByUserId } = require("./tagController.ts");
const { capitalizeGermanNouns }: typeof import("../lib/germanNouns") = require("../lib/germanNouns");
const { assertDemoRoom }: typeof import("../lib/demo") = require("../lib/demo");
const { inferMeaning, findSense, fitsMeaning, meaningColumns, meaningOf, sameBaseForms }: typeof import("../services/dictionary/meaning") = require("../services/dictionary/meaning");
const { LANGUAGE_SUFFIX }: typeof import("../lib/languages") = require("../lib/languages");
const {
  parseSort,
  sortKeyExpression,
  afterCursorCondition,
  orderByClauses,
  encodeSortCursor,
  decodeSortCursor,
}: typeof import("../lib/wordSort") = require("../lib/wordSort");
const { translationAverage }: typeof import("../services/exercises/knowledge") = require("../services/exercises/knowledge");
const { PROPERTY_PREFIXES }: typeof import("../services/exercises/catalogue") = require("../services/exercises/catalogue");

/** Search conditions that skip the property rows (gender, gradable, mood…): only written forms match a query. */
const writtenFormOnly = () =>
  PROPERTY_PREFIXES.map((prefix) => not(ilike(translationCases.caseName, `${prefix}%`)));

const {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  lt,
  ne,
  not,
  or,
  sql,
}: typeof import("drizzle-orm") = require("drizzle-orm");
const asyncHandler = require("express-async-handler");

// Shared word-assembly helpers extracted to avoid controller→controller deps
const {
    fetchTranslationsMap,
    fetchTagsMap,
    assembleWord,
    fetchWordsWithRelations,
    fetchWordWithRelations,
    cloneWordsForUser,
    notHiddenByOwnCopy,
    parseArrayParam,
    parseLimitParam,
    parsePageParam,
    parsePageLimitParam,
    encodeCursor,
    decodeCursor,
}: typeof import('../services/wordService') = require('../services/wordService');
import type { WordResponse, AssembledTranslation } from '../services/wordService';

const { wordProblem }: typeof import('../lib/wordRules') = require('../lib/wordRules');
const { withStatus }: typeof import('../lib/httpError') = require('../lib/httpError');

// ---------------------------------------------------------------------------
// Types for translation diffing (used by updateWord)
// ---------------------------------------------------------------------------

interface IncomingCase {
  caseName: string;
  word: string;
}

interface IncomingTranslation {
  language: string;
  cases: IncomingCase[];
}

interface StoredCase {
  id: string;
  translationId: string;
  caseName: string;
  word: string;
}

interface StoredTranslation {
  id: string;
  wordId: string;
  language: string;
  cases: StoredCase[];
}

interface CaseDiff {
  casesToAdd: IncomingCase[];
  casesToRemove: StoredCase[];
  casesToUpdate: Array<{ stored: StoredCase; incoming: IncomingCase }>;
}

interface TranslationDiffResult {
  same: Array<{ stored: StoredTranslation; incoming: IncomingTranslation; caseDiff: CaseDiff }>;
  toAdd: IncomingTranslation[];
  toRemove: StoredTranslation[];
}
// (fetchTranslationsMap, fetchTagsMap, assembleWord, fetchWordsWithRelations,
//  and fetchWordWithRelations are now in backend/services/wordService.ts)

// ---------------------------------------------------------------------------
// HELPERS: Simplified-word field extraction (getWordsSimplified)
// ---------------------------------------------------------------------------

/**
 * Extract the minimal display fields for a translation, based on part of
 * speech and language.  Preserves the exact logic of the old
 * `getRequiredFieldsData()`.
 */
const getRequiredFieldsData = (
  translation: AssembledTranslation,
  partOfSpeech: string,
): Record<string, string> => {
  const findByCaseName = (name: string): string | undefined =>
    translation.cases.find((c) => c.caseName === name)?.word;

  switch (partOfSpeech) {
    case "Noun": {
      switch (translation.language) {
        case "Estonian":
          return { dataEE: findByCaseName("singularNimetavEE")! };
        case "English":
          return { dataEN: findByCaseName("singularEN")! };
        case "Spanish":
          return {
            genderES: findByCaseName("genderES")!,
            dataES: findByCaseName("singularES")!,
          };
        case "German":
          return {
            genderDE: findByCaseName("genderDE")!,
            dataDE: findByCaseName("singularNominativDE")!,
          };
        case "French":
          return {
            genderFR: findByCaseName("genderFR")!,
            dataFR: findByCaseName("singularFR")!,
          };
        default:
          console.warn(
            `getRequiredFieldsData: unrecognized language "${translation.language}" for part of speech "Noun"`,
          );
          return {};
      }
    }
    case "Adverb": {
      switch (translation.language) {
        case "English":
          return { dataEN: findByCaseName("adverbEN")! };
        case "Spanish":
          return { dataES: findByCaseName("adverbES")! };
        case "German":
          return { dataDE: findByCaseName("adverbDE")! };
        case "Estonian":
          return { dataEE: findByCaseName("adverbEE")! };
        case "French":
          return { dataFR: findByCaseName("adverbFR")! };
        default:
          console.warn(
            `getRequiredFieldsData: unrecognized language "${translation.language}" for part of speech "Adverb"`,
          );
          return {};
      }
    }
    case "Conjunction": {
      switch (translation.language) {
        case "English":
          return { dataEN: findByCaseName("conjunctionEN")! };
        case "Spanish":
          return { dataES: findByCaseName("conjunctionES")! };
        case "German":
          return { dataDE: findByCaseName("conjunctionDE")! };
        case "Estonian":
          return { dataEE: findByCaseName("conjunctionEE")! };
        case "French":
          return { dataFR: findByCaseName("conjunctionFR")! };
        default:
          console.warn(
            `getRequiredFieldsData: unrecognized language "${translation.language}" for part of speech "Conjunction"`,
          );
          return {};
      }
    }
    case "Preposition": {
      switch (translation.language) {
        case "English":
          return { dataEN: findByCaseName("prepositionEN")! };
        case "Spanish":
          return { dataES: findByCaseName("prepositionES")! };
        case "German":
          return { dataDE: findByCaseName("prepositionDE")! };
        case "Estonian":
          return { dataEE: findByCaseName("prepositionEE")! };
        case "French":
          return { dataFR: findByCaseName("prepositionFR")! };
        default:
          console.warn(
            `getRequiredFieldsData: unrecognized language "${translation.language}" for part of speech "Preposition"`,
          );
          return {};
      }
    }
    case "Adjective": {
      switch (translation.language) {
        case "English":
          return { dataEN: findByCaseName("positiveEN")! };
        case "Spanish": {
          const male = findByCaseName("maleSingularES");
          if (male) return { dataES: male };
          return { dataES: findByCaseName("neutralSingularES")! };
        }
        case "German":
          return { dataDE: findByCaseName("positiveDE")! };
        case "Estonian":
          return { dataEE: findByCaseName("algvorreEE")! };
        case "French":
          return { dataFR: findByCaseName("maleSingularFR")! };
        default:
          console.warn(
            `getRequiredFieldsData: unrecognized language "${translation.language}" for part of speech "Adjective"`,
          );
          return {};
      }
    }
    case "Verb": {
      switch (translation.language) {
        case "English":
          return { dataEN: findByCaseName("simplePresent1sEN")! };
        case "Spanish":
          return { dataES: findByCaseName("infinitiveNonFiniteSimpleES")! };
        case "Estonian":
          return { dataEE: findByCaseName("infinitiveMaEE")! };
        case "German":
          return { dataDE: findByCaseName("infinitiveDE")! };
        case "French":
          return { dataFR: findByCaseName("infinitiveFR")! };
        default:
          console.warn(
            `getRequiredFieldsData: unrecognized language "${translation.language}" for part of speech "Verb"`,
          );
          return {};
      }
    }
    default:
      console.warn(
        `getRequiredFieldsData: unrecognized part of speech "${partOfSpeech}"`,
      );
      return {};
  }
};

/**
 * Map a language name to the field name used in the simplified response
 * (e.g. "Estonian" → "registeredCasesEE").  Mirrors old `getFieldName()`.
 */
const languageToFieldName = (language: string): string => {
  const suffix = (LANGUAGE_SUFFIX as Record<string, string>)[language];
  return suffix ? `registeredCases${suffix}` : "";
};

/**
 * Build a simplified word object for the table view.
 * Mirrors the old loop inside `getWordsSimplified`.
 */
const simplifyWord = (word: WordResponse): Record<string, any> => {
  const storedLanguages = new Set<string>();
  let simplified: Record<string, any> = {
    tags: word.tags,
    partOfSpeech: word.partOfSpeech,
    createdAt: word.createdAt,
    updatedAt: word.updatedAt,
    id: word.id,
    user: word.user,
  };

  for (const translation of word.translations) {
    storedLanguages.add(translation.language);
    simplified = {
      ...simplified,
      ...getRequiredFieldsData(translation, word.partOfSpeech),
      [languageToFieldName(translation.language)]: translation.cases.length,
    };
  }

  return { ...simplified, storedLanguages: Array.from(storedLanguages) };
};

/**
 * Compare incoming translations (from request body) with currently stored
 * translations for a word, matching by language.  Returns a diff describing
 * which translations to keep (with case-level changes), add, or remove.
 */
const diffTranslations = (
  incoming: IncomingTranslation[],
  stored: StoredTranslation[],
): TranslationDiffResult => {
  const result: TranslationDiffResult = {
    same: [],
    toAdd: [],
    toRemove: [],
  };

  for (const s of stored) {
    const match = incoming.find((inc) => inc.language === s.language);
    if (match) {
      const casesToAdd: IncomingCase[] = [];
      const casesToRemove: StoredCase[] = [];
      const casesToUpdate: Array<{ stored: StoredCase; incoming: IncomingCase }> = [];

      for (const sc of s.cases) {
        const cm = match.cases.find((mc) => mc.caseName === sc.caseName);
        if (!cm) {
          casesToRemove.push(sc);
        } else if (cm.word !== sc.word) {
          casesToUpdate.push({ stored: sc, incoming: cm });
        }
      }

      for (const mc of match.cases) {
        if (!s.cases.find((sc) => sc.caseName === mc.caseName)) {
          casesToAdd.push(mc);
        }
      }

      result.same.push({
        stored: s,
        incoming: match,
        caseDiff: { casesToAdd, casesToRemove, casesToUpdate },
      });
    } else {
      result.toRemove.push(s);
    }
  }

  for (const inc of incoming) {
    if (!stored.find((s) => s.language === inc.language)) {
      result.toAdd.push(inc);
    }
  }

  return result;
};

// ===========================================================================
// ENDPOINTS
// ===========================================================================

// @desc    Get all words for the authenticated user
// @route   GET /api/words
// @access  Private
const getWords = asyncHandler(async (req: any, res: any) => {
  const wordRows = await db
    .select()
    .from(words)
    .where(eq(words.userId, req.user.id));

  const wordIds = wordRows.map((w) => w.id);
  // fetchWordsWithRelations handles the empty-array case internally.
  const result = await fetchWordsWithRelations(wordIds, req.user.id);
  res.status(200).json(result);
});

// @desc    Get list of word ids belonging to tags the current user follows
// @route   GET /api/words/getWordsRelatedToFollowedTag
// @access  Private
const getWordsByFollowedTag = asyncHandler(async (req: any, res: any) => {
  // Delegates to the tag controller which handles the user-following-tags → tagWords resolution
  const matchingWordsId = await getWordsIdFromFollowedTagsByUserId(req.user.id);
  res.status(200).json(matchingWordsId);
});

// (parseArrayParam, parseLimitParam, encodeCursor, and decodeCursor are now
//  in backend/services/wordService.ts, shared with the tag list)

// @desc    Get words with simplified data (table view with filters + keyset pagination)
// @route   GET /api/words/simple
// @access  Private
const getWordsSimplified = asyncHandler(async (req: any, res: any) => {
  // ids of words belonging to tags the user follows (included alongside own words)
  const followedTagWordIds = await getWordsIdFromFollowedTagsByUserId(
    req.user.id,
  );

  const tagIds = parseArrayParam(req.query.tag);

  // `?tag=` previewing a specific Public tag's words even before the caller
  // follows it (`/tag/:id`'s Discover relation, .context/features/tags.md Slice 6) is
  // not a new exposure: a Public tag's word count is already shown to a
  // non-follower on `/tags`, so its words resolving to real rows here is
  // completing that same "Public means anyone can see it" contract, not
  // widening it. A Private (or now-Private) tag is untouched by this branch.
  const discoverableTagWordIds =
    tagIds.length > 0
      ? db
          .select({ id: tagWords.wordId })
          .from(tagWords)
          .innerJoin(tags, eq(tagWords.tagId, tags.id))
          .where(and(inArray(tagWords.tagId, tagIds), eq(tags.visibility, "Public")))
      : null;

  // Base access condition: own words, words from followed tags, or words
  // reachable through one of the requested tags currently being Public.
  const accessCondition = or(
    eq(words.userId, req.user.id),
    followedTagWordIds.length > 0
      ? inArray(words.id, followedTagWordIds)
      : sql`false`,
    discoverableTagWordIds
      ? inArray(words.id, discoverableTagWordIds)
      : sql`false`,
  );

  const conditions = [accessCondition];

  const posValues = parseArrayParam(req.query.pos);
  if (posValues.length > 0) {
    conditions.push(inArray(words.partOfSpeech, posValues));
  }

  const genderValues = parseArrayParam(req.query.gender);
  if (genderValues.length > 0) {
    const genderWordIds = db
      .select({ id: translations.wordId })
      .from(translationCases)
      .innerJoin(translations, eq(translationCases.translationId, translations.id))
      .where(
        and(
          inArray(translationCases.word, genderValues),
          ilike(translationCases.caseName, "gender%"),
        ),
      );
    conditions.push(inArray(words.id, genderWordIds));
  }

  const q: string | undefined = req.query.q;
  if (q) {
    // Same matching rule as GET /api/words/searchWord: substring match on any
    // stored case word, excluding the property rows (`PROPERTY_PREFIXES`).
    const matchingWordIds = db
      .select({ id: translations.wordId })
      .from(translationCases)
      .innerJoin(translations, eq(translationCases.translationId, translations.id))
      .where(
        and(
          ilike(translationCases.word, `%${q}%`),
          ...writtenFormOnly(),
        ),
      );
    conditions.push(inArray(words.id, matchingWordIds));
  }

  if (tagIds.length > 0) {
    const tagWordIds = db
      .select({ id: tagWords.wordId })
      .from(tagWords)
      .where(inArray(tagWords.tagId, tagIds));
    conditions.push(inArray(words.id, tagWordIds));
  } else if (req.query.owner !== "others") {
    // No Tags filter and not the "Not mine" owner filter: a followed word is left out when the
    // user has their own copy of it (.context/features/words-list.md, Slice 4). With a Tags filter
    // (also `/tag/:id`) or `owner=others` it stays: the first shows the tag's real content, the
    // second the real followed words. The total and the pages count the same rows.
    conditions.push(notHiddenByOwnCopy(req.user.id));
  }

  // `?owner=me`: only the caller's own words (no followed or discoverable-tag
  // words). `?owner=others`: the opposite, only words that belong to someone
  // else (the followed-tag words). Both feed the Review owner filter and
  // "Select all N matching". Any other value is ignored, like an unknown `pos`.
  if (req.query.owner === "me") {
    conditions.push(eq(words.userId, req.user.id));
  } else if (req.query.owner === "others") {
    conditions.push(ne(words.userId, req.user.id));
  }

  // `?page=` switches to offset (numbered-page) mode; without it the list is
  // cursor-paged. The two modes cannot be mixed.
  let page: number | null;
  let pageLimit: number | null = null;
  try {
    page = parsePageParam(req.query.page);
    if (page !== null) {
      if (req.query.cursor !== undefined) throw new Error("page and cursor cannot be combined");
      pageLimit = parsePageLimitParam(req.query.limit);
    }
  } catch (error: any) {
    res.status(400);
    throw error;
  }

  // Total matching the filters alone (not the cursor page) — computed before
  // the keyset predicate is added below, so it stays constant across pages.
  const [{ value: total }] = await db
    .select({ value: count() })
    .from(words)
    .where(and(...conditions));

  // `?sort=EN&dir=asc|desc`: sorted by one language column (lib/wordSort.ts). Without it, newest first.
  let sort: ReturnType<typeof parseSort>;
  try {
    sort = parseSort(req.query);
  } catch (error: any) {
    res.status(400);
    throw error;
  }
  const sortKey = sort ? sortKeyExpression(sort.langKey) : null;

  if (page === null && req.query.cursor !== undefined) {
    if (sort && sortKey) {
      const cursor = decodeSortCursor(req.query.cursor);
      if (!cursor) {
        res.status(400);
        throw new Error("Invalid cursor");
      }
      conditions.push(afterCursorCondition(sort, sortKey, cursor));
    } else {
      const cursor = decodeCursor(req.query.cursor);
      const cursorCreatedAt = cursor ? new Date(cursor.sortValue) : null;
      if (!cursor || !cursorCreatedAt || Number.isNaN(cursorCreatedAt.getTime())) {
        res.status(400);
        throw new Error("Invalid cursor");
      }
      // Keyset condition for ORDER BY created_at DESC, id DESC: strictly older
      // than the cursor row, or tied on created_at and strictly smaller id.
      // (A raw `(created_at, id) < ($1, $2)` row-value comparison was tried
      // first but Postgres does not reliably type-infer the composite literal's
      // parameters here, so it silently failed to filter.)
      conditions.push(
        or(
          lt(words.createdAt, cursorCreatedAt),
          and(eq(words.createdAt, cursorCreatedAt), lt(words.id, cursor.id)),
        ),
      );
    }
  }

  const orderBy = sort && sortKey ? orderByClauses(sort, sortKey) : [desc(words.createdAt), desc(words.id)];
  const baseQuery = db
    .select({ ...getTableColumns(words), sortKey: sortKey ?? sql<null>`NULL` })
    .from(words)
    .where(and(...conditions))
    .orderBy(...orderBy)
    .$dynamic();

  // Offset mode: skip (page-1) x limit rows. `limit=all` has no limit or offset.
  // A page past the last one returns no items; `total` still tells the caller how far to go back.
  // Cursor mode: one extra row tells whether a next page exists.
  const limit = page === null ? parseLimitParam(req.query.limit) : pageLimit;
  const pageRows =
    page !== null
      ? pageLimit === null
        ? await baseQuery
        : await baseQuery.limit(pageLimit).offset((page - 1) * pageLimit)
      : await baseQuery.limit((limit as number) + 1);

  const hasMore = page === null && pageRows.length > (limit as number);
  const rows = hasMore ? pageRows.slice(0, limit as number) : pageRows;
  const lastRow = rows[rows.length - 1];
  const nextCursor = hasMore
    ? sort
      ? encodeSortCursor((lastRow.sortKey as string | null) ?? null, lastRow.id)
      : encodeCursor(lastRow.createdAt.toISOString(), lastRow.id)
    : null;

  // Fetch full relations, then re-order to match the cursor-ordered rows —
  // fetchWordsWithRelations' own SELECT ... WHERE id IN (...) does not
  // preserve input order.
  const orderedIds = rows.map((r) => r.id);
  const fullWordsById = new Map(
    (await fetchWordsWithRelations(orderedIds, req.user.id)).map((w) => [w.id, w]),
  );
  const items = orderedIds
    .map((id) => fullWordsById.get(id))
    .filter((w): w is WordResponse => w !== undefined)
    .map(simplifyWord);

  if (page !== null) {
    res.status(200).json({ items, total, page, pageSize: pageLimit });
    return;
  }
  res.status(200).json({ items, nextCursor, total });
});

// A word of someone else is readable when it is on a Public tag (anyone can already list a Public tag's
// words at `/tag/:id`, so the user can judge it before following), or when it is reached through a tag
// the user follows and can currently view (also Friends-Only). A Private tag is never readable by others.
const canReadOthersWord = async (userId: string, wordId: string): Promise<boolean> => {
  const [onPublicTag] = await db
    .select({ wordId: tagWords.wordId })
    .from(tagWords)
    .innerJoin(tags, eq(tagWords.tagId, tags.id))
    .where(and(eq(tagWords.wordId, wordId), eq(tags.visibility, "Public")))
    .limit(1);
  if (onPublicTag) return true;

  const followedWordIds: string[] = await getWordsIdFromFollowedTagsByUserId(userId);
  return followedWordIds.includes(wordId);
};

// The id of the user's own copy (clone) of `sourceWordId`, or null.
const findOwnCloneId = async (userId: string, sourceWordId: string): Promise<string | null> => {
  const [clone] = await db
    .select({ id: words.id })
    .from(words)
    .where(and(eq(words.userId, userId), eq(words.sourceWordId, sourceWordId)))
    .limit(1);
  return clone?.id ?? null;
};

// @desc    Get a single word by ID (with tags resolved)
// @route   GET /api/words/:id
// @access  Private
const getWordById = asyncHandler(async (req: any, res: any) => {
  const wordData = await fetchWordWithRelations(req.params.id, req.user.id);

  if (!wordData) {
    res.status(400);
    throw new Error("Word not found");
  }

  // Ownership check (§8.4), widened in Phase 4: a non-owner may also read a
  // word reached through a tag they follow and can currently view (matches
  // `GET /api/words/simple`'s own access condition), and (words-clone-followed.md, Slice 6a) a word
  // on any Public tag — read-only either way,
  // which the frontend already derives from `wordData.user !== session user
  // id` (the same comparison Review's owner-dot uses), not a separate flag.
  if (wordData.user !== req.user.id) {
    if (!(await canReadOthersWord(req.user.id, req.params.id))) {
      res.status(403);
      throw new Error("User not authorized");
    }
    // The viewer's own copy of this word (a clone), if there is one — the word
    // page then offers "Open your copy" instead of "Clone".
    res.status(200).json({ ...wordData, myCloneId: await findOwnCloneId(req.user.id, wordData.id) });
    return;
  }

  res.status(200).json(wordData);
});

// @desc    Clone one word of someone else (one the caller can read: on a Public tag, or reached through a
//          followed tag) into
//          the caller's account. The copy is private and has no tags; it stores
//          where it came from (`sourceWordId`, `isCloned`, `originalCreator`).
//          The caller's own practice history for the word is copied too.
// @route   POST /api/words/:id/clone
// @access  Private
const cloneWord = asyncHandler(async (req: any, res: any) => {
  const source = await fetchWordWithRelations(req.params.id, req.user.id);
  if (!source) {
    res.status(400);
    throw new Error("Word not found");
  }
  if (source.user === req.user.id) {
    res.status(400);
    throw new Error("You already own this word");
  }
  if (!(await canReadOthersWord(req.user.id, source.id))) {
    res.status(403);
    throw new Error("User not authorized");
  }
  if (await findOwnCloneId(req.user.id, source.id)) {
    res.status(409);
    throw new Error("You already have a copy of this word");
  }

  const [clonedRow] = await db.transaction(async (tx: any) => {
    // A demo's word cap counts a copy too (demo-access.md D11).
    await assertDemoRoom(tx, req.user, { words: 1 }, res);
    return cloneWordsForUser(tx, [source], req.user.id);
  }).catch(withStatus(res));
  const cloned = await fetchWordWithRelations(clonedRow.id, req.user.id);
  res.status(201).json(cloned);
});

/**
 * The meaning key of a new word (.context/features/autocomplete.md §6, M-7). A sense that the client picked is
 * kept as `chosen` only when the dictionary has it and it fits the translations: the pick can be stale
 * (a lexicon reload) or the user can have changed the words after it. Else the inference decides.
 */
const meaningOfNewWord = async (
  partOfSpeech: string,
  wordTranslations: { language: string; cases?: { caseName: string; word: string }[] }[],
  picked: { lemma: string; sense: string } | undefined,
) => {
  const inferred = await inferMeaning(
    db,
    partOfSpeech,
    wordTranslations.map((t) => ({ language: t.language, cases: t.cases ?? [] })),
  );
  if (picked && fitsMeaning(inferred, picked)) {
    const sense = await findSense(db, partOfSpeech, picked);
    if (sense) return meaningColumns({ ...sense, status: "chosen" });
  }
  return meaningColumns(inferred);
};

/** Answers 400 when the word misses a mandatory field or has an unknown value (lib/wordRules.ts). */
const assertSavableWord = (res: any, partOfSpeech: unknown, wordTranslations: unknown): void => {
  const problem = wordProblem(partOfSpeech, wordTranslations);
  if (problem) {
    res.status(400);
    throw new Error(problem);
  }
};

// @desc    Create a word with translations, cases, and optional tag associations
// @route   POST /api/words
// @access  Private
const setWord = asyncHandler(async (req: any, res: any) => {
  if (!req.body.partOfSpeech) {
    res.status(400);
    throw new Error("Please add part of speech");
  }
  assertSavableWord(res, req.body.partOfSpeech, req.body.translations);

  // The sense picked in "Start from a word"; optional.
  const picked = req.body.meaning ?? undefined;
  if (
    picked !== undefined &&
    (typeof picked.lemma !== "string" || picked.lemma === "" || typeof picked.sense !== "string")
  ) {
    res.status(400);
    throw new Error("Invalid meaning");
  }

  // German noun forms are saved with a capital first letter (a rule of the language).
  req.body.translations = capitalizeGermanNouns(req.body.partOfSpeech, req.body.translations);

  // Tags are assigned by id at create time (.context/features/tags.md D4) — the
  // caller must own every tag it asks to attach, checked up front so a bad
  // id 403s the whole request rather than creating the word regardless.
  // Deduplicated so a repeated id can't both inflate this count check and
  // later collide on tag_words' composite primary key.
  const rawTagIds: string[] = Array.isArray(req.body.tagIds) ? req.body.tagIds : [];
  const tagIds: string[] = [...new Set(rawTagIds)];
  if (tagIds.length > 0) {
    const ownedTags = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.authorId, req.user.id), inArray(tags.id, tagIds)));
    if (ownedTags.length !== tagIds.length) {
      res.status(403);
      throw new Error("User not authorized to apply one or more of these tags");
    }
  }

  const meaning = await meaningOfNewWord(req.body.partOfSpeech, req.body.translations, picked);

  // Word + translations + cases + tag links all succeed or fail together —
  // previously a crash partway through could leave an orphaned word row
  // with no translations.
  const newWordId: string = await db.transaction(async (tx: any) => {
    // 0. A demo account has a word cap (demo-access.md D3); a normal account passes.
    await assertDemoRoom(tx, req.user, { words: 1 }, res);

    // 1. Insert the word row
    const [newWord] = await tx
      .insert(words)
      .values({
        userId: req.user.id,
        partOfSpeech: req.body.partOfSpeech,
        clue: req.body.clue ?? null,
        ...meaning,
      })
      .returning();

    // 2. Insert translation rows and collect their generated IDs
    const translationInserts = req.body.translations.map((t: any) => ({
      wordId: newWord.id,
      language: t.language,
    }));
    const newTranslations = await tx
      .insert(translations)
      .values(translationInserts)
      .returning();

    // 3. Insert case rows for each translation
    const caseInserts: Array<{
      translationId: string;
      caseName: string;
      word: string;
    }> = [];
    for (let i = 0; i < newTranslations.length; i++) {
      const tCases = req.body.translations[i].cases || [];
      for (const c of tCases) {
        caseInserts.push({
          translationId: newTranslations[i].id,
          caseName: c.caseName,
          word: c.word,
        });
      }
    }
    if (caseInserts.length > 0) {
      await tx.insert(translationCases).values(caseInserts);
    }

    // 4. Link the already ownership-checked tags
    if (tagIds.length > 0) {
      await tx
        .insert(tagWords)
        .values(tagIds.map((tagId) => ({ tagId, wordId: newWord.id })));
    }

    return newWord.id;
  });

  // 5. Return the fully assembled word
  const assembled = await fetchWordWithRelations(newWordId, req.user.id);
  res.status(200).json(assembled);
});

/**
 * The meaning key after an edit (.context/features/autocomplete.md §6, M-8). In order:
 * 1. A locked word: no change.
 * 2. A stored key stays when the edit changed no base form, or when the key still fits.
 * 3. No stored key: the inferred one is stored, with no question.
 * 4. The key no longer fits: it stays, and the answer carries `meaningProposal`. The user decides
 *    (`setWordMeaning`).
 *
 * `before` is the word as it was; `edited` is the saved word.
 */
const withMeaningAfterEdit = async (
  before: Parameters<typeof sameBaseForms>[0],
  edited: import("../services/wordService").WordResponse,
) => {
  const [row] = await db.select().from(words).where(eq(words.id, edited.id)).limit(1);
  if (row.meaningLocked) return edited;

  const stored = meaningOf(row);
  if (stored && sameBaseForms(before, edited)) return edited;

  const inferred = await inferMeaning(db, edited.partOfSpeech, edited.translations);
  const columns = meaningColumns(inferred);
  if (stored) {
    if (fitsMeaning(inferred, stored)) return edited;
    return { ...edited, meaningProposal: { current: stored, proposed: meaningOf(columns) } };
  }
  if (!inferred) return edited;
  await db.update(words).set(columns).where(eq(words.id, edited.id));
  return { ...edited, meaning: meaningOf(columns) };
};

// @desc    Update a word and synchronise its tag associations
// @route   PUT /api/words/:id
// @access  Private
const updateWord = asyncHandler(async (req: any, res: any) => {
  const [word] = await db
    .select()
    .from(words)
    .where(eq(words.id, req.params.id))
    .limit(1);

  if (!word) {
    res.status(400);
    throw new Error("Word not found");
  }
  if (!req.user) {
    res.status(401);
    throw new Error("User not found");
  }
  if (word.userId !== req.user.id) {
    res.status(401);
    throw new Error("User not authorized");
  }

  // The part of speech of a word never changes. The client may send the stored one.
  if (req.body.partOfSpeech !== undefined && req.body.partOfSpeech !== word.partOfSpeech) {
    res.status(400);
    throw new Error("Part of speech cannot be changed");
  }

  // The languages that the edit covers; optional. A stored translation of another language is kept: the
  // word page hides the languages that the account does not have.
  const covered: unknown = req.body.languages;
  if (covered !== undefined && !(Array.isArray(covered) && covered.every((l) => typeof l === "string"))) {
    res.status(400);
    throw new Error("Invalid languages");
  }

  // Every translation that the request sends must have its mandatory fields.
  if (req.body.translations !== undefined) {
    assertSavableWord(res, word.partOfSpeech, req.body.translations);
    req.body.translations = capitalizeGermanNouns(word.partOfSpeech, req.body.translations);
  }

  // The base forms before the edit, for the meaning check after it.
  const before = {
    partOfSpeech: word.partOfSpeech,
    translations: (await fetchTranslationsMap([word.id])).get(word.id) ?? [],
  };

  // The whole edit (translations, forms, practice stats and word fields) succeeds or fails together.
  await db.transaction(async (tx) => {
    if (req.body.translations !== undefined) {
      // Fetch stored translations with their cases
      const storedTranslationRows = await tx
        .select({
          translationId: translations.id,
          translationLanguage: translations.language,
          caseId: translationCases.id,
          caseName: translationCases.caseName,
          caseWord: translationCases.word,
        })
        .from(translations)
        .leftJoin(translationCases, eq(translationCases.translationId, translations.id))
        .where(eq(translations.wordId, req.params.id));

      const groupedMap = new Map<string, StoredTranslation>();
      for (const r of storedTranslationRows) {
        if (!groupedMap.has(r.translationId)) {
          groupedMap.set(r.translationId, {
            id: r.translationId,
            wordId: req.params.id,
            language: r.translationLanguage,
            cases: [],
          });
        }
        if (r.caseId) {
          groupedMap.get(r.translationId)!.cases.push({
            id: r.caseId,
            translationId: r.translationId,
            caseName: r.caseName!,
            word: r.caseWord!,
          });
        }
      }
      const storedTranslations = Array.from(groupedMap.values());

      // Diff incoming vs stored
      const diff = diffTranslations(req.body.translations, storedTranslations);

      // --- Handle removed translations ---
      // The FK on exercise_performances.translation_id is ON DELETE CASCADE, so
      // every user's performance (and case stats) for these translations goes
      // with them (phase-5-practice.md D5).
      const toRemove = diff.toRemove.filter(
        (t) => covered === undefined || (covered as string[]).includes(t.language),
      );
      if (toRemove.length > 0) {
        await tx
          .delete(translations)
          .where(inArray(translations.id, toRemove.map((t) => t.id)));
      }

      // --- Handle kept translations (case-level diff) ---
      for (const { stored: s, caseDiff } of diff.same) {
        if (caseDiff.casesToRemove.length > 0) {
          // Remove the case stats of the removed cases for ALL users (D5).
          await tx
            .delete(exercisePerformanceCases)
            .where(
              and(
                inArray(
                  exercisePerformanceCases.exercisePerformanceId,
                  tx
                    .select({ id: exercisePerformances.id })
                    .from(exercisePerformances)
                    .where(eq(exercisePerformances.translationId, s.id)),
                ),
                inArray(
                  exercisePerformanceCases.caseName,
                  caseDiff.casesToRemove.map((c) => c.caseName),
                ),
              ),
            );

          // The stored average covers all case stats, so recompute it for
          // every user's performance on this translation. Same rule as the
          // answer-save path: aged mean at `now`, date reset to `now`.
          const affected = await tx
            .select({ id: exercisePerformances.id })
            .from(exercisePerformances)
            .where(eq(exercisePerformances.translationId, s.id));
          if (affected.length > 0) {
            const remaining = await tx
              .select()
              .from(exercisePerformanceCases)
              .where(inArray(exercisePerformanceCases.exercisePerformanceId, affected.map((p: { id: string }) => p.id)));
            const now = new Date();
            for (const { id } of affected) {
              const stats = remaining.filter((r: { exercisePerformanceId: string }) => r.exercisePerformanceId === id);
              await tx
                .update(exercisePerformances)
                .set({
                  averageTranslationKnowledge: translationAverage(
                    stats,
                    now,
                  ),
                  lastDateModifiedTranslation: now,
                })
                .where(eq(exercisePerformances.id, id));
            }
          }

          await tx
            .delete(translationCases)
            .where(
              inArray(
                translationCases.id,
                caseDiff.casesToRemove.map((c) => c.id),
              ),
            );
        }

        if (caseDiff.casesToUpdate.length > 0) {
          for (const { stored: sc, incoming: ic } of caseDiff.casesToUpdate) {
            await tx
              .update(translationCases)
              .set({ word: ic.word })
              .where(eq(translationCases.id, sc.id));
          }
        }

        if (caseDiff.casesToAdd.length > 0) {
          await tx.insert(translationCases).values(
            caseDiff.casesToAdd.map((c) => ({
              translationId: s.id,
              caseName: c.caseName,
              word: c.word,
            })),
          );
        }
      }

      // --- Handle new translations ---
      if (diff.toAdd.length > 0) {
        const newTranslations = await tx
          .insert(translations)
          .values(
            diff.toAdd.map((t) => ({
              wordId: req.params.id,
              language: t.language,
            })),
          )
          .returning();

        const caseInserts: Array<{
          translationId: string;
          caseName: string;
          word: string;
        }> = [];
        for (let i = 0; i < newTranslations.length; i++) {
          for (const c of diff.toAdd[i].cases) {
            caseInserts.push({
              translationId: newTranslations[i].id,
              caseName: c.caseName,
              word: c.word,
            });
          }
        }
        if (caseInserts.length > 0) {
          await tx.insert(translationCases).values(caseInserts);
        }
      }
    }

    // `PUT /api/words/:id` never touches tag associations, even if the caller
    // sends a `tags` field — that field is ignored entirely (.context/features/tags.md,
    // agent call under D5). A previous version of this endpoint diffed
    // `req.body.tags` against the stored associations, which is exactly the
    // kind of second code path that let a translations-only PUT (the only
    // shape this frontend ever sends — `UpdateWordBody` has no `tags` field)
    // silently wipe every tag on the word when that field defaulted to `[]`.
    // Tag membership now changes only through the dedicated link/unlink
    // endpoints (Slice 2), so there is exactly one path, not two to keep in
    // sync.

    // The clue is the only field of the word row that an edit may change: the owner and the part of
    // speech are fixed, and the other columns belong to their own routes.
    if (req.body.clue !== undefined) {
      await tx.update(words).set({ clue: req.body.clue }).where(eq(words.id, req.params.id));
    }
  });

  const assembled = await fetchWordWithRelations(req.params.id, req.user.id);
  res.status(200).json(await withMeaningAfterEdit(before, assembled!));
});

// @desc    Answer a meaning proposal: keep the key or take the inferred one, and lock or unlock it
// @route   PUT /api/words/:id/meaning
// @access  Private (the owner)
const setWordMeaning = asyncHandler(async (req: any, res: any) => {
  const { action, lock } = req.body ?? {};
  if ((action !== "keep" && action !== "accept") || typeof lock !== "boolean") {
    res.status(400);
    throw new Error("Invalid meaning action");
  }

  const [word] = await db.select().from(words).where(eq(words.id, req.params.id)).limit(1);
  if (!word) {
    res.status(404);
    throw new Error("Word not found");
  }
  if (word.userId !== req.user.id) {
    res.status(403);
    throw new Error("User not authorized");
  }

  let columns: Partial<ReturnType<typeof meaningColumns>> = {};
  if (action === "accept") {
    // The server infers again: a key never comes from the client.
    const stored = meaningOf(word);
    const wordTranslations = (await fetchTranslationsMap([word.id])).get(word.id) ?? [];
    const inferred = await inferMeaning(db, word.partOfSpeech, wordTranslations);
    // A stored key that fits again stays (the word was edited in between). A taken key is `chosen`:
    // the user confirmed it. No fitting sense clears the key.
    if (!stored || !fitsMeaning(inferred, stored)) {
      columns = meaningColumns(inferred && { ...inferred, status: "chosen" });
    }
  }
  await db.update(words).set({ ...columns, meaningLocked: lock }).where(eq(words.id, word.id));

  res.status(200).json(await fetchWordWithRelations(word.id, req.user.id));
});

// @desc    Delete a word (cascade removes translations, cases, and tag_words)
// @route   DELETE /api/words/:id
// @access  Private
const deleteWord = asyncHandler(async (req: any, res: any) => {
  const [word] = await db
    .select()
    .from(words)
    .where(eq(words.id, req.params.id))
    .limit(1);

  if (!word) {
    res.status(400);
    throw new Error("Word not found");
  }
  if (!req.user) {
    res.status(401);
    throw new Error("User not found");
  }
  if (word.userId !== req.user.id) {
    res.status(401);
    throw new Error("User not authorized");
  }

  // Cascade deletes handle translations, translation_cases, and tag_words.
  // We explicitly delete tag_words first so the test assertion
  // "expect(await TagWord.find({ wordId })).toHaveLength(0)" passes.
  await db.delete(tagWords).where(eq(tagWords.wordId, req.params.id));
  await db.delete(words).where(eq(words.id, req.params.id));

  res.status(200).json({ id: word.id });
});

// @desc    Delete multiple words by their IDs
// @route   DELETE /api/words/deleteMany
// @access  Private
const deleteManyWords = asyncHandler(async (req: any, res: any) => {
  if (!req.user) {
    res.status(401);
    throw new Error("User not found");
  }

  const wordIds: string[] = req.body.wordsId || [];
  if (wordIds.length === 0) {
    res.status(400);
    throw new Error("No word IDs provided");
  }

  // Verify all words exist and belong to the current user
  const wordRows = await db
    .select()
    .from(words)
    .where(inArray(words.id, wordIds));

  if (wordRows.length !== wordIds.length) {
    res.status(400);
    throw new Error("Some words are missing");
  }

  const notOwned = wordRows.filter((w) => w.userId !== req.user.id);
  if (notOwned.length > 0) {
    res.status(401);
    throw new Error("User not authorized to delete at least one of the words");
  }

  // Delete tagWords first, then words (cascade handles the rest)
  await db.delete(tagWords).where(inArray(tagWords.wordId, wordIds));
  await db.delete(words).where(inArray(words.id, wordIds));

  res.status(200).json({ deletedCount: wordIds.length });
});

// @desc    Search words by translation text
// @route   GET /api/words/searchWord
// @access  Private
const filterWordByAnyTranslation = asyncHandler(async (req: any, res: any) => {
  if (!req.query || !req.query.query) {
    res.status(400);
    throw new Error("Missing search query text");
  }
  if (!req.user) {
    res.status(401);
    throw new Error("User not found");
  }

  const query = req.query.query;
  const wordsFromFollowedTags = await getWordsIdFromFollowedTagsByUserId(
    req.user.id,
  );

  // Find all translation_cases rows that match the search query (case-insensitive),
  // excluding the property rows (`PROPERTY_PREFIXES`).  Each distinct match produces one
  // search result entry (even if multiple cases in the same word match).
  const matchingCaseRows = await db
    .select({
      wordId: words.id,
      translationId: translations.id,
      translationLanguage: translations.language,
      caseWord: translationCases.word,
      caseName: translationCases.caseName,
    })
    .from(translationCases)
    .innerJoin(
      translations,
      eq(translationCases.translationId, translations.id),
    )
    .innerJoin(words, eq(translations.wordId, words.id))
    .where(
      and(
        ilike(translationCases.word, `%${query}%`),
        ...writtenFormOnly(),
        or(
          eq(words.userId, req.user.id),
          wordsFromFollowedTags.length > 0
            ? inArray(words.id, wordsFromFollowedTags)
            : sql`false`,
        ),
      ),
    );

  if (matchingCaseRows.length === 0) {
    res.status(200).json([]);
    return;
  }

  // Group results by word+language to produce one entry per language
  const wordIds = [...new Set(matchingCaseRows.map((r) => r.wordId))];
  const wordMap = new Map(
    (await fetchWordsWithRelations(wordIds, req.user.id)).map((w) => [w.id, w]),
  );

  const simpleResults: Array<{
    id: string;
    type: string;
    completeWordInfo: WordResponse;
    language: string;
    label: string;
  }> = [];

  // For each word, produce one result per matching language (first matching case wins per language)
  const seen = new Set<string>(); // key = `${wordId}:${language}`
  for (const row of matchingCaseRows) {
    const key = `${row.wordId}:${row.translationLanguage}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const completeWordInfo = wordMap.get(row.wordId);
    if (!completeWordInfo) continue;

    simpleResults.push({
      id: row.wordId,
      type: "word",
      completeWordInfo,
      language: row.translationLanguage,
      label: row.caseWord,
    });
  }

  simpleResults.sort((a, b) => a.label.localeCompare(b.label));
  res.status(200).json(simpleResults);
});

// ===========================================================================
// EXPORTS
// ===========================================================================

module.exports = {
  getWords,
  getWordsSimplified,
  getWordById,
  cloneWord,
  setWord,
  updateWord,
  setWordMeaning,
  deleteWord,
  filterWordByAnyTranslation,
  deleteManyWords,
  getWordsByFollowedTag,
  simplifyWord,
};
