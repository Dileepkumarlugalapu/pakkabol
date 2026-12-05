import { BoundConsentRecord, invalidateStaleConsents } from '../engine/consentBinder';
import { computeSessionHash } from '../engine/receiptGate';
import { Party, ResolutionRecord, TermId } from '../engine/schema';
import { SupportedVoiceLang } from './SpeechInputAdapter';

export const SESSION_STORAGE_KEY = 'pakkabol:session:v1';

export interface PersistedSessionState {
  customerLang: SupportedVoiceLang;
  technicianLang: SupportedVoiceLang;
  customerTranscript: string;
  technicianTranscript: string;
  resolutions: Partial<Record<TermId, ResolutionRecord>>;
  consents: Partial<Record<Party, BoundConsentRecord>>;
  isDemoSampleMode: boolean;
  isRecordedAudioMode: boolean;
  recordedAudioUrl: string | null;
  isSynthesisedClip: boolean;
  savedAtIso: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  return window.sessionStorage;
}

export function saveSessionState(
  state: PersistedSessionState,
  storage: StorageLike | null = defaultStorage()
): void {
  if (!storage) return;
  try {
    if (!state.customerTranscript.trim() && !state.technicianTranscript.trim()) {
      storage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

export function loadSessionState(
  storage: StorageLike | null = defaultStorage()
): PersistedSessionState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedSessionState;
    if (!parsed.customerTranscript?.trim() && !parsed.technicianTranscript?.trim()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearSessionState(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function restoreSessionConsents(
  state: PersistedSessionState
): Partial<Record<Party, BoundConsentRecord>> {
  const hash = computeSessionHash(
    state.customerTranscript,
    state.technicianTranscript,
    state.resolutions as Record<string, ResolutionRecord>
  );
  return invalidateStaleConsents(state.consents ?? {}, hash);
}
