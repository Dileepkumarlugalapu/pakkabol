import { sha256Bytes, sha256Hex } from '../engine/receiptGate';
import { Party } from '../engine/schema';

export interface ProofSegment {
  party: Party;
  kind: 'consent' | 'conversation';
  text: string;
  /** Wall-clock offsets from session start (ms) — informational; playback uses the per-segment blob. */
  startMs: number;
  endMs: number;
  by: 'script' | 'alternation';
  /** Per-turn recording (new MediaRecorder per turn — no pause/resume timeline drift). */
  blob?: Blob;
  /** SHA-256 of this segment's audio bytes — segment-level integrity, independent of session status. */
  segmentHash?: string;
}

/** SHA-256 hex of a blob's raw bytes (WebCrypto when available, synchronous core as fallback). */
export async function hashBlobSha256(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fall through to the synchronous core below.
  }
  return sha256Bytes(bytes);
}

/**
 * Segment-level integrity: recomputes the audio hash and compares with the sealed value.
 * Segments without a stored hash (legacy) pass — session-level status still applies.
 */
export async function verifySegmentIntegrity(seg: ProofSegment): Promise<boolean> {
  if (!seg.blob || !seg.segmentHash) return true;
  try {
    return (await hashBlobSha256(seg.blob)) === seg.segmentHash;
  } catch {
    return false;
  }
}

export type ProofSessionStatus = 'complete' | 'interrupted' | 'partial';

export interface ProofSession {
  id: string;
  /** Owning job (job isolation). Undefined only for pre-jobs legacy sessions (migrated on load). */
  jobId?: string;
  savedAtIso: string;
  mimeType: string;
  /** Legacy single-blob sessions only; new sessions store audio per segment. */
  blob?: Blob;
  segments: ProofSegment[];
  /** SHA-256 over the canonical segment manifest — tamper-evident seal for the session. */
  sessionHash: string;
  /** Back-compat flag: true only for normally-stopped, fully-captured sessions. */
  complete?: boolean;
  /**
   * Recording outcome — never conflated:
   * complete = stopped normally with audio for every segment;
   * interrupted = ended unexpectedly (error/timeout/reload), sealed as recovered;
   * partial = stopped normally but some segment audio is missing.
   */
  status?: ProofSessionStatus;
}

/** Resolves display status for any session shape (including pre-status legacy saves). */
export function getProofSessionStatus(session: ProofSession): ProofSessionStatus {
  if (session.status) return session.status;
  if (session.complete === false) return 'interrupted';
  return 'complete';
}

/** Decides the sealed status at finalize time. Unexpected end always wins over partial. */
export function resolveProofSessionStatus(
  segments: ProofSegment[],
  endedUnexpectedly: boolean
): ProofSessionStatus {
  if (endedUnexpectedly) return 'interrupted';
  if (segments.some((s) => !s.blob)) return 'partial';
  return 'complete';
}

export function computeProofSessionHash(
  segments: ProofSegment[],
  savedAtIso: string
): string {
  return sha256Hex(
    JSON.stringify({
      savedAtIso,
      segments: segments.map((s) => ({
        party: s.party,
        kind: s.kind,
        text: s.text,
        startMs: Math.round(s.startMs),
        endMs: Math.round(s.endMs),
        by: s.by,
        segHash: s.segmentHash ?? null,
      })),
    })
  );
}

const DB_NAME = 'pakkabol-proof';
const STORE_NAME = 'sessions';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProofSession(session: ProofSession): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(session);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listProofSessions(): Promise<ProofSession[]> {
  try {
    const db = await openDb();
    const all = await new Promise<ProofSession[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result as ProofSession[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return all
      .filter((s) => s && Array.isArray(s.segments))
      .sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
  } catch {
    return [];
  }
}

export async function deleteProofSession(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
