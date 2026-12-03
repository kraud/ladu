/**
 * Server-state hooks of word intake. The answers are not cached: they belong to the wizard state
 * (`intakeState.ts`).
 */
import { useMutation } from '@tanstack/react-query';
import { buildDrafts, resolveIntake } from './api';

export const useResolveIntake = () => useMutation({ mutationFn: resolveIntake });
export const useBuildDrafts = () => useMutation({ mutationFn: buildDrafts });
