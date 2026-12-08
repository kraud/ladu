/**
 * Add word in list mode (`/addWord?intake=<row id>`, with `kind=text` for a text): one word of a pasted list or text.
 * "Add to list" saves nothing: it keeps the word in the stored list, checks it for duplicates, and returns to
 * `/add-words` (or `/add-words-from-text`).
 */
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { findWordMatches } from '@/features/words/api';
import { WordForm } from '@/features/words/form-engine/WordForm';
import type { WordFormValues } from '@/features/words/form-engine/useWordFormState';
import { matchesBody } from '@/features/words/matchDraft';
import type { CreateWordBody, UpdateWordBody } from '@/features/words/types';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { useAuthStore } from '@/stores/authStore';
import { completeRow, type Handoff } from '../handoff';
import { intakePath } from '../intakeKind';
import type { CompletedWord } from '../types';

export function CompleteWordPage({ handoff }: { handoff: Handoff }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const userId = useAuthStore((s) => s.user?.id) ?? '';
    const { rowId, mode, draft, completed } = handoff;
    const partOfSpeech = handoff.partOfSpeech as PartOfSpeech;
    const meaning = draft?.meaning ?? completed?.meaning;
    const backToList = () => void navigate({ to: intakePath(mode) });

    const addToList = useMutation({
        mutationFn: async (word: Omit<CompletedWord, 'matches'>) => {
            const body = matchesBody({ partOfSpeech, translations: word.translations, meaning });
            return { ...word, matches: body ? (await findWordMatches(body)).matches : [] };
        },
        onSuccess: (word) => {
            completeRow(userId, rowId, word, mode);
            toast.success(t('wordRelated:addWordsPage.complete.added'));
            backToList();
        },
        // Without the check the list could save a duplicate: the word stays in the form.
        onError: () => toast.error(t('wordRelated:addWordsPage.complete.failed')),
    });

    function submit(body: CreateWordBody | UpdateWordBody) {
        const { translations, clue } = body as CreateWordBody;
        addToList.mutate({ partOfSpeech, translations, ...(clue ? { clue } : {}), ...(meaning ? { meaning } : {}) });
    }

    return (
        <WordForm
            mode="create"
            defaultPartOfSpeech={partOfSpeech}
            initialDraft={draft}
            initialValues={completed && {
                partOfSpeech,
                translations: completed.translations as WordFormValues['translations'],
                clue: completed.clue,
                meaning: completed.meaning,
            }}
            listMode={{ onLeave: backToList }}
            onSubmit={submit}
            // `isSuccess`: the form is still on the screen while the list loads.
            submitting={addToList.isPending || addToList.isSuccess}
            header={({ requestLeave }) => (
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        className="icon-btn"
                        aria-label={t('wordRelated:addWordsPage.complete.back')}
                        title={t('wordRelated:addWordsPage.complete.back')}
                        onClick={requestLeave}
                    >
                        <ArrowLeftIcon size={18} />
                    </button>
                    <div className="flex flex-col gap-1">
                        <h1 className="h1">{t('wordRelated:addWordPage.title', { currentPoS: t(partOfSpeechLabelKey(partOfSpeech)) })}</h1>
                        <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.complete.note')}</p>
                    </div>
                </div>
            )}
        />
    );
}
