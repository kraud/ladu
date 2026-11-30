/**
 * "Merge with…" on the word page: which of the user's own words is the same as this one? First the
 * words that the matcher finds, then a search of the own words of the same type
 * (.context/plans/word-intake-1-duplicates-merge.md, DM-6 and O-6).
 */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { UI_LANGUAGES } from '@/lib/language';
import { useDebouncedCallback } from '@/lib/useDebouncedCallback';
import { useAuthStore } from '@/stores/authStore';
import { formsLabel } from '../formsLabel';
import { useWordDuplicates, useWordsInfinite } from '../hooks';
import type { WordBE, WordSimpleBE } from '../types';

const SEARCH_DEBOUNCE_MS = 300;
const MAX_RESULTS = 10;

const formsOf = (row: WordSimpleBE) =>
    Object.fromEntries(UI_LANGUAGES.map(({ key, label }) => [label, row[`data${key}`]]));

export interface MergeWithDialogProps {
    word: WordBE;
    onClose: () => void;
    onPick: (wordId: string) => void;
}

export function MergeWithDialog({ word, onClose, onPick }: MergeWithDialogProps) {
    const { t } = useTranslation();
    const userLanguages = useAuthStore((s) => s.user?.languages) ?? [];
    const searchId = useId();
    const [query, setQuery] = useState('');
    const settled = useDebouncedCallback(query, SEARCH_DEBOUNCE_MS);

    const duplicates = useWordDuplicates(word);
    // One more than shown: the list can hold this word itself.
    const search = useWordsInfinite({ q: settled, owner: 'me', pos: [word.partOfSpeech] }, MAX_RESULTS + 1);
    const results = (search.data?.pages[0]?.items ?? []).filter((row) => row.id !== word.id).slice(0, MAX_RESULTS);

    const list = (items: { id: string; label: string }[]) => (
        <ul className="flex flex-col gap-1.5">
            {items.map((item) => (
                <li key={item.id}>
                    <Button
                        type="button"
                        variant="outline"
                        className="h-auto min-h-9 w-full justify-start py-1.5 text-left break-words whitespace-normal"
                        onClick={() => onPick(item.id)}
                    >
                        {item.label}
                    </Button>
                </li>
            ))}
        </ul>
    );
    const status = (key: 'loading' | 'failed' | 'noMatches' | 'noResults') => (
        <p className="meta">{t(`wordRelated:mergeWith.${key}`)}</p>
    );

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-h-[85dvh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{t('wordRelated:mergeWith.title')}</DialogTitle>
                    <DialogDescription>{t('wordRelated:mergeWith.description')}</DialogDescription>
                </DialogHeader>

                <section className="flex flex-col gap-2" data-testid="merge-with-matches">
                    <h3 className="eyebrow">{t('wordRelated:mergeWith.matches')}</h3>
                    {duplicates.isPending
                        ? status('loading')
                        : duplicates.isError
                          ? status('failed')
                          : duplicates.data.matches.length === 0
                            ? status('noMatches')
                            : list(
                                  duplicates.data.matches.map((match) => ({
                                      id: match.word.id,
                                      label: formsLabel(match.word.forms, userLanguages),
                                  })),
                              )}
                </section>

                <section className="flex flex-col gap-2" data-testid="merge-with-search">
                    <Label htmlFor={searchId}>{t('wordRelated:mergeWith.search')}</Label>
                    <Input id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
                    {search.isPending
                        ? status('loading')
                        : search.isError
                          ? status('failed')
                          : results.length === 0
                            ? status('noResults')
                            : list(results.map((row) => ({ id: row.id, label: formsLabel(formsOf(row), userLanguages) })))}
                </section>
            </DialogContent>
        </Dialog>
    );
}
