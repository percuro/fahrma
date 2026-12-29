import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { Payout } from '../lib/types';

export const PAYOUT_KEY = ['payout'] as const;

/** Where the others can pay the signed-in person back. */
export const usePayout = () => useQuery({ queryKey: PAYOUT_KEY, queryFn: () => apiFetch<Payout>('/v1/account/payout') });
