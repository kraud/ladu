/**
 * A tap on a word of the text panel leads to the card or row of that word on the stage: scroll to it, move the focus
 * to it, and blink it (`data-flash`, in `globals.css`). With `prefers-reduced-motion` the scroll is instant and the
 * blink is a steady outline. A stage marks its cards with `data-intake-row="<row id>"` and `tabIndex={-1}`.
 * Returns false when the stage has no such card.
 */
export function showCard(rowId: string): boolean {
    const card = [...document.querySelectorAll<HTMLElement>('[data-intake-row]')].find((element) => element.dataset.intakeRow === rowId);
    if (!card) return false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // Missing in jsdom.
    card.scrollIntoView?.({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    card.focus({ preventScroll: true });
    // Taking the attribute off first lets a second tap on the same card blink again.
    card.removeAttribute('data-flash');
    void card.offsetWidth;
    card.setAttribute('data-flash', '');
    window.setTimeout(() => card.removeAttribute('data-flash'), reduced ? 2000 : 1500);
    return true;
}
