/**
 * The meanings of one word, as radio buttons (the pattern of the "Start from a word" preview): the sense,
 * how many similar senses the group holds, and the words in the target languages.
 */
import { useTranslation } from 'react-i18next';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { senseLine } from '@/features/words/start-from-word/senseText';
import type { SenseGroup } from '../types';
import { TargetWords } from './TargetWords';

export function MeaningPicker({
    word,
    groups,
    chosen,
    language,
    targetLanguages,
    onChoose,
}: {
    word: string;
    /** The groups of the row's part of speech, best first. */
    groups: SenseGroup[];
    chosen: string | undefined;
    language: string;
    targetLanguages: string[];
    onChoose: (groupId: string) => void;
}) {
    const { t } = useTranslation();
    return (
        <RadioGroup
            className="flex-col gap-3 border-t border-(--border) pt-3"
            aria-label={t('wordRelated:addWordsPage.meaning.group', { word })}
            value={chosen ?? ''}
            onValueChange={(value) => onChoose(String(value))}
        >
            {groups.map((group) => (
                <label key={group.id} className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <RadioGroupItem value={group.id} className="mt-0.5" />
                    <span className="flex min-w-0 flex-col gap-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                            {/* The dictionary's own text is English. */}
                            <span lang="en">{senseLine({ english: group.lemma, sense: group.sense }, language) || group.lemma}</span>
                            {group.senseCount > 1 && (
                                <span className="hint">{t('wordRelated:addWordsPage.meaning.similar', { count: group.senseCount - 1 })}</span>
                            )}
                        </span>
                        <TargetWords group={group} targetLanguages={targetLanguages} />
                    </span>
                </label>
            ))}
        </RadioGroup>
    );
}
