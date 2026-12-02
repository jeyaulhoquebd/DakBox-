import { DAKBOX_EMAIL_PATTERN, isReservedDakBoxEmail } from './dakboxAuth';

export const PENDING_COMPOSE_TO_STORAGE_KEY = 'dakbox_pending_compose_to';

export function normalizeDeepLinkDakBoxEmail(raw: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (!clean || !DAKBOX_EMAIL_PATTERN.test(clean) || isReservedDakBoxEmail(clean)) {
    return null;
  }
  return clean;
}

export function parseComposeToFromUrl(search?: string): string | null {
  if (typeof window === 'undefined' && search === undefined) return null;
  try {
    const queryString = search ?? window.location.search;
    const params = new URLSearchParams(queryString);
    return normalizeDeepLinkDakBoxEmail(params.get('to'));
  } catch {
    return null;
  }
}

export function storePendingComposeTo(email: string): void {
  if (typeof window === 'undefined') return;
  const clean = normalizeDeepLinkDakBoxEmail(email);
  if (!clean) return;
  try {
    window.sessionStorage.setItem(PENDING_COMPOSE_TO_STORAGE_KEY, clean);
  } catch {
    // Ignore sessionStorage errors
  }
}

export function peekPendingComposeTo(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeDeepLinkDakBoxEmail(
      window.sessionStorage.getItem(PENDING_COMPOSE_TO_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

export function consumePendingComposeTo(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_COMPOSE_TO_STORAGE_KEY);
    window.sessionStorage.removeItem(PENDING_COMPOSE_TO_STORAGE_KEY);
    return normalizeDeepLinkDakBoxEmail(raw);
  } catch {
    return null;
  }
}

export function clearUrlToParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('to')) return;
    url.searchParams.delete('to');
    const nextSearch = url.searchParams.toString();
    const cleanUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  } catch {
    // Ignore history API errors
  }
}

export function buildShareComposeLink(dakboxEmail: string): string {
  const clean = dakboxEmail.trim().toLowerCase();
  if (typeof window === 'undefined') {
    return `/?to=${clean}`;
  }
  return `${window.location.origin}/?to=${clean}`;
}
