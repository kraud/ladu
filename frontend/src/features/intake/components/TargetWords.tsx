/** The word of a meaning in each target language, with its flag; says so when a language has none. */
import { useTranslation } from 'react-i18next';
import { FlagIcon } from '@/components/common/FlagIcon';
import { wordWithGender } from '@/features/words/start-from-word/senseText';
import { languageByLabel } from '@/lib/language';
import type { SenseGroup } from '../types';

export function TargetWords({ group, targetLanguages }: { group: SenseGroup; targetLanguages: string[] }) {
    const { t } = useTranslation();
    return (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {targetLanguages.map((language) => {
                const word = group.words[language]?.[0];
                const name = languageByLabel(language)?.native ?? language;
                return (
                    <span key={language} className="flex items-center gap-1.5">
                        <FlagIcon lang={language} title={name} />
                        {word ? (
                            <span>{wordWithGender(word)}</span>
                        ) : (
                            <span className="hint">
                                {language === 'Estonian' && group.ekilexNeeded
                                    ? t('wordRelated:addWordsPage.meaning.ekilex')
                                    : t('wordRelated:addWordsPage.meaning.noWord', { language: t(`common:languages.${language.toLowerCase()}`) })}
                            </span>
                        )}
                    </span>
                );
            })}
        </span>
    );
}
