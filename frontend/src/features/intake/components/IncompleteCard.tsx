/**
 * One incomplete word of the list summary, in the form of the cards of the words that the user already has:
 * a table with the part of speech and what the dictionary gave in each language (a language with a problem is
 * marked), and the actions as large buttons at the side: "Complete in Add word", "Keep as is" and "Drop".
 * The card of a word that stays out (dropped or dismissed) is faded and struck through.
 * On a phone the buttons are below the table.
 */
import { Link } from '@tanstack/react-router';
import { ArrowCounterClockwiseIcon, PencilSimpleIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { partOfSpeechToRouteParam } from '@/lib/words';
import { cn } from '@/lib/utils';
import type { Lang, PartOfSpeech } from '@/ts/enums';
import type { IntakeAction } from '../intakeState';
import type { IncompleteRow } from '../summary';
import { NewWordsTable } from './NewWordsTable';

/** Five languages and the part of speech then fit beside the buttons from 921 px (long words wrap). */
const LANGUAGE_MIN_WIDTH = 92;

/** A large button with the icon above its label, as the choices of the cards of "Existing words". */
const ACTION = 'h-auto flex-1 flex-col gap-1.5 px-1.5 py-2 text-center text-[13px] leading-tight whitespace-normal';

/** The problem of one language, in words. */
function problemText(t: TFunction, entry: IncompleteRow, language: string): string {
    const status = entry.translations.find((translation) => translation.language === language)?.status;
    const key = status === 'not-found' ? 'noEntry' : status === 'error' ? 'lookupFailed' : 'missing';
    return t(`wordRelated:addWordsPage.summary.${key}`, { language: t(`common:languages.${language.toLowerCase()}`) });
}

/** The word of each language that the lookup gave, with the list word when it gave none. */
export function incompleteForms(entry: IncompleteRow, listLanguage: string): Partial<Record<Lang, string>> {
    const forms = Object.fromEntries(entry.translations.filter(({ word }) => word).map(({ language, word }) => [language, word]));
    return { [listLanguage]: entry.word, ...forms };
}

export function IncompleteCard({
    entry,
    language,
    languages,
    dismissed,
    dispatch,
}: {
    entry: IncompleteRow;
    /** The list language. */
    language: string;
    /** The columns, in the order of the account. */
    languages: Lang[];
    /** "Dismiss the incomplete words" is ticked: the word stays out, with no actions. */
    dismissed: boolean;
    dispatch: (action: IntakeAction) => void;
}) {
    const { t } = useTranslation();
    const { row, word, problems, canKeep } = entry;
    const partOfSpeech = row.partOfSpeech as PartOfSpeech;
    const out = row.dropped || dismissed;
    // `_word` is a problem of the whole word (too few languages): "Keep as is" is then off, with the reason.
    const flags = Object.fromEntries(
        Object.keys(problems).filter((name) => name !== '_word').map((name) => [name, problemText(t, entry, name)]),
    );
    const drop = (
        <Button
            type="button"
            variant="outline"
            className={ACTION}
            aria-label={t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undoWord' : 'dropWord'}`, { word })}
            onClick={() => dispatch({ type: 'drop', rowId: row.id })}
        >
            {row.dropped ? <ArrowCounterClockwiseIcon size={18} aria-hidden /> : <XIcon size={18} aria-hidden />}
            {t(`wordRelated:addWordsPage.partOfSpeech.${row.dropped ? 'undo' : 'drop'}`)}
        </Button>
    );

    return (
        <li data-testid="summary-row">
            {/* The table shows it by the fade and the line; a screen reader gets it in words. */}
            {out && (
                <span className="sr-only">
                    {t(`wordRelated:addWordsPage.${row.dropped ? 'partOfSpeech.dropped' : 'meaning.notSaved'}`)}
                </span>
            )}
            <div className="flex max-[920px]:flex-col">
                <div className={cn('min-w-0 flex-1', out && 'opacity-50 [&_td]:line-through [&_td>span]:line-through')}>
                    <NewWordsTable
                        entries={[{ row, partOfSpeech, forms: incompleteForms(entry, language), flags }]}
                        language={language}
                        languages={languages}
                        languageMinWidth={LANGUAGE_MIN_WIDTH}
                    />
                </div>
                {(row.dropped || !dismissed) && (
                    <div className="flex w-[272px] shrink-0 flex-col gap-2 border-l border-(--border) p-3 max-[920px]:w-full max-[920px]:border-t max-[920px]:border-l-0">
                        <div className="flex min-h-[76px] flex-1 gap-2">
                            {!row.dropped && (
                                <>
                                    <Link
                                        to="/addWord/{-$partOfSpeech}"
                                        params={{ partOfSpeech: partOfSpeechToRouteParam(partOfSpeech) }}
                                        search={{ intake: row.id }}
                                        aria-label={t('wordRelated:addWordsPage.complete.completeWord', { word })}
                                        className={cn(buttonVariants({ variant: 'outline' }), ACTION)}
                                    >
                                        <PencilSimpleIcon size={18} aria-hidden />
                                        {t('wordRelated:addWordsPage.complete.button')}
                                    </Link>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className={ACTION}
                                        disabled={!canKeep}
                                        aria-label={t('wordRelated:addWordsPage.summary.keepWord', { word })}
                                        onClick={() => dispatch({ type: 'keepAsIs', rowId: row.id })}
                                    >
                                        <PlusIcon size={18} aria-hidden />
                                        {t('wordRelated:addWordsPage.summary.keep')}
                                    </Button>
                                </>
                            )}
                            {drop}
                        </div>
                        {/* Why "Keep as is" is off. */}
                        {!row.dropped && !canKeep && (
                            <p className="text-center text-xs text-(--muted)">{t('wordRelated:addWordsPage.summary.needTwo')}</p>
                        )}
                    </div>
                )}
            </div>
        </li>
    );
}
