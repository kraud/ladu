/**
 * The incomplete words of the list summary in one table with one header (`NewWordsTable`): what the dictionary
 * gave in each language (a language with a problem is marked), and for each word the actions as large buttons
 * in a last column: "Complete in Add word", "Keep as is" and "Drop". On a phone the buttons are below the row.
 * A word that stays out (dropped or dismissed) is faded and struck through.
 */
import type { ReactNode } from 'react';
import { PlusIcon } from '@phosphor-icons/react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/lib/useMediaQuery';
import type { Lang } from '@/ts/enums';
import { chosenGroup, type IntakeAction } from '../intakeState';
import type { IncompleteRow } from '../summary';
import { MeaningMark } from './MeaningMark';
import { NewWordsTable } from './NewWordsTable';
import { WORD_ACTION } from './wordAction';
import { CompleteAction, DropAction } from './WordActions';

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

export function IncompleteTable({
    entries,
    language,
    languages,
    dismissed,
    dismissAll,
    dispatch,
}: {
    entries: IncompleteRow[];
    /** The list language. */
    language: string;
    /** The columns, in the order of the account. */
    languages: Lang[];
    /** "Dismiss all" is ticked: the words stay out, with no actions. */
    dismissed: boolean;
    /** The tick itself: in the header of the button column; on a phone in a row above the table. */
    dismissAll: ReactNode;
    dispatch: (action: IntakeAction) => void;
}) {
    const { t } = useTranslation();
    const isMobile = useIsMobile();

    const meaningMark = (entry: IncompleteRow) => {
        const group = chosenGroup(entry.row);
        return group && <MeaningMark word={entry.word} meanings={[group]} language={language} />;
    };
    const rows = entries.map((entry) => ({
        ...entry,
        meaningMark: meaningMark(entry),
        partOfSpeech: entry.row.partOfSpeech as string,
        forms: incompleteForms(entry, language),
        // `_word` is a problem of the whole word (too few languages): "Keep as is" is then off, with the reason.
        flags: Object.fromEntries(
            Object.keys(entry.problems).filter((name) => name !== '_word').map((name) => [name, problemText(t, entry, name)]),
        ),
        out: entry.row.dropped
            ? t('wordRelated:addWordsPage.partOfSpeech.dropped')
            : dismissed
              ? t('wordRelated:addWordsPage.meaning.notSaved')
              : undefined,
    }));
    /** A dismissed word that is not dropped has nothing to do. */
    const hasActions = (entry: IncompleteRow) => Boolean(entry.row.dropped) || !dismissed;

    const actions = ({ row, word, canKeep }: IncompleteRow) => (
        <div className="flex w-full flex-col gap-2">
            <div className="flex min-h-[76px] gap-2">
                {!row.dropped && (
                    <>
                        <CompleteAction rowId={row.id} word={word} partOfSpeech={row.partOfSpeech} />
                        <Button
                            type="button"
                            variant="outline"
                            className={WORD_ACTION}
                            disabled={!canKeep}
                            aria-label={t('wordRelated:addWordsPage.summary.keepWord', { word })}
                            onClick={() => dispatch({ type: 'keepAsIs', rowId: row.id })}
                        >
                            <PlusIcon size={18} aria-hidden />
                            {t('wordRelated:addWordsPage.summary.keep')}
                        </Button>
                    </>
                )}
                <DropAction word={word} dropped={!!row.dropped} onClick={() => dispatch({ type: 'drop', rowId: row.id })} />
            </div>
            {/* Why "Keep as is" is off. */}
            {!row.dropped && !canKeep && (
                <p className="text-center text-xs text-(--muted)">{t('wordRelated:addWordsPage.summary.needTwo')}</p>
            )}
        </div>
    );
    const cell = (entry: IncompleteRow) => (hasActions(entry) ? actions(entry) : null);

    return (
        <>
            {isMobile && dismissAll && <div className="border-b border-(--border) px-4 py-2.5">{dismissAll}</div>}
            <NewWordsTable
                entries={rows}
                language={language}
                languages={languages}
                // A column beside the words would be off the screen of a phone.
                line={isMobile ? cell : undefined}
                // With no button in any row, only the header of the column stays, narrow, with the tick.
                aside={!isMobile && entries.some(hasActions) ? cell : undefined}
                asideHeader={isMobile ? undefined : dismissAll}
            />
        </>
    );
}
