import { db } from '../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export interface SavedStockCalculation {
  ticker: string;
  companyName?: string;
  activeModelId: string;
  fairPrice: number | null;
  priceOfCalc: number | null;
  currency?: string;
  notes?: string;
  modelStates: Record<string, Record<string, any>>;
  updatedAt: string;
}

const STORAGE_KEY = 'rayves_stock_calcs_v1';
const CHANNEL_NAME = 'rayves_stock_calc_sync_v1';

export interface StockCalcSyncMessage {
  type: 'CALC_SAVED';
  ticker: string;
  fairPrice: number | null;
  priceOfCalc: number | null;
  date: string;
  calculation: SavedStockCalculation;
}

export function normalizeCalcTicker(ticker: string): string {
  return (ticker || '').trim().toUpperCase();
}

export function loadAllSavedStockCalcs(): Record<string, SavedStockCalculation> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadSavedStockCalc(ticker: string): SavedStockCalculation | null {
  const key = normalizeCalcTicker(ticker);
  if (!key) return null;
  const all = loadAllSavedStockCalcs();
  return all[key] || null;
}

export function saveStockCalcLocal(calc: SavedStockCalculation): SavedStockCalculation {
  const key = normalizeCalcTicker(calc.ticker);
  const normalized: SavedStockCalculation = {
    ...calc,
    ticker: key,
    updatedAt: calc.updatedAt || new Date().toISOString(),
  };
  try {
    const all = loadAllSavedStockCalcs();
    all[key] = normalized;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}

export function formatCalcDateBg(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function broadcastStockCalcSaved(calc: SavedStockCalculation): void {
  const msg: StockCalcSyncMessage = {
    type: 'CALC_SAVED',
    ticker: normalizeCalcTicker(calc.ticker),
    fairPrice: calc.fairPrice,
    priceOfCalc: calc.priceOfCalc,
    date: formatCalcDateBg(new Date(calc.updatedAt || Date.now())),
    calculation: calc,
  };

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(msg);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel failures
  }

  // Fallback cross-tab signal via localStorage event
  try {
    localStorage.setItem(`${STORAGE_KEY}_ping`, JSON.stringify({ ...msg, _ts: Date.now() }));
  } catch {
    // ignore
  }
}

export function subscribeStockCalcSync(onSync: (msg: StockCalcSyncMessage) => void): () => void {
  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (ev: MessageEvent) => {
        if (ev?.data?.type === 'CALC_SAVED') {
          onSync(ev.data as StockCalcSyncMessage);
        }
      };
    }
  } catch {
    ch = null;
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key === `${STORAGE_KEY}_ping` && ev.newValue) {
      try {
        const parsed = JSON.parse(ev.newValue);
        if (parsed?.type === 'CALC_SAVED') {
          onSync(parsed as StockCalcSyncMessage);
        }
      } catch {
        // ignore
      }
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    try {
      ch?.close();
    } catch {}
    window.removeEventListener('storage', onStorage);
  };
}

function sanitizeForFirestore<T>(obj: T): T {
  // Firestore rejects `undefined` values anywhere in nested objects/arrays
  return JSON.parse(JSON.stringify(obj));
}

export async function saveStockCalcCloud(
  userUid: string | null | undefined,
  userEmail: string | null | undefined,
  calc: SavedStockCalculation
): Promise<void> {
  if (!userUid) return;
  const email = (userEmail || '').toLowerCase();
  if (email.startsWith('rayvestest@') || email === 'rayvestest') return;
  const key = normalizeCalcTicker(calc.ticker);
  if (!key) return;
  try {
    const userDocRef = doc(db, 'portfolio', `user_${userUid}`);
    const cleanCalc = sanitizeForFirestore({
      ...calc,
      ticker: key,
      updatedAt: calc.updatedAt || new Date().toISOString(),
    });
    await setDoc(
      userDocRef,
      {
        stockCalculations: {
          [key]: cleanCalc,
        },
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('saveStockCalcCloud warning:', err);
  }
}

export async function loadStockCalcCloud(
  userUid: string | null | undefined,
  userEmail: string | null | undefined,
  ticker: string
): Promise<SavedStockCalculation | null> {
  if (!userUid) return null;
  const email = (userEmail || '').toLowerCase();
  if (email.startsWith('rayvestest@') || email === 'rayvestest') return null;
  const key = normalizeCalcTicker(ticker);
  if (!key) return null;
  try {
    const userDocRef = doc(db, 'portfolio', `user_${userUid}`);
    const snap = await getDoc(userDocRef);
    const data = snap.data();
    const remote = data?.stockCalculations?.[key];
    if (remote && typeof remote === 'object') {
      return remote as SavedStockCalculation;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Hydrates all per-ticker saved stock calculations from Firestore into localStorage
 * so multi-device logins immediately see their saved analyses & Calc badges.
 */
export async function loadAllStockCalcsCloud(
  userUid: string | null | undefined,
  userEmail: string | null | undefined
): Promise<Record<string, SavedStockCalculation>> {
  if (!userUid) return {};
  const email = (userEmail || '').toLowerCase();
  if (email.startsWith('rayvestest@') || email === 'rayvestest') return {};
  try {
    const userDocRef = doc(db, 'portfolio', `user_${userUid}`);
    const snap = await getDoc(userDocRef);
    const remoteMap = snap.data()?.stockCalculations;
    if (!remoteMap || typeof remoteMap !== 'object') return {};

    const localMap = loadAllSavedStockCalcs();
    let changed = false;
    for (const [rawKey, remoteVal] of Object.entries(remoteMap)) {
      if (!remoteVal || typeof remoteVal !== 'object') continue;
      const key = normalizeCalcTicker(rawKey);
      if (!key) continue;
      const remoteCalc = remoteVal as SavedStockCalculation;
      const localCalc = localMap[key];
      const remoteTs = remoteCalc.updatedAt ? Date.parse(remoteCalc.updatedAt) : 0;
      const localTs = localCalc?.updatedAt ? Date.parse(localCalc.updatedAt) : 0;
      if (!localCalc || remoteTs > localTs) {
        localMap[key] = { ...remoteCalc, ticker: key };
        changed = true;
      }
    }
    if (changed) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(localMap));
        window.dispatchEvent(new StorageEvent('storage', { key: `${STORAGE_KEY}_ping` }));
      } catch {
        // ignore quota errors
      }
    }
    return localMap;
  } catch {
    return {};
  }
}

export function openStockCalcWindow(ticker: string, mode?: 'view' | 'edit'): Window | null {
  const clean = normalizeCalcTicker(ticker);
  if (!clean) return null;
  const modeParam = mode === 'edit' ? '&mode=edit' : '';
  const url = `${window.location.origin}${window.location.pathname}#stock-calc?ticker=${encodeURIComponent(clean)}${modeParam}`;
  const winName = `rayves_calc_${clean.replace(/[^A-Z0-9]/g, '_')}`;
  const width = Math.min(1220, Math.max(960, Math.round(window.screen.availWidth * 0.72)));
  const height = Math.min(880, Math.max(700, Math.round(window.screen.availHeight * 0.84)));
  const left = Math.max(40, Math.round((window.screen.availWidth - width) / 2) + 40);
  const top = Math.max(40, Math.round((window.screen.availHeight - height) / 2));
  const popup = window.open(
    url,
    winName,
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes,noopener=no`
  );
  if (popup) {
    try {
      popup.focus();
    } catch {}
    return popup;
  }
  // Fallback: open in a new tab if popup blocker interfered
  return window.open(url, '_blank');
}
