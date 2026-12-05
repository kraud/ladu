/**
 * A corrected word in the table of "Incomplete" or "Not found": the word as it will be saved, with the
 * mark "ready" while the save stores it. It stays in its first tab, with its buttons (`WordActions`), so
 * that the user sees the progress and can change it again.
 */
import type { TFunction } from 'i18next';
import type { SummaryRow } from '../summary';
import { EkilexMark } from './EkilexMark';
import { MeaningMark } from './MeaningMark';
import type { WordTableRow } from './NewWordsTable';

export function correctedTableRow(t: TFunction, entry: SummaryRow, listLanguage: string): WordTableRow {
    return {
        row: entry.row,
        partOfSpeech: entry.partOfSpeech,
        forms: entry.forms,
        meaningMark: entry.meaning && <MeaningMark word={entry.word} meanings={[entry.meaning]} language={listLanguage} />,
        notes: entry.fromEkilex ? { Estonian: <EkilexMark /> } : undefined,
        done: entry.decision === 'skip' ? undefined : t('wordRelated:addWordsPage.summary.ready'),
    };
}
