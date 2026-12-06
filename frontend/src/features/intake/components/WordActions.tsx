/**
 * The actions of a word of "Incomplete" and "Not found" on the list summary, as large buttons with the icon
 * above the label (as the choices of the cards of "Existing"). The buttons keep their places in each state,
 * and the active one is selected (dark fill and a check mark):
 * - "Complete" opens Add word; on a completed word it is "Edit", selected.
 * - "Keep as is" (only "Incomplete") saves the word without the languages that have a problem; a second press
 *   takes that back. On a completed word it is "Keep original": after a confirm, what the user wrote is gone
 *   and the word is kept as is.
 * - "Drop" leaves the word out; a second press takes that back. The other buttons wait until then.
 */
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckIcon, PencilSimpleIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { partOfSpeechToRouteParam } from '@/lib/words';
import { cn } from '@/lib/utils';
import type { PartOfSpeech } from '@/ts/enums';
import type { IntakeAction } from '../intakeState';
import { kindSearch, useIntakeKind } from '../intakeKind';
import type { IntakeRow } from '../types';

// Equal widths in each state and UI language: a long word ("Vervollständigen") is hyphenated by the page language.
const WORD_ACTION = 'h-auto min-w-0 flex-1 basis-0 flex-col gap-1.5 px-1 py-2 text-center text-[13px] leading-tight wrap-break-word hyphens-auto whitespace-normal [&:lang(de)]:text-[11px]';

export function WordActions({
    row,
    word,
    canKeep,
    dispatch,
}: {
    row: IntakeRow;
    word: string;
    /** "Keep as is" is possible. No value: the word has no such button ("Not found"). */
    canKeep?: boolean;
    dispatch: (action: IntakeAction) => void;
}) {
    const { t } = useTranslation();
    const kind = useIntakeKind();
    const [confirming, setConfirming] = useState(false);
    const dropped = Boolean(row.dropped);
    const completed = Boolean(row.completed);
    const kept = !dropped && !completed && Boolean(row.asIs);
    /** "Edit" is selected. */
    const edited = completed && !dropped;

    const completeLabel = t(`wordRelated:addWordsPage.complete.${completed ? 'editWord' : 'completeWord'}`, { word });
    const completeContent = (
        <>
            {edited ? <CheckIcon size={18} weight="bold" aria-hidden /> : <PencilSimpleIcon size={18} aria-hidden />}
            {t(`wordRelated:addWordsPage.complete.${completed ? 'edit' : 'button'}`)}
        </>
    );

    return (
        <div className="flex w-full flex-col gap-2">
            <div className="flex min-h-[76px] gap-2">
                {/* Add word needs a part of speech. */}
                {row.partOfSpeech && !dropped ? (
                    <Link
                        to="/addWord/{-$partOfSpeech}"
                        params={{ partOfSpeech: partOfSpeechToRouteParam(row.partOfSpeech as PartOfSpeech) }}
                        search={{ intake: row.id, ...kindSearch(kind) }}
                        aria-label={completeLabel}
                        className={cn(buttonVariants({ variant: edited ? 'default' : 'outline' }), WORD_ACTION)}
                    >
                        {completeContent}
                    </Link>
                ) : (
                    <Button type="button" variant="outline" className={WORD_ACTION} disabled aria-label={completeLabel}>
                        {completeContent}
                    </Button>
                )}
                {canKeep !== undefined && (
                    <Button
                        type="button"
                        variant={kept ? 'default' : 'outline'}
                        className={WORD_ACTION}
                        disabled={dropped || !canKeep}
                        // "Keep original" is an action, not a state.
                        aria-pressed={completed ? undefined : kept}
                        aria-label={t(`wordRelated:addWordsPage.summary.${completed ? 'keepOriginalWord' : 'keepWord'}`, { word })}
                        onClick={() => (completed ? setConfirming(true) : dispatch({ type: 'keepAsIs', rowId: row.id }))}
                    >
                        {kept ? <CheckIcon size={18} weight="bold" aria-hidden /> : <PlusIcon size={18} aria-hidden />}
                        {t(`wordRelated:addWordsPage.summary.${completed ? 'keepOriginal' : 'keep'}`)}
                    </Button>
                )}
                <Button
                    type="button"
                    variant={dropped ? 'default' : 'outline'}
                    className={WORD_ACTION}
                    aria-pressed={dropped}
                    aria-label={t('wordRelated:addWordsPage.partOfSpeech.dropWord', { word })}
                    onClick={() => dispatch({ type: 'drop', rowId: row.id })}
                >
                    {dropped ? <CheckIcon size={18} weight="bold" aria-hidden /> : <XIcon size={18} aria-hidden />}
                    {t('wordRelated:addWordsPage.partOfSpeech.drop')}
                </Button>
            </div>
            {/* Why "Keep as is" is off. */}
            {!dropped && canKeep === false && (
                <p className="text-center text-xs text-(--muted)">{t('wordRelated:addWordsPage.summary.needTwo')}</p>
            )}
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={t('wordRelated:addWordsPage.summary.keepOriginalTitle', { word })}
                description={t('wordRelated:addWordsPage.summary.keepOriginalText')}
                confirmLabel={t('wordRelated:addWordsPage.summary.keepOriginal')}
                onConfirm={() => {
                    setConfirming(false);
                    dispatch({ type: 'keepOriginal', rowId: row.id });
                }}
            />
        </div>
    );
}
