/**
 * A tap on a word of the text panel leads to the card or row of that word on the stage: scroll to it, move the focus
 * to it, and blink it (`data-flash`, in `globals.css`). With `prefers-reduced-motion` the scroll is instant and the
 * blink is a steady outline. A stage marks its cards with `data-intake-row="<row id>"` and `tabIndex={-1}`.
 * Returns false when the stage has no such card.
 */
export function showCard(rowId: string): boolean {
    const card = [...document.querySelectorAll<HTMLElement>('[data-intake-row]')].find((element) => element.dataset.intakeRow === rowId);
    if (!card) return false;
    scrollTo(card);
    card.focus({ preventScroll: true });
    blink(card);
    return true;
}

const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function scrollTo(element: HTMLElement): void {
    // `scrollIntoView` is missing in jsdom.
    element.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

function blink(element: HTMLElement): void {
    // Taking the attribute off first lets a second tap on the same element blink again.
    element.removeAttribute('data-flash');
    void element.offsetWidth;
    element.setAttribute('data-flash', '');
    window.setTimeout(() => element.removeAttribute('data-flash'), reducedMotion() ? 2000 : 1500);
}

/**
 * The way back: a tap on a word of a stage leads to that word in the text panel. The panel marks each of its words with
 * `data-row="<extract row id>"` and, on the stages with cards, `data-card="<card id>"`. Scroll to the first place
 * (the panel scrolls, not the page) and blink all places. The focus stays where it is. Returns false when the
 * text has no such word (the panel is not drawn, or the word is not ticked).
 */
export function showWordInText(target: { rowId: string } | { cardId: string }): boolean {
    const [attribute, value] = 'rowId' in target ? (['row', target.rowId] as const) : (['card', target.cardId] as const);
    const places = [...document.querySelectorAll<HTMLElement>('[data-testid="text-panel"] [data-row]')].filter(
        (element) => element.getAttribute(`data-${attribute}`) === value,
    );
    if (places.length === 0) return false;
    scrollTo(places[0]);
    places.forEach(blink);
    return true;
}
