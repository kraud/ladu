/**
 * "Start from a text" (word intake): the card next to "Start from a word" on `/addWord`. It only leads to
 * `/add-words-from-text`: a heading, and an outline button that is a link.
 */
import { Link } from '@tanstack/react-router';
import { TextAaIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { StartCardHeading } from './StartCardHeading';

export function StartFromTextCard() {
    const { t } = useTranslation();
    return (
        <section data-testid="start-from-text" className="flex w-full flex-col gap-3 rounded-xl border border-(--border) p-4">
            <StartCardHeading
                icon={TextAaIcon}
                iconTestId="start-text-icon"
                title={t('wordRelated:startFromText.title')}
                description={t('wordRelated:startFromText.description')}
            />
            <Link to="/add-words-from-text" className={cn(buttonVariants({ variant: 'outline' }), 'mt-auto self-start')}>
                {t('wordRelated:startFromText.button')}
            </Link>
        </section>
    );
}
