/**
 * Which page a wizard belongs to: the list (`/add-words`) or the text (`/add-words-from-text`). Each has its
 * own stored state. The pages that a row leaves for (Add word, Merge) get `kind=text` in the URL for a text,
 * nothing for a list, and use it to find the stored row and to return.
 */
import { createContext, useContext } from 'react';
import type { IntakeMode } from './types';

export const IntakeKindContext = createContext<IntakeMode>('list');

/** The kind of the page that the component is on. */
export const useIntakeKind = (): IntakeMode => useContext(IntakeKindContext);

/** The search params that name the kind: none for a list. */
export const kindSearch = (kind: IntakeMode): { kind?: 'text' } => (kind === 'text' ? { kind: 'text' } : {});

/** The kind of a `kind` search param. */
export const kindOfSearch = (kind: unknown): IntakeMode => (kind === 'text' ? 'text' : 'list');

export const intakePath = (kind: IntakeMode): '/add-words' | '/add-words-from-text' =>
    kind === 'text' ? '/add-words-from-text' : '/add-words';
