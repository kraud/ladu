/**
 * The words of a list, typed or pasted: a box for each finished word, and the text field where the cursor
 * is. A comma or Enter finishes a word. The boxes behave as normal text: ← at the start of the field (or
 * Backspace there) opens the word before as text, → at its end the word after, and a click opens a word.
 * Enter then goes back to the end; a comma starts a new word at that place. × removes a word. A word that
 * is not looked up as it is (a repeated one, one over the limit, a too long one) has a mark.
 *
 * `value` is plain text (`parseList` reads it): the words with ", " between them. The field is a textarea of
 * one row, not an input: an input drops the new lines of a list that comes with no paste event (a phone
 * keyboard's clipboard, a drop), and two words would become one.
 */
import { useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { WarningIcon, XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { IconTooltip } from '@/components/common/IconTooltip';
import { cn } from '@/lib/utils';
import { markWords, MAX_LIST_ITEMS, MAX_WORD_LENGTH, SEPARATOR } from '../parseList';

interface Editor {
    /** The finished words, without the one in the field. */
    words: string[];
    /** The place of the field among them. */
    at: number;
    /** The text of the field. */
    draft: string;
    /** The `value` that this state stands for. */
    value: string;
}

const clean = (parts: string[]) => parts.map((part) => part.trim()).filter(Boolean);

/** All entries, with the one in the field at its place. */
const entriesOf = ({ words, at, draft }: Omit<Editor, 'value'>) => clean([...words.slice(0, at), draft, ...words.slice(at)]);

const editorOf = (words: string[], at: number, draft: string): Editor => ({
    words,
    at,
    draft,
    value: entriesOf({ words, at, draft }).join(', '),
});

/** A new value from outside (a stored list, "Start over"): all words finished, the field at the end. */
function fromValue(value: string): Editor {
    const words = clean(value.split(SEPARATOR));
    return { words, at: words.length, draft: '', value };
}

/** The field and the text that sizes it must have the same letters. */
const FIELD_TEXT = 'py-1 text-base whitespace-pre md:text-sm';

export function WordListInput({
    id,
    value,
    placeholder,
    onChange,
}: {
    id: string;
    value: string;
    placeholder: string;
    onChange: (value: string) => void;
}) {
    const { t } = useTranslation();
    const [stored, setEditor] = useState(() => fromValue(value));
    const editor = stored.value === value ? stored : fromValue(value);
    if (editor !== stored) setEditor(editor);
    const { words, at, draft } = editor;

    const input = useRef<HTMLTextAreaElement>(null);
    /** Where the cursor must be after the next render: the field moves among the boxes. */
    const cursor = useRef<number>(undefined);
    useLayoutEffect(() => {
        if (cursor.current === undefined) return;
        input.current?.focus();
        input.current?.setSelectionRange(cursor.current, cursor.current);
        cursor.current = undefined;
    });

    function update(next: Editor, cursorAt?: number) {
        cursor.current = cursorAt;
        setEditor(next);
        if (next.value !== value) onChange(next.value);
    }

    /** Opens as text the word at `index` of the entries (the one in the field counts when it has text). */
    function open(index: number, side: 'start' | 'end') {
        const entries = entriesOf(editor);
        const word = entries[index]!;
        update(editorOf(entries.filter((_, i) => i !== index), index, word), side === 'start' ? 0 : word.length);
    }

    /** The index among the entries of the box at `index` of `words`. */
    const entryIndex = (index: number) => (index >= at && draft.trim() !== '' ? index + 1 : index);

    /** Enter: the word is finished, and the cursor is at the end of the list. */
    function finish() {
        const entries = entriesOf(editor);
        update(editorOf(entries, entries.length, ''), 0);
    }

    /** Finishes the parts at the place of the field; `rest` stays in it. */
    function insert(parts: string[], rest: string, cursorAt: number) {
        const added = clean(parts);
        update(editorOf([...words.slice(0, at), ...added, ...words.slice(at)], at + added.length, rest), cursorAt);
    }

    function type(text: string) {
        const parts = text.split(SEPARATOR);
        if (parts.length === 1) update(editorOf(words, at, text));
        // A comma in the text (a phone keyboard sends no key for it).
        else insert(parts.slice(0, -1), parts.at(-1)!.trimStart(), 0);
    }

    function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
        const text = event.clipboardData.getData('text');
        // A single word goes into the field as usual. A pasted list is finished to its last word.
        if (!SEPARATOR.test(text)) return;
        event.preventDefault();
        const { selectionStart, selectionEnd } = event.currentTarget;
        const whole = draft.slice(0, selectionStart ?? 0) + text + draft.slice(selectionEnd ?? draft.length);
        insert(whole.split(SEPARATOR), '', 0);
    }

    function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
        if (event.nativeEvent.isComposing) return;
        const { selectionStart: start, selectionEnd: end } = event.currentTarget;
        const atStart = start === 0 && end === 0;
        const atEnd = start === draft.length && end === draft.length;
        const before = at - 1;
        /** The entry after the field. */
        const after = draft.trim() === '' ? at : at + 1;

        if (event.key === 'Enter') finish();
        else if ((event.key === 'ArrowLeft' || event.key === 'Backspace') && atStart && at > 0) open(before, 'end');
        else if (event.key === 'ArrowRight' && atEnd && at < words.length) open(after, 'start');
        else return;
        event.preventDefault();
    }

    function remove(index: number) {
        update(editorOf(words.filter((_, i) => i !== index), index < at ? at - 1 : at, draft), draft.length);
    }

    const entries = entriesOf(editor);
    const marks = markWords(entries);
    const markText = {
        repeated: t('wordRelated:addWordsPage.paste.repeated'),
        overLimit: t('wordRelated:addWordsPage.paste.notUsed', { max: MAX_LIST_ITEMS }),
        tooLong: t('wordRelated:addWordsPage.paste.entryTooLong', { max: MAX_WORD_LENGTH }),
    };

    const box = (word: string, index: number) => {
        const mark = marks[entryIndex(index)];
        return (
            <li
                // The place is the identity: two boxes can have the same word.
                key={index}
                className={cn(
                    'flex max-w-full items-center rounded-md border border-(--border) bg-(--fg-soft) text-sm',
                    (mark === 'repeated' || mark === 'overLimit') && 'border-dashed text-(--muted)',
                    mark === 'tooLong' && 'border-(--danger)',
                )}
            >
                {mark && (
                    <IconTooltip
                        label={`${word}: ${markText[mark]}`}
                        text={markText[mark]}
                        className={cn('py-1 pl-2', mark === 'tooLong' ? 'text-(--danger)' : 'text-(--warning)')}
                    >
                        <WarningIcon size={13} weight="bold" aria-hidden />
                    </IconTooltip>
                )}
                <button
                    type="button"
                    className="min-w-0 cursor-text truncate py-1 pr-1 pl-2"
                    aria-label={t('wordRelated:addWordsPage.paste.editWord', { word })}
                    onClick={() => open(entryIndex(index), 'end')}
                >
                    {word}
                </button>
                <button
                    type="button"
                    className="cursor-pointer self-stretch rounded-r-md px-1.5 text-(--muted) hover:bg-muted hover:text-(--fg)"
                    aria-label={t('wordRelated:addWordsPage.paste.removeWord', { word })}
                    onClick={() => remove(index)}
                >
                    <XIcon size={12} weight="bold" aria-hidden />
                </button>
            </li>
        );
    };

    const middle = at < words.length;
    const field = (
        <li key="field" className={cn('grid max-w-full overflow-hidden', !middle && 'min-w-24 flex-1')}>
            {/* Among the boxes the field is as wide as its word: an unseen copy of the text gives the width. */}
            {middle && (
                <span aria-hidden="true" className={cn('invisible col-start-1 row-start-1 pr-1', FIELD_TEXT)}>
                    {draft}
                </span>
            )}
            <textarea
                rows={1}
                wrap="off"
                ref={input}
                id={id}
                value={draft}
                placeholder={words.length === 0 ? placeholder : undefined}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="enter"
                className={cn(
                    'col-start-1 row-start-1 w-0 min-w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground',
                    FIELD_TEXT,
                )}
                onChange={(event) => type(event.target.value)}
                onKeyDown={keyDown}
                onPaste={paste}
            />
        </li>
    );

    return (
        // A press on the empty room of the box goes to the field, as in a text area.
        <ul
            className="flex min-h-52 w-full cursor-text flex-wrap content-start items-center gap-1.5 rounded-md border border-input px-2 py-2 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-(--accent-soft) dark:bg-input/30"
            onMouseDown={(event) => {
                if (event.target !== event.currentTarget) return;
                event.preventDefault();
                input.current?.focus();
            }}
        >
            {words.slice(0, at).map((word, index) => box(word, index))}
            {field}
            {words.slice(at).map((word, index) => box(word, at + index))}
        </ul>
    );
}
