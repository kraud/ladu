/**
 * Asks about a word's meaning after an edit (`PUT /:id` answered with `meaningProposal`): keep the
 * old meaning or use the new one, with "Do not ask again for this word" (the lock).
 *
 * A `Dialog`, not an `alert-dialog`: Escape and a click outside close it without an answer. The
 * server then keeps the old meaning and asks again at the next such edit.
 *
 * Mount it only while there is a proposal, so the checkbox starts empty each time. The meanings are
 * dictionary data in English (`formatMeaning`); only the texts around them are translated.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatMeaning } from '../meaning';
import type { MeaningProposal } from '../types';

export interface MeaningChangeDialogProps {
    proposal: MeaningProposal;
    /** An answer is being saved: both buttons wait. */
    pending: boolean;
    onKeep: (lock: boolean) => void;
    onAccept: (lock: boolean) => void;
    /** Closed without an answer. */
    onClose: () => void;
}

export function MeaningChangeDialog({ proposal, pending, onKeep, onAccept, onClose }: MeaningChangeDialogProps) {
    const { t } = useTranslation();
    const [lock, setLock] = useState(false);

    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent showCloseButton={false}>
                <DialogHeader>
                    <DialogTitle>{t('wordRelated:meaningChange.title')}</DialogTitle>
                </DialogHeader>
                <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
                    <dt className="text-muted-foreground">{t('wordRelated:meaningChange.before')}</dt>
                    <dd lang="en" data-testid="meaning-before">
                        {formatMeaning(proposal.current)}
                    </dd>
                    <dt className="text-muted-foreground">{t('wordRelated:meaningChange.now')}</dt>
                    {proposal.proposed ? (
                        <dd lang="en" data-testid="meaning-now">
                            {formatMeaning(proposal.proposed)}
                        </dd>
                    ) : (
                        <dd>{t('wordRelated:meaningChange.noneFound')}</dd>
                    )}
                </dl>
                <label className="flex items-center gap-2">
                    <Checkbox checked={lock} onCheckedChange={(checked) => setLock(checked)} />
                    {t('wordRelated:meaningChange.doNotAskAgain')}
                </label>
                <DialogFooter>
                    <Button type="button" variant="outline" disabled={pending} onClick={() => onKeep(lock)}>
                        {t('wordRelated:meaningChange.keep')}
                    </Button>
                    <Button type="button" disabled={pending} onClick={() => onAccept(lock)}>
                        {t('wordRelated:meaningChange.useNew')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
