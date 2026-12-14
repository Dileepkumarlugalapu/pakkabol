import { sha256Hex } from '../engine/receiptGate';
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
}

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
  /** False for incrementally-saved drafts (session interrupted before sealing). */
  complete?: boolean;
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
