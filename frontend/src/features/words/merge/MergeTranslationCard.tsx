/**
 * One translation on the merge screen, compact: the base form, the gender, the number of forms and
 * this user's practice. "Show all forms" opens the read-only view of the word page, so nothing that
 * a merge can delete is out of reach.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { MODIFIER_PILL } from '@/features/practice/modifierPill';
import { htmlLangByI18nCode, langTint } from '@/lib/language';
import { cn } from '@/lib/utils';
import { TranslationCard } from '../form-engine/TranslationCard';
import { genderClass } from '../review/genderClass';
import { formCount, genderOf, shownForm } from './translationSummary';
import type { MergePractice, TranslationBE } from '../types';
import type { PartOfSpeech } from '@/ts/enums';
import type { WordItem } from '@/ts/interfaces';

export interface MergeTranslationCardProps {
    pos: PartOfSpeech;
    translation: TranslationBE;
    practice?: MergePractice;
    /** The choice of the row deletes this translation. */
    deleted: boolean;
}

export function MergeTranslationCard({ pos, translation, practice, deleted }: MergeTranslationCardProps) {
    const { t, i18n } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const gender = genderOf(translation);
    const lastPracticed = practice?.lastPracticed ? new Date(practice.lastPracticed) : null;

    return (
        <div
            // A translation that goes: a gray card, and the language colour of its top line without the hue.
            className={cn(
                'flex min-w-0 flex-col items-start gap-1.5 rounded-lg border px-3 py-2',
                deleted ? 'bg-(--fg-soft2)' : 'bg-card',
            )}
            style={{
                borderTopColor: deleted ? `oklch(from ${langTint(translation.language)} l 0 h)` : langTint(translation.language),
                borderTopWidth: 2,
            }}
        >
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold break-words">
                <span className={cn(deleted && 'text-muted-foreground line-through')}>{shownForm(pos, translation)}</span>
                {gender && <span className={`gender-chip ${genderClass(gender) ?? ''}`}>{gender}</span>}
                {deleted && <span className="font-normal text-muted-foreground">({t('wordRelated:merge.discarded')})</span>}
            </p>
            <p className="meta">{t('wordRelated:merge.forms', { count: formCount(translation) })}</p>
            <p className="meta flex flex-wrap items-center gap-2">
                {practice ? (
                    <>
                        {practice.modifier && (
                            <span
                                className={cn(
                                    'inline-flex h-5 items-center rounded-full px-2 font-mono text-[12px] font-bold uppercase',
                                    MODIFIER_PILL[practice.modifier],
                                )}
                            >
                                {t(`practice:status.${practice.modifier}`)}
                            </span>
                        )}
                        {practice.knowledge !== null && (
                            <b>{t('practice:indicator.knowledge', { percent: Math.round(practice.knowledge) })}</b>
                        )}
                        {lastPracticed && (
                            <span>
                                {t('practice:indicator.lastPracticed', {
                                    date: lastPracticed.toLocaleDateString(htmlLangByI18nCode(i18n.language), { dateStyle: 'medium' }),
                                })}
                            </span>
                        )}
                    </>
                ) : (
                    t('wordRelated:merge.notPracticed')
                )}
            </p>
            <Button type="button" size="xs" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
                {t(expanded ? 'wordRelated:merge.hideForms' : 'wordRelated:merge.showForms')}
            </Button>
            {expanded && (
                <div className="w-full min-w-0 border-t border-border pt-2">
                    <TranslationCard
                        lang={translation.language}
                        pos={pos}
                        // The wire type has `string` case names; the server stores real ones only.
                        initialCases={translation.cases as WordItem[]}
                        displayOnly
                        bare
                    />
                </div>
            )}
        </div>
    );
}
