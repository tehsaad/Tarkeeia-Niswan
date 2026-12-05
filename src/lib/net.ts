import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

// Weak and interrupted connections. Three rules:
//  1. Show the last data we had, marked with the time it was fetched.
//  2. If a request fails before we know whether the server acted, say so,
//     wait for the connection, ask the server, and only then report the result.
//  3. Every write is safe to send again (the server makes retries idempotent),
//     so reconciling never creates a duplicate job, payment or payout.

/** True while the browser believes it is online (always true off the web). */
export function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

/** A failure where the request may or may not have reached the server. */
export function isNetworkError(e: unknown): boolean {
  const m = String((e as Error)?.message ?? e).toLowerCase();
  return /failed to fetch|network ?error|networkrequestfailed|load failed|fetch failed|timed? ?out|aborted|err_internet|err_connection|err_network|offline|no connection/.test(m)
    || (typeof navigator !== 'undefined' && navigator.onLine === false);
}

export function waitForOnline(timeoutMs = 120000): Promise<boolean> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || navigator.onLine !== false) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (v: boolean) => { window.removeEventListener('online', onUp); clearTimeout(id); resolve(v); };
    const onUp = () => done(true);
    const id = setTimeout(() => done(false), timeoutMs);
    window.addEventListener('online', onUp);
  });
}

export type ActionResult = 'done' | 'not_done' | 'unknown';
/**
 * Run a write. On a network failure, wait for the connection and ask the server
 * whether it happened (`verify`); if it did not, send it again once (the
 * server treats a repeat as the same request). Never reports success unless
 * the server said so.
 */
export async function runAction(fn: () => Promise<unknown>, verify: () => Promise<boolean>,
  onUncertain?: () => void): Promise<ActionResult> {
  try { await fn(); return 'done'; } catch (e) {
    if (!isNetworkError(e)) throw e;
  }
  onUncertain?.();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!(await waitForOnline())) return 'unknown';
    try {
      if (await verify()) return 'done';
      await fn();
      return 'done';
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  return 'unknown';
}

// Last good copy of each screen's data, for showing while offline.
export async function readCache<T>(key: string): Promise<{ data: T; at: number } | null> {
  try { const v = await AsyncStorage.getItem('tn.cache.' + key); return v ? JSON.parse(v) : null; } catch { return null; }
}
export async function writeCache<T>(key: string, data: T) {
  try { await AsyncStorage.setItem('tn.cache.' + key, JSON.stringify({ data, at: Date.now() })); } catch { /* full or unavailable */ }
}
export async function clearCaches() {
  try { const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('tn.cache.') || k.startsWith('tn.draft.')); await AsyncStorage.multiRemove(keys); } catch { /* ignore */ }
}

// Drafts (for example a job being written): kept on the device until sent.
export async function readDraft<T>(key: string): Promise<T | null> {
  try { const v = await AsyncStorage.getItem('tn.draft.' + key); return v ? JSON.parse(v) : null; } catch { return null; }
}
export const writeDraft = (key: string, v: unknown) => AsyncStorage.setItem('tn.draft.' + key, JSON.stringify(v)).catch(() => {});
export const clearDraft = (key: string) => AsyncStorage.removeItem('tn.draft.' + key).catch(() => {});

export function newKey(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0; return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
