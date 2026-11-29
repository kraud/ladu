/**
 * One language slot in the word editor: a tinted-bg header (flag + native
 * name, the completion ring, the collapse toggle), a config-driven body via
 * `FieldRenderer`, and a tinted-bg footer (autocomplete on the left,
 * Clear/Remove on the right) — mirrors `MOCKUPS/word-editor.html`'s
 * `.tcard-head`/`.tcard-foot` bars. Owns its own RHF instance + yup resolver
 * — each card validates independently and pushes its own
 * `{ cases, completionState, isDirty }` up to the parent (`useWordFormState`)
 * on every change, mirroring the old app's per-language forms pushing up
 * independently rather than one shared giant form.
 *
 * Completion is computed from the yup schema directly (`schema.isValidSync`),
 * not RHF's own `formState.isValid` — the latter only reflects reality once a
 * validation pass has run (a submit, or an explicit `trigger()`), and forcing
 * that on mount would also flip on the *visible* field-level error messages
 * for a freshly-added, still-empty card. Field-level errors stay driven by
 * `mode: 'onBlur'`, decoupled from the word-level completion signal.
 *
 * `bare` drops the card's own chrome — the header (flag, name, completion ring,
 * collapse toggle) and the frame (border, rounded corners, coloured top line,
 * background) — for a host that already supplies both: the Review cell
 * dialog, whose title shows the language. The fields and the footer's
 * autocomplete/Clear row stay (unframed); it never collapses.
 *
 * The header/body/footer bars all live inside the single CSS-hidden wrapper
 * `collapsed` toggles — never a conditional `{!collapsed && …}` — so RHF's
 * watchers (and `AutocompleteRow`'s own debounce/fetch state) keep running
 * while the card is collapsed, matching the completion ring/summary this
 * card still reports upward. `AutocompleteRow` renders itself out for every
 * `(lang, pos)` pair with no lookup endpoint — this card never branches on
 * that beyond gating the footer's own layout.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { yupResolver } from '@hookform/resolvers/yup';
import { useTranslation } from 'react-i18next';
import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Form } from '@/components/ui/form';
import { CompletionRing } from '@/components/common/CompletionRing';
import { FlagIcon } from '@/components/common/FlagIcon';
import { langTint, languageByLabel } from '@/lib/language';
import { primaryCaseWord } from '@/lib/words';
import { Lang, NounCases, PartOfSpeech } from '@/ts/enums';
import type { WordItem } from '@/ts/interfaces';
import { activeQueryField, getAutocompleteEndpoint, toAutocompleteResult } from '@/features/autocomplete/transforms';
import { lookupQueryOptions } from '@/features/autocomplete/hooks';
import type { DraftTranslation, Suggestion } from '@/features/autocomplete/types';
import { AutocompleteRow, applyLookup, type PickedEntry } from './AutocompleteRow';
import type { TypeAheadConfig } from './TypeAheadInput';
import { buildYupSchema } from './buildYupSchema';
import { derivedStoredWord, isDerived, isStoredCheckbox, matchesVisibility, type FieldConfig, type FieldGroup } from './configs/types';
import { getFormConfig } from './configs';
import { capitalizeFirst } from './fieldLayout';
import { FieldRenderer } from './FieldRenderer';
import { HorizontalScroller } from './HorizontalScroller';
import { buildLayoutItems, isHiddenInDisplayOnly, isPersistedCaseField, type GridLayoutItem } from './fieldLayout';
import { useIsMobile } from '@/lib/useMediaQuery';

export interface TranslationCardChange {
    cases: WordItem[];
    completionState: boolean;
    isDirty: boolean;
    /**
     * Any field holds a value, saved or not — `WordForm` confirms before removing
     * such a card. The card always sets it; optional only so a hand-built change
     * (tests) can leave it out, which `translationHasData` treats as "use the cases".
     */
    hasData?: boolean;
}

/** A field value that counts as data: non-blank text, or at least one ticked option. */
function isFilled(value: unknown): boolean {
    if (typeof value === 'string') return value.trim() !== '';
    if (Array.isArray(value)) return value.length > 0;
    return false;
}

/**
 * Whether anything is entered in the card, over every field it has — so a
 * value that is never persisted as a case (a Spanish adjective's gender
 * radio) still counts. Checkboxes are ignored: they are form-only options
 * (Estonian "search in English"), not data the user would miss.
 */
export function fieldsHaveData(fields: FieldConfig[], values: Record<string, unknown>): boolean {
    return fields.some((field) => field.kind !== 'checkbox' && isFilled(values[field.name]));
}

/**
 * The class for the container arranging multiple `TranslationCard`s (the
 * compose form, the word detail page, both edit and read-only). Verb cards
 * need the full row for their tense-column grid; every other part of speech
 * keeps the compact 2-up layout. `pos` is omitted where it isn't known yet
 * (a loading skeleton) — defaults to the 2-up layout, the common case.
 */
/**
 * A grid block shows at most this many columns at once (a verb's tenses);
 * past that it scrolls sideways inside its own box, so the fields above and
 * below it keep the card's width and never move.
 */
const MOBILE_VISIBLE_GRID_COLUMNS = 2;
/** On a desktop the card is wide: up to this many columns sit side by side, with no scrolling. */
const DESKTOP_VISIBLE_GRID_COLUMNS = 4;
/** Desktop display mode: each column is only as wide as a short value needs. */
const DISPLAY_COLUMN_MAX_WIDTH = '13rem';

/** Wraps a grid block in `HorizontalScroller` only when it has more columns than fit. */
function GridScroller({ scrolls, children }: { scrolls: boolean; children: ReactNode }) {
    return scrolls ? <HorizontalScroller>{children}</HorizontalScroller> : <>{children}</>;
}

/** Every column is as wide as one of `visibleColumns` fitting the box (`gap-x-4` = 1rem). */
function gridWidth(columnCount: number, visibleColumns: number): string | undefined {
    if (columnCount <= visibleColumns) return undefined;
    return `calc((100% - ${visibleColumns - 1}rem) / ${visibleColumns} * ${columnCount} + ${columnCount - 1}rem)`;
}

export function translationGridClass(pos?: PartOfSpeech): string {
    return pos === PartOfSpeech.verb
        ? 'grid grid-cols-1 items-start gap-4'
        : 'grid grid-cols-1 items-start gap-4 sm:grid-cols-2';
}

export interface TranslationCardProps {
    lang: Lang;
    /** Defaults to Noun — the only part of speech the engine ships in Phase 2. */
    pos?: PartOfSpeech;
    initialCases?: WordItem[];
    displayOnly?: boolean;
    /** No header and no frame — the host (a dialog) already has both. See the file header. */
    bare?: boolean;
    onRemove?: () => void;
    onClear?: () => void;
    removeDisabled?: boolean;
    /** Fires on every value change (never in `displayOnly` mode). */
    onChange?: (next: TranslationCardChange) => void;
    /**
     * Bump this (e.g. from `useWordFormState`'s `resetTokens`) to force the
     * card back to `initialCases` — an explicit "resync now" signal, since the
     * card otherwise never re-reads `initialCases` after mount (see the
     * `useForm` comment below for why). Change detection is by value, not by
     * presence, so the very first render never fires a spurious reset.
     */
    resetKey?: number;
    /**
     * Slice G ("Start from a word"): the looked-up word this card starts with. Read once, on mount: the
     * card writes the word into its query field and fills it like a type-ahead pick (`applyLookup`, no
     * new request). `found` and `partial` fill every case; `not-found` and `error` only the word and,
     * for a noun, the gender the translation gave.
     */
    draft?: DraftTranslation;
}

/**
 * `FieldConfig[]` + current RHF values -> the persisted `WordItem[]`.
 * Dropped, in order: a field hidden by its own `visibleWhen` (the sibling it
 * depends on doesn't currently equal the configured value); a field marked
 * `persisted: false` (form-only, e.g. the Spanish
 * adjective `gender`); a text field currently showing derived text
 * (`derivedWhen`, Estonian "kõige …" superlative — saved as its derived text when `store` is set); an unchecked or unstored
 * `checkbox` (a stored one is saved as "true" — `isStoredCheckbox`, D20); and
 * finally, any field whose resulting word is blank.
 *
 * Exported for direct unit testing against hand-built configs — the encode
 * round-trip (multi-select) and the two drop rules above don't need a real
 * noun/verb/adjective config to exercise.
 */
export function fieldsToCases(fields: FieldConfig[], values: Record<string, unknown>): WordItem[] {
    const cases: WordItem[] = [];
    for (const field of fields) {
        if (field.persisted === false) continue;
        if (field.visibleWhen && !matchesVisibility(field.visibleWhen, values[field.visibleWhen.field])) continue;
        if (isDerived(field, values)) {
            // A derivation with `store` saves its derived text (adverbs, Q9); any other is shown only.
            const derived = derivedStoredWord(field, values);
            if (derived !== undefined) cases.push({ caseName: field.caseName!, word: derived.toLowerCase() });
            continue;
        }
        if (field.kind === 'checkbox') {
            if (isStoredCheckbox(field) && values[field.name] === true) cases.push({ caseName: field.caseName!, word: 'true' });
            continue;
        }
        if (!field.caseName) continue; // a case-less radio (Spanish adjective's `gender`) — always `persisted: false` in practice, guarded again here for the type checker.

        const raw = values[field.name];
        let word: string;
        if (field.kind === 'multi-select') {
            word = field.encode(Array.isArray(raw) ? (raw as string[]) : []);
        } else {
            word = typeof raw === 'string' ? raw : '';
            if (field.kind === 'text' && field.lowercase) word = word.toLowerCase();
            if (field.kind === 'text' && field.capitalize) word = capitalizeFirst(word);
        }
        if (word !== '') cases.push({ caseName: field.caseName, word });
    }
    return cases;
}

/**
 * The stored cases that no field of this form saves (a Spanish verb's conditional and imperative,
 * from the dictionary). The card cannot show them, so it sends them back unchanged: the server deletes
 * every case that an edit does not send. They are forms of the stored base form, so the card drops them
 * when the user changes that form.
 */
export function casesWithoutField(fields: FieldConfig[], cases: WordItem[] | undefined): WordItem[] {
    const saved = new Set<string | undefined>(fields.filter((field) => field.persisted !== false).map((field) => field.caseName));
    return (cases ?? []).filter((item) => !saved.has(item.caseName));
}

/**
 * The inverse hydration step: stored `WordItem[]` -> one RHF default value
 * per field. A `multi-select` field's stored word is a single encoded string
 * (e.g. the German verb-case acronym) — `field.decode` expands it back into
 * the selected option values the checkbox group needs. Exported alongside
 * `fieldsToCases` for the same reason.
 */
export function casesToFieldValues(fields: FieldConfig[], cases: WordItem[] | undefined): Record<string, unknown> {
    const byCaseName = new Map((cases ?? []).map((item) => [item.caseName, item.word]));
    const values = Object.fromEntries(
        fields.map((field) => {
            if (field.kind === 'checkbox') return [field.name, isStoredCheckbox(field) && byCaseName.get(field.caseName!) === 'true'];
            if (!field.caseName) return [field.name, '']; // a case-less radio has nothing to hydrate from
            if (field.kind === 'multi-select') return [field.name, field.decode(byCaseName.get(field.caseName) ?? '')];
            return [field.name, byCaseName.get(field.caseName) ?? ''];
        })
    );
    // A stored derived text is shown from the checkbox + its source, so the field itself starts empty:
    // unchecking the box must not leave "more usually" behind as typed text.
    for (const field of fields) {
        if (field.kind === 'text' && field.derivedWhen?.store && isDerived(field, values)) values[field.name] = '';
    }
    return values;
}

/**
 * The heading lines to print before `fields[index]`: the tail of its `group`
 * stack starting at the first entry that differs from the previous field's
 * (by `heading`) — empty if nothing changed. A field whose `group` is
 * entirely new (the previous field has no group, or a shorter one) prints
 * its whole stack; one that only changes its innermost tense prints just
 * that entry, leaving an already-visible outer heading (a verb's mood) in
 * place. Exported for direct testing; `TranslationCard`'s render loop is the
 * only real caller.
 */
export function groupHeadingsToPrint(fields: FieldConfig[], index: number): FieldGroup[] {
    const group = fields[index].group;
    if (!group || group.length === 0) return [];
    const previousGroup = index > 0 ? (fields[index - 1].group ?? []) : [];
    const firstDiff = group.findIndex((entry, i) => entry.heading !== previousGroup[i]?.heading);
    return firstDiff === -1 ? [] : group.slice(firstDiff);
}

export function TranslationCard({
    lang,
    pos = PartOfSpeech.noun,
    initialCases,
    displayOnly = false,
    bare = false,
    onRemove,
    onClear,
    removeDisabled = false,
    onChange,
    resetKey,
    draft,
}: TranslationCardProps) {
    const { t } = useTranslation();
    const [collapsed, setCollapsed] = useState(false);
    const config = getFormConfig(pos, lang);
    const schema = useMemo(() => (config ? buildYupSchema(config, t) : undefined), [config, t]);

    const defaultValues = useMemo(
        () => (config ? casesToFieldValues(config.fields, initialCases) : {}),
        [config, initialCases]
    );

    // Read at mount and on a reset only, like the form values below.
    const readKept = () => ({
        cases: config ? casesWithoutField(config.fields, initialCases) : [],
        base: primaryCaseWord(pos, { language: lang, cases: initialCases ?? [] }).toLowerCase(),
    });
    const [kept, setKept] = useState(readKept);

    // Plain `defaultValues` (mount-time only), NOT the reactive `values` option:
    // this card's own `onChange` echoes its cases back up into `useWordFormState`,
    // which is exactly what `initialCases` is computed from on the next parent
    // render. A `values`-controlled form would resync from that echo on every
    // keystroke, snapping `formState.isDirty` back to `false` right after RHF
    // set it `true` — since after the resync, "current" once again equals the
    // (echoed) "default". Each card owns its state for its whole lifetime once
    // mounted; a genuine external reset (Clear, and future edit-mode Cancel)
    // instead calls `form.reset()` explicitly via `resetKey` below.
    const form = useForm({
        resolver: schema ? yupResolver(schema) : undefined,
        defaultValues,
        mode: 'onBlur',
    });

    // The explicit resync path `values` would otherwise have provided: fires
    // only when `resetKey` itself changes value (not on every `defaultValues`
    // recompute, which happens on every keystroke via the echo above) — that's
    // what tells apart "the parent is just echoing what I told it" (ignored)
    // from "something wants a real reset" (acted on). Guards against firing on
    // mount, where `defaultValues` is already the form's initial state.
    const lastResetKey = useRef(resetKey);
    useEffect(() => {
        if (resetKey === undefined || resetKey === lastResetKey.current) return;
        lastResetKey.current = resetKey;
        form.reset(defaultValues);
        setKept(readKept());
        // `readKept` reads `config` and `initialCases`, which `defaultValues` already follows.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [resetKey, defaultValues, form]);

    const watched = useWatch({ control: form.control }) as Record<string, unknown>;
    const { isDirty } = form.formState;

    // Type-ahead (Slice E, D21): a pick from the query field's list writes the lemma, then fills the
    // card with that exact entry — the same fill as "Use autocomplete values". `pickedEntry` tells
    // `AutocompleteRow` which entry the lemma stands for (der See vs die See). The lookup goes through
    // the query cache, so the footer row reads the same answer without a second request.
    const queryClient = useQueryClient();
    const [pickedEntry, setPickedEntry] = useState<PickedEntry | null>(null);
    const typeAhead = useMemo<TypeAheadConfig | undefined>(() => {
        const endpoint = getAutocompleteEndpoint(lang, pos);
        if (!endpoint || !config || displayOnly) return undefined;
        const pickSuggestion = async ({ lemma, entryId }: Suggestion) => {
            form.setValue(activeQueryField(endpoint, config.fields, form.getValues()), lemma, { shouldDirty: true, shouldValidate: true });
            setPickedEntry({ lemma, entryId });
            try {
                const data = await queryClient.fetchQuery(lookupQueryOptions({ language: lang, pos, query: lemma, entryId }));
                applyLookup(config.fields, data, form.getValues(), form.setValue);
            } catch {
                // Nothing to fill; the footer row shows the failed lookup.
            }
        };
        return {
            lang,
            pos,
            onPick: (suggestion) => void pickSuggestion(suggestion),
            onType: () => setPickedEntry(null),
        };
    }, [lang, pos, config, displayOnly, form, queryClient]);

    // Slice G: start from a draft word (see `draft` on the props). Once, on mount; `useRef` keeps it
    // once under React StrictMode's second effect run too.
    const draftApplied = useRef(false);
    useEffect(() => {
        if (!draft || !config || draftApplied.current) return;
        draftApplied.current = true;
        const endpoint = getAutocompleteEndpoint(lang, pos);
        const fill = { shouldDirty: true, shouldValidate: true };
        const result = toAutocompleteResult({ status: draft.status === 'error' ? 'not-found' : draft.status, cases: draft.cases });

        if (draft.status === 'found' || draft.status === 'partial') {
            applyLookup(config.fields, result, form.getValues(), form.setValue);
        } else {
            // Only the word (when its field is on show) and, for a noun, the gender the translation gave.
            if (endpoint) {
                const values = form.getValues();
                const name = activeQueryField(endpoint, config.fields, values);
                const field = config.fields.find((candidate) => candidate.name === name);
                if (field && (!field.visibleWhen || matchesVisibility(field.visibleWhen, values[field.visibleWhen.field]))) {
                    form.setValue(name, draft.word, fill);
                }
            }
            const gender = config.fields.find((field) => field.caseName === NounCases.genderDE || field.caseName === NounCases.genderES || field.caseName === NounCases.genderFR);
            if (draft.gender && gender?.kind === 'radio' && gender.options.some((option) => option.value === draft.gender)) {
                form.setValue(gender.name, draft.gender, fill);
            }
        }

        // The footer row looks the query up too. Give it this answer (it was chosen by gender: "die See"),
        // so it shows "applied" or the right notice, not a plain lookup's other entry. A failed lookup
        // is left out: the footer asks again.
        if (endpoint && draft.status !== 'error') {
            const values = form.getValues();
            const typed = values[activeQueryField(endpoint, config.fields, values)];
            for (const query of new Set([draft.word, typeof typed === 'string' ? typed : ''])) {
                if (query.trim() === '') continue;
                queryClient.setQueryData(lookupQueryOptions({ language: lang, pos, query }).queryKey, result);
            }
        }
    }, [draft, config, lang, pos, form, queryClient]);

    const cases = useMemo(
        () => (config ? fieldsToCases(config.fields, watched) : []),
        [config, watched],
    );

    // Fields the current form state would actually render, split in two
    // steps so the collapsed-card case count (below) can use the first
    // without the second: `branchFields` drops a `visibleWhen` mismatch only
    // (i.e. what a COMPLETE translation would persist for the branch this
    // form is currently on); `visibleFields` additionally drops an empty
    // non-required field in `displayOnly` — the pre-`buildLayoutItems` filter
    // `fieldLayout.ts`'s file header describes, so a hidden branch (Spanish
    // adjective gender, German adverb non-gradable) never leaves a blank cell
    // behind.
    const branchFields = useMemo(() => {
        if (!config) return [];
        return config.fields.filter(
            (field) => !field.visibleWhen || matchesVisibility(field.visibleWhen, watched[field.visibleWhen.field]),
        );
    }, [config, watched]);
    const visibleFields = useMemo(
        () =>
            branchFields.filter((field) => {
                // A field showing derived text (Estonian "kõige …" superlative, D20) has an empty value on purpose.
                if (isDerived(field, watched)) return true;
                // A checkbox is a form control: the read-only view shows its effect, not "true"/"false".
                if (displayOnly && field.kind === 'checkbox') return false;
                return !isHiddenInDisplayOnly(field, watched[field.name], displayOnly);
            }),
        [branchFields, watched, displayOnly],
    );

    const layoutItems = useMemo(() => buildLayoutItems(visibleFields), [visibleFields]);
    const isMobile = useIsMobile();
    const visibleColumns = isMobile ? MOBILE_VISIBLE_GRID_COLUMNS : DESKTOP_VISIBLE_GRID_COLUMNS;
    // The collapsed-card summary's denominator: how many cases a COMPLETE
    // translation on this branch would persist — mirrors `fieldsToCases`'
    // drop rules via the shared `isPersistedCaseField` (also used by
    // `review/completion.ts`'s ring, over the same field list shape).
    const expectedCaseCount = useMemo(
        () => branchFields.filter(isPersistedCaseField).length,
        [branchFields],
    );
    const completionState = useMemo(() => {
        if (!schema) return false;
        try {
            return schema.isValidSync(watched);
        } catch {
            return false;
        }
    }, [schema, watched]);

    const hasData = useMemo(() => (config ? fieldsHaveData(config.fields, watched) : false), [config, watched]);

    useEffect(() => {
        if (displayOnly) return;
        const sameBase = primaryCaseWord(pos, { language: lang, cases }).toLowerCase() === kept.base;
        onChange?.({ cases: sameBase ? [...cases, ...kept.cases] : cases, completionState, isDirty, hasData });
        // `onChange` intentionally excluded: the parent always passes an
        // equivalent closure (bound to this card's stable index), so
        // including it would re-fire this effect — and re-set the identical
        // parent state — on every parent render, without changing behaviour.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cases, kept, completionState, isDirty, hasData, displayOnly]);

    if (!config) {
        return (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">
                {t('wordRelated:wordFormSelector.languageNotAvailable')}
            </div>
        );
    }

    const autocompleteEndpoint = getAutocompleteEndpoint(lang, pos);
    const hasAutocomplete = autocompleteEndpoint !== undefined;
    const queryFieldName = autocompleteEndpoint ? activeQueryField(autocompleteEndpoint, config.fields, watched) : undefined;

    // Slice G: the draft's lookup failed; the line goes away once the user changes the word.
    const draftLookupFailed =
        draft?.status === 'error' && queryFieldName !== undefined && watched[queryFieldName] === draft.word;

    const langEntry = languageByLabel(lang);
    const headline = primaryCaseWord(pos, { language: lang, cases });
    const caseCountText = t('wordRelated:translationFormGeneric.caseCount', {
        value: cases.length,
        total: expectedCaseCount,
    });
    const summary = headline ? `${headline} · ${caseCountText}` : t('wordRelated:translationFormGeneric.emptyCard');

    /** A block that stacks in one column on a phone (never scrolls there). */
    const stacked = (item: GridLayoutItem) => isMobile && !!item.stackOnMobile;
    /** A block that wraps 2-up on a phone, some of its fields taking a whole row (never scrolls there). */
    const wrapped = (item: GridLayoutItem) => isMobile && !!item.wrapsOnMobile;

    return (
        <div
            className={cn('flex flex-col', !bare && 'overflow-hidden rounded-lg border bg-card')}
            style={bare ? undefined : { borderTopColor: langTint(lang), borderTopWidth: 2 }}
        >
            {!bare && (
                <div className="flex items-center justify-between gap-2 border-b border-border bg-background px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
                        <FlagIcon lang={lang} title={langEntry?.native ?? lang} />
                        <span className="shrink-0">{langEntry?.native ?? lang}</span>
                        {collapsed && <span className="hint truncate">{summary}</span>}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        {!displayOnly && !collapsed && (
                            <CompletionRing value={cases.length} total={expectedCaseCount} detail={caseCountText} />
                        )}
                        <button
                            type="button"
                            className="icon-btn"
                            aria-label={t(
                                collapsed
                                    ? 'wordRelated:translationFormGeneric.expand'
                                    : 'wordRelated:translationFormGeneric.collapse',
                            )}
                            title={t(
                                collapsed
                                    ? 'wordRelated:translationFormGeneric.expand'
                                    : 'wordRelated:translationFormGeneric.collapse',
                            )}
                            onClick={() => setCollapsed((prev) => !prev)}
                        >
                            {collapsed ? <CaretDownIcon size={16} /> : <CaretUpIcon size={16} />}
                        </button>
                    </div>
                </div>
            )}

            <Form {...form}>
                <div className={collapsed ? 'hidden' : 'flex flex-col'}>
                    <div className={cn('flex flex-col gap-3', !bare && 'p-4')}>
                        {layoutItems.map((item) => (
                            <Fragment
                                key={
                                    item.kind === 'field' ? item.field.name : item.fields.map((field) => field.name).join('|')
                                }
                            >
                                {groupHeadingsToPrint(visibleFields, item.index).map((heading) => (
                                    <p
                                        key={heading.heading}
                                        className={
                                            heading.level === 1
                                                ? 'mt-2 text-sm font-semibold text-foreground underline'
                                                : 'text-xs font-medium uppercase tracking-wide text-muted-foreground'
                                        }
                                    >
                                        {heading.heading}
                                    </p>
                                ))}
                                {item.kind === 'field' ? (
                                    <FieldRenderer
                                        field={item.field}
                                        displayOnly={displayOnly}
                                        autocompleteFieldName={queryFieldName}
                                        typeAhead={typeAhead}
                                        reserveMessageSpace={item.field.required}
                                    />
                                ) : (
                                    // `items-end`: the autocomplete trigger's bold label and 2px border make
                                    // its cell taller than its neighbours', so cells bottom-align — inputs
                                    // then share one bottom edge instead of drifting by the difference.
                                    // Only rows with a mandatory field use it (every autocomplete trigger is
                                    // mandatory); an optional row's cells are `self-start`, so a message
                                    // that takes its own line there cannot push a neighbour's input down.
                                    <GridScroller scrolls={!item.fitsRow && !stacked(item) && !wrapped(item) && item.columns.length > visibleColumns}>
                                    <div
                                        className={cn('grid items-end gap-x-4', displayOnly && isMobile ? 'gap-y-2' : 'gap-y-3')}
                                        style={
                                            item.fitsRow
                                                ? { gridTemplateColumns: `repeat(${item.columns.length}, minmax(0, 1fr))` }
                                                : stacked(item)
                                                ? { gridTemplateColumns: 'minmax(0, 1fr)' }
                                                : wrapped(item)
                                                  ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }
                                                  : {
                                                      gridTemplateColumns: `repeat(${item.columns.length}, minmax(0, ${
                                                          displayOnly && !isMobile ? DISPLAY_COLUMN_MAX_WIDTH : '1fr'
                                                      }))`,
                                                      width: gridWidth(item.columns.length, visibleColumns),
                                                  }
                                        }
                                    >
                                        {item.columnHeadings?.map((heading, columnIndex) => (
                                            <p
                                                key={`heading-${columnIndex}`}
                                                className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
                                            >
                                                {heading ?? ''}
                                            </p>
                                        ))}
                                        {item.cells.map((rowFields, rowIndex) => {
                                            // The whole row reserves message room when any field in it is mandatory.
                                            const reserveMessageSpace = rowFields.some((field) => field?.required);
                                            return rowFields.map((field, columnIndex) => (
                                                <div
                                                    key={`${rowIndex}-${columnIndex}`}
                                                    className={cn(
                                                        // A checkbox has no label row above it: bottom-aligned, it sits level with the
                                                        // controls of its neighbours (a radio's options), not with their labels.
                                                        !item.alignsTop && (reserveMessageSpace || field?.kind === 'checkbox') ? 'self-end' : 'self-start',
                                                        isMobile && field?.layout?.fullRowOnMobile && 'col-span-2',
                                                    )}
                                                >
                                                    {field && (
                                                        <FieldRenderer
                                                            field={field}
                                                            displayOnly={displayOnly}
                                                            // Verb pronouns (the tense grid's row labels) stay beside their value; every other label sits above it.
                                                            compact={displayOnly && isMobile && field.layout?.columnHeading !== undefined}
                                                            autocompleteFieldName={queryFieldName}
                                                            typeAhead={typeAhead}
                                                            reserveMessageSpace={reserveMessageSpace}
                                                        />
                                                    )}
                                                </div>
                                            ));
                                        })}
                                    </div>
                                    </GridScroller>
                                )}
                            </Fragment>
                        ))}
                    </div>
                    {!displayOnly && (hasAutocomplete || onClear || onRemove) && (
                        <div
                            className={cn(
                                'flex items-center justify-between gap-2',
                                !bare && 'border-t border-border bg-background px-4 py-2.5',
                            )}
                        >
                            <div className="min-w-0">
                                {draftLookupFailed && (
                                    <p className="mb-1 text-xs text-(--warning)" role="status" data-testid="draft-lookup-failed">
                                        {t('wordRelated:startFromWord.draftLookupFailed')}
                                    </p>
                                )}
                                {hasAutocomplete && <AutocompleteRow lang={lang} pos={pos} fields={config.fields} pickedEntry={pickedEntry} />}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                {onClear && (
                                    <Button type="button" variant="ghost" size="sm" onClick={onClear}>
                                        {t('common:buttons.clear')}
                                    </Button>
                                )}
                                {onRemove && (
                                    <Button
                                        type="button"
                                        variant="destructive"
                                        size="sm"
                                        onClick={onRemove}
                                        disabled={removeDisabled}
                                    >
                                        {t('common:buttons.remove')}
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </Form>
        </div>
    );
}
