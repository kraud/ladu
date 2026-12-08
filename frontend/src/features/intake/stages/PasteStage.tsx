/**
 * Stage 1 of `/add-words` and `/add-words-from-text` ("Input"): the language of the list, "Auto-select" or one
 * part of speech, the languages to add, and the words. The main button asks the dictionary (the page makes the
 * call). List page: "Find words". Text page: "Get words automatically" starts the automatic run, and its caret has
 * "Go through the steps", which only finds the words; `progress` says which part runs.
 * The mode is the page: "Word list" (a box of words) or "Text" (a text box with a counter; a text always uses
 * "Auto-select", so the part-of-speech select is hidden). A link goes to the other page.
 */
import { Link } from '@tanstack/react-router';
import { ArrowUUpLeftIcon, ListPlusIcon, MagnifyingGlassIcon, SparkleIcon, TextAaIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { FlagIcon } from '@/components/common/FlagIcon';
import { LanguagePicker } from '@/components/common/LanguagePicker';
import { SplitButton } from '@/components/common/SplitButton';
import { StickyFooter } from '@/components/common/StickyFooter';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { DRAFT_PARTS_OF_SPEECH } from '@/features/words/start-from-word/StartFromWord';
import { htmlLangByI18nCode, languageByLabel } from '@/lib/language';
import { cn } from '@/lib/utils';
import { partOfSpeechLabelKey } from '@/lib/words';
import type { PartOfSpeech } from '@/ts/enums';
import { WordListInput } from '../components/WordListInput';
import { ESTONIAN_SLOW_WORDS } from '../api';
import { MAX_TEXT_CHARACTERS, roughWordCount } from '../chooseWords';
import { AUTO, rememberLanguage, type IntakeAction } from '../intakeState';
import { MAX_LIST_ITEMS, MAX_WORD_LENGTH, parseList } from '../parseList';
import type { IntakeState } from '../types';

export function PasteStage({
    state,
    dispatch,
    accountLanguages,
    pending,
    failed,
    onFind,
    onSteps,
    onRetry = onFind,
    progress,
    onReturn,
}: {
    state: IntakeState;
    dispatch: (action: IntakeAction) => void;
    accountLanguages: string[];
    pending: boolean;
    failed: boolean;
    onFind: () => void;
    /** Text mode: find the words only, and go on by hand. */
    onSteps?: () => void;
    /** "Try again" of the alert; by default `onFind`. */
    onRetry?: () => void;
    /** Text mode, while the words are found: the part that runs. */
    progress?: string;
    /** Text mode, after the edit button of the automatic result: back to it, with no new run. */
    onReturn?: () => void;
}) {
    const { t, i18n } = useTranslation();
    const { words, overLimit, tooLong } = parseList(state.text);
    const noTarget = state.targetLanguages.length === 0;
    const isText = state.mode === 'text';
    const textLength = state.pasteText.length;
    const textOver = textLength - MAX_TEXT_CHARACTERS;
    const number = new Intl.NumberFormat(htmlLangByI18nCode(i18n.language));
    const canFind = !noTarget && !pending && (isText ? state.pasteText.trim() !== '' && textOver <= 0 : words.length > 0 && !tooLong);
    // Before the run, a rough count: the exact number is known only while the words are built (.context/features/word-intake.md, "The progress and the Estonian warning").
    const withEstonian = state.language === 'Estonian' || state.targetLanguages.includes('Estonian');
    const slow = withEstonian && (isText ? roughWordCount(state.pasteText) : words.length) > ESTONIAN_SLOW_WORDS;

    const languageText = (label: string) => (
        <span className="flex items-center gap-2">
            <FlagIcon lang={label} />
            {languageByLabel(label)?.native ?? label}
        </span>
    );
    const partOfSpeechName = (value: string) =>
        value === AUTO ? t('wordRelated:addWordsPage.paste.auto') : t(partOfSpeechLabelKey(value as PartOfSpeech));

    return (
        <>
            <section className="flex flex-col gap-3">
                {/* The step list shows the stage; the heading is for a screen reader. */}
                <h2 className="sr-only">{t('wordRelated:addWordsPage.paste.title')}</h2>
                <p className="text-sm text-(--muted)">{t('wordRelated:addWordsPage.paste.hint')}</p>
                {/* While the words are looked up, nothing changes: the answer belongs to what was sent. */}
                <fieldset disabled={pending} className="card card-pad flex min-w-0 flex-col gap-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        {/* The other page. It is not a setting of this one, so a link and not a toggle. */}
                        <Link
                            to={isText ? '/add-words' : '/add-words-from-text'}
                            className={cn(buttonVariants({ variant: 'link' }), 'h-auto p-0')}
                        >
                            {isText ? <ListPlusIcon weight="bold" /> : <TextAaIcon weight="bold" />}
                            {t(`wordRelated:addWordsPage.paste.${isText ? 'toList' : 'toText'}`)}
                        </Link>
                        {onReturn && (
                            <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={onReturn}>
                                <ArrowUUpLeftIcon weight="bold" />
                                {t('wordRelated:addWordsPage.paste.backToSummary')}
                            </Button>
                        )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                        {/* The two selects grow until the row, with the languages, is as wide as the card. */}
                        <div className="flex flex-wrap gap-4">
                            <div className="field min-w-34 flex-1">
                                <span aria-hidden className="text-[12.5px] font-semibold">{t('wordRelated:addWordsPage.paste.language')}</span>
                                <Select<string>
                                    value={state.language}
                                    onValueChange={(language) => {
                                        if (!language) return;
                                        dispatch({ type: 'setLanguage', language, accountLanguages });
                                        rememberLanguage(language);
                                    }}
                                >
                                    <SelectTrigger aria-label={t('wordRelated:addWordsPage.paste.language')} className="w-full">
                                        <SelectValue>{(value: string) => languageText(value)}</SelectValue>
                                    </SelectTrigger>
                                    <SelectContent alignItemWithTrigger={false}>
                                        {accountLanguages.map((label) => (
                                            <SelectItem key={label} value={label}>{languageText(label)}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            {!isText && (
                                <div className="field min-w-34 flex-1">
                                    <span aria-hidden className="text-[12.5px] font-semibold">{t('wordRelated:addWordsPage.paste.partOfSpeech')}</span>
                                    <Select<string>
                                        value={state.listPartOfSpeech}
                                        onValueChange={(value) => value && dispatch({ type: 'setListPartOfSpeech', partOfSpeech: value })}
                                    >
                                        <SelectTrigger aria-label={t('wordRelated:addWordsPage.paste.partOfSpeech')} className="w-full">
                                            <SelectValue>{(value: string) => partOfSpeechName(value)}</SelectValue>
                                        </SelectTrigger>
                                        <SelectContent alignItemWithTrigger={false}>
                                            {[AUTO, ...DRAFT_PARTS_OF_SPEECH].map((value) => (
                                                <SelectItem key={value} value={value}>{partOfSpeechName(value)}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                            {/* The languages are as wide as their chips, and go below when they do not fit. */}
                            <div className="field max-w-full">
                                <span aria-hidden className="text-[12.5px] font-semibold">{t('wordRelated:addWordsPage.paste.targets')}</span>
                                <LanguagePicker
                                    aria-label={t('wordRelated:addWordsPage.paste.targets')}
                                    // As high as a select, so that the chips are in line with them.
                                    className="min-h-9 items-center"
                                    options={accountLanguages.filter((label) => label !== state.language).flatMap((label) => languageByLabel(label) ?? [])}
                                    value={state.targetLanguages}
                                    onChange={(languages) => dispatch({ type: 'setTargets', languages, accountLanguages })}
                                />
                                {noTarget && <span className="text-xs text-(--danger)">{t('wordRelated:addWordsPage.paste.targetsRequired')}</span>}
                            </div>
                        </div>
                        {!isText && state.listPartOfSpeech === AUTO && <span className="hint">{t('wordRelated:addWordsPage.paste.autoHint')}</span>}
                    </div>

                    {isText ? (
                    <div className="field">
                        <label htmlFor="intake-text" className="text-[12.5px] font-semibold">{t('wordRelated:addWordsPage.paste.textLabel')}</label>
                        <span id="intake-text-hint" className="hint text-xs">{t('wordRelated:addWordsPage.paste.textHint')}</span>
                        <Textarea
                            id="intake-text"
                            aria-describedby="intake-text-hint"
                            aria-invalid={textOver > 0 || undefined}
                            className="min-h-48"
                            value={state.pasteText}
                            placeholder={t('wordRelated:addWordsPage.paste.textPlaceholder')}
                            onChange={(event) => dispatch({ type: 'setPasteText', text: event.target.value })}
                        />
                        <span className="hint font-mono">
                            {t('wordRelated:addWordsPage.paste.textCount', { current: number.format(textLength), max: number.format(MAX_TEXT_CHARACTERS) })}
                        </span>
                        {textOver > 0 && (
                            <span className="text-xs text-(--danger)">
                                {t('wordRelated:addWordsPage.paste.textOverLimit', { count: textOver, over: number.format(textOver) })}
                            </span>
                        )}
                    </div>
                    ) : (
                        <div className="field">
                            <div className="flex flex-wrap items-baseline gap-x-2">
                                <label htmlFor="intake-words" className="text-[12.5px] font-semibold">{t('wordRelated:addWordsPage.paste.words')}</label>
                                <span id="intake-words-hint" className="hint text-xs">{t('wordRelated:addWordsPage.paste.separator')}</span>
                            </div>
                            <WordListInput
                                id="intake-words"
                                describedBy="intake-words-hint"
                                value={state.text}
                                placeholder={t('wordRelated:addWordsPage.paste.placeholder')}
                                onChange={(text) => dispatch({ type: 'setText', text })}
                            />
                            <span className="hint font-mono">{t('wordRelated:addWordsPage.paste.count', { count: words.length + overLimit })}</span>
                            {overLimit > 0 && (
                                <span className="flex items-center gap-1.5 text-xs text-(--warning)">
                                    <WarningIcon size={14} weight="bold" aria-hidden />
                                    {t('wordRelated:addWordsPage.paste.overLimit', { count: overLimit, max: MAX_LIST_ITEMS })}
                                </span>
                            )}
                            {tooLong && (
                                <span className="text-xs break-words text-(--danger)">
                                    {t('wordRelated:addWordsPage.paste.tooLong', { max: MAX_WORD_LENGTH, start: tooLong.slice(0, 20).trimEnd() })}
                                </span>
                            )}
                        </div>
                    )}

                    {slow && <p className="hint text-sm">{t('wordRelated:addWordsPage.auto.estonianSlow')}</p>}

                    {failed && !pending && (
                        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-(--danger)">
                            {t(isText ? 'wordRelated:addWordsPage.auto.failed' : 'wordRelated:addWordsPage.paste.failed')}
                            <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={!canFind}>
                                {t(isText ? 'wordRelated:addWordsPage.auto.retry' : 'wordRelated:addWordsPage.paste.retry')}
                            </Button>
                        </div>
                    )}
                </fieldset>
            </section>

            <StickyFooter>
                {/* The part of the run that works now (text mode); the button stays busy. */}
                <span role="status" className="hint ml-auto min-w-0 text-sm">{progress}</span>
                {isText && onSteps ? (
                    <SplitButton
                        variant="default"
                        size="default"
                        onClick={onFind}
                        disabled={!canFind}
                        busy={pending}
                        menuLabel={t('wordRelated:addWordsPage.paste.moreWays')}
                        items={[{ label: t('wordRelated:addWordsPage.auto.toSteps'), onSelect: onSteps }]}
                    >
                        <SparkleIcon weight="bold" />
                        {pending ? t('wordRelated:addWordsPage.paste.finding') : t('wordRelated:addWordsPage.paste.findAuto')}
                    </SplitButton>
                ) : (
                    <Button type="button" onClick={onFind} disabled={!canFind} aria-busy={pending || undefined}>
                        <MagnifyingGlassIcon weight="bold" />
                        {pending ? t('wordRelated:addWordsPage.paste.finding') : t('wordRelated:addWordsPage.paste.find')}
                    </Button>
                )}
            </StickyFooter>
        </>
    );
}
