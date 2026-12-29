import type { DateKind } from './types';

export const DATE_KINDS: DateKind[] = ['inspection', 'service', 'tires', 'insurance', 'vignette', 'other'];

const MONTHS: Partial<Record<DateKind, number>> = { inspection: 12, service: 12, tires: 6, insurance: 12, vignette: 12 };

/** How often something of this kind comes around for most cars; null: once. */
export const usualMonths = (kind: DateKind): number | null => MONTHS[kind] ?? null;
