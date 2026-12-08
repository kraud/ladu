import type { LanguageName } from '../../languages';

const { searchKey }: typeof import('../searchKey') = require('../searchKey');

const words = (list: string) => new Set(list.split(' ').map(searchKey));

/**
 * The number words (cardinals). A learner does not save them from a text, so they count as common.
 * Ordinals ("first", "tenth") are not here: they are words to learn.
 */
const NUMBERS: Record<LanguageName, Set<string>> = {
    English: words(
        'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion',
    ),
    Spanish: words(
        'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintiún veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve treinta cuarenta cincuenta sesenta setenta ochenta noventa cien ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos mil millón',
    ),
    German: words(
        'null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig hundert tausend million milliarde',
    ),
    Estonian: words(
        'null üks kaks kolm neli viis kuus seitse kaheksa üheksa kümme üksteist kaksteist kolmteist neliteist viisteist kuusteist seitseteist kaheksateist üheksateist kakskümmend kolmkümmend nelikümmend viiskümmend kuuskümmend seitsekümmend kaheksakümmend üheksakümmend sada tuhat miljon miljard',
    ),
    French: words(
        'zéro deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize vingt vingts trente quarante cinquante soixante cent cents mille million milliard',
    ),
};

/** German writes 21 to 99 as one word: "dreiundzwanzig". */
const GERMAN_TENS = /^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)und(zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)$/;

/** True when `key` (a search key) is a number word, also as a hyphenated one ("twenty-one", "vingt-et-un"). */
export function isNumberWord(language: LanguageName, key: string): boolean {
    if (language === 'German' && GERMAN_TENS.test(key)) return true;
    const numbers = NUMBERS[language];
    const parts = key.split('-');
    // "et" and "un" join and end French numbers.
    const french = (part: string) => language === 'French' && parts.length > 1 && (part === 'et' || part === 'un');
    return parts.every((part) => numbers.has(part) || french(part)) && parts.some((part) => numbers.has(part));
}
