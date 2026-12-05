/**
 * One incomplete word of the list summary, in the form of the cards of the words that the user already has:
 * a table with what the dictionary gave in each language (a language with a problem is marked), the problems
 * below it, and the actions as large buttons at the side: "Complete in Add word", "Keep as is" and "Drop".
 * On a phone the buttons are below the table.
 */
import { Link } from '@tanstack/react-router';
import { ArrowCounterClockwiseIcon, PencilSimpleIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { partOfSpeechLabelKey, partOfSpeechToRouteParam } from '@/lib/words';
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
    if (language === '_word') return t('wordRelated:addWordsPage.summary.needTwo');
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
    const reasons = Object.keys(problems).map((name) => problemText(t, entry, name));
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <span className={cn('break-words font-medium', row.dropped && 'text-(--muted) line-through')}>{word}</span>
                <span className="hint">{t(partOfSpeechLabelKey(partOfSpeech))}</span>
                {dismissed && !row.dropped && <span className="hint">{t('wordRelated:addWordsPage.meaning.notSaved')}</span>}
                {row.dropped && <span className="hint">{t('wordRelated:addWordsPage.partOfSpeech.dropped')}</span>}
            </div>
            <div className="flex border-t border-(--border) max-[920px]:flex-col">
                <div className={cn('flex min-w-0 flex-1 flex-col', row.dropped && 'opacity-50')}>
                    <NewWordsTable
                        entries={[{ row, partOfSpeech, forms: incompleteForms(entry, language), flags }]}
                        language={language}
                        languages={languages}
                        languageMinWidth={LANGUAGE_MIN_WIDTH}
                    />
                    <div className="mt-auto flex flex-col items-center border-t border-(--border) px-4 py-2.5 text-center text-[13px] text-(--muted)">
                        {reasons.map((reason) => (
                            <span key={reason}>{reason}</span>
                        ))}
                    </div>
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
                        {/* Why "Keep as is" is off, when the problems below the table do not say it. */}
                        {!row.dropped && !canKeep && !problems._word && (
                            <p className="text-center text-xs text-(--muted)">{t('wordRelated:addWordsPage.summary.needTwo')}</p>
                        )}
                    </div>
                )}
            </div>
        </li>
    );
}
