import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { AdminGroup, AdminUser, InvitationRead } from '../lib/types';

/** Everything the administration shows; a change to one account may touch all of it. */
export const ADMIN_KEY = ['admin'] as const;
export const USERS_KEY = ['admin', 'users'] as const;
export const GROUPS_KEY = ['admin', 'groups'] as const;
export const INVITATIONS_KEY = ['admin', 'invitations'] as const;

export function useUsers() {
  return useQuery({ queryKey: USERS_KEY, queryFn: () => apiFetch<AdminUser[]>('/v1/admin/users') });
}

export function useAdminGroups() {
  return useQuery({ queryKey: GROUPS_KEY, queryFn: () => apiFetch<AdminGroup[]>('/v1/admin/groups') });
}

export function useInvitations() {
  return useQuery({ queryKey: INVITATIONS_KEY, queryFn: () => apiFetch<InvitationRead[]>('/v1/admin/invitations') });
}
