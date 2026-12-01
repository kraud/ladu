/**
 * Backend error -> i18n key, mirroring `features/auth/errors.ts`. Every
 * message below is a verbatim `throw new Error(...)` from
 * `wordController.ts` (`getWordById` / `createWord` / `updateWord` /
 * `getWordsSimplified` / `deleteManyWords` / `cloneWord`) or from
 * `services/words/merge.ts`. The client already gates PoS +
 * >= 2 translations before submit, and the bulk action bar hides Delete for a
 * selection with a word of someone else, so most of these are
 * defence-in-depth, not the expected path.
 */
import { getApiErrorMessage } from '@/api/types';
import { demoCodeErrorKey } from '@/features/demo/errors';

export const GENERIC_ERROR_KEY = 'common:errors.somethingWrong';

const MESSAGE_TO_KEY: Record<string, string> = {
    'Word not found': 'wordRelated:apiErrors.wordNotFound',
    'User not authorized': 'wordRelated:apiErrors.notAuthorized',
    'Please add part of speech': 'wordRelated:apiErrors.missingPartOfSpeech',
    'Please add 2 or more translations': 'wordRelated:apiErrors.notEnoughTranslations',
    'Invalid cursor': 'wordRelated:apiErrors.invalidCursor',
    'No word IDs provided': 'wordRelated:apiErrors.noWordIdsProvided',
    'Some words are missing': 'wordRelated:apiErrors.someWordsMissing',
    'Invalid merge request': 'wordRelated:apiErrors.invalidMerge',
    'Words have different parts of speech': 'wordRelated:apiErrors.differentPartsOfSpeech',
    'Invalid merge choice': 'wordRelated:apiErrors.invalidMergeChoice',
    'Merge pair not found': 'wordRelated:apiErrors.mergePairNotFound',
    'You already own this word': 'wordRelated:apiErrors.alreadyOwned',
    'You already have a copy of this word': 'wordRelated:apiErrors.alreadyCloned',
    'User not authorized to delete at least one of the words':
        'wordRelated:apiErrors.notAuthorizedToDeleteSome',
};

/** The i18n key for whatever the backend threw. Never throws; always returns a key. */
export function wordErrorKey(error: unknown): string {
    // A demo's word cap (create or copy) carries a code, not a known message.
    const demoKey = demoCodeErrorKey(error);
    if (demoKey) return demoKey;
    const message = getApiErrorMessage(error);
    if (message && message in MESSAGE_TO_KEY) return MESSAGE_TO_KEY[message];
    return GENERIC_ERROR_KEY;
}
