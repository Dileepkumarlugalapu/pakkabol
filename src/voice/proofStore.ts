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
  const buffer = await blob.arrayBuffer();
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fall through to the synchronous core below.
  }
  return sha256Bytes(new Uint8Array(buffer));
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
  /** ECDSA signature (base64) over the sessionHash, made with this device's signing key. */
  signature?: string;
  /** Exported public key (JWK) so anyone can verify the seal offline from the manifest alone. */
  publicKeyJwk?: JsonWebKey;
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
const KEY_STORE_NAME = 'keys';
const SIGNING_KEY_ID = 'device-signing';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(KEY_STORE_NAME)) {
        db.createObjectStore(KEY_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * Device signing key (ECDSA P-256, non-extractable private key) persisted in IndexedDB.
 * Signing the manifest hash means replacing audio + hashes still fails verification
 * without this device's private key — manifest authenticity, not just integrity.
 */
export async function ensureSigningKeyPair(): Promise<CryptoKeyPair | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return null;
    const db = await openDb();
    const existing = await new Promise<{ publicKey: CryptoKey; privateKey: CryptoKey } | undefined>(
      (resolve, reject) => {
        const req = db
          .transaction(KEY_STORE_NAME, 'readonly')
          .objectStore(KEY_STORE_NAME)
          .get(SIGNING_KEY_ID);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }
    );
    if (existing) {
      db.close();
      return { publicKey: existing.publicKey, privateKey: existing.privateKey };
    }
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify']
    );
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KEY_STORE_NAME, 'readwrite');
      tx.objectStore(KEY_STORE_NAME).put({
        id: SIGNING_KEY_ID,
        publicKey: pair.publicKey,
        privateKey: pair.privateKey,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return pair;
  } catch {
    return null;
  }
}

export async function signManifestWithKey(
  sessionHash: string,
  pair: CryptoKeyPair
): Promise<{ signature: string; publicKeyJwk: JsonWebKey }> {
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    pair.privateKey,
    new TextEncoder().encode(sessionHash)
  );
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { signature: bytesToBase64(new Uint8Array(sig)), publicKeyJwk };
}

export async function verifyManifestWithKey(
  sessionHash: string,
  signatureB64: string,
  publicKeyJwk: JsonWebKey
): Promise<boolean> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return false;
    const key = await crypto.subtle.importKey(
      'jwk',
      publicKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      base64ToBytes(signatureB64).buffer as ArrayBuffer,
      new TextEncoder().encode(sessionHash).buffer as ArrayBuffer
    );
  } catch {
    return false;
  }
}

export async function signProofManifest(
  sessionHash: string
): Promise<{ signature: string; publicKeyJwk: JsonWebKey } | null> {
  const pair = await ensureSigningKeyPair();
  if (!pair || typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    return await signManifestWithKey(sessionHash, pair);
  } catch {
    return null;
  }
}

/**
 * Stable fingerprint of a public key (canonical EC JWK fields). Anchored outside the
 * manifest (device localStorage at first signing) so replacing BOTH signature and
 * public key inside a manifest still fails: the replacement key's fingerprint differs.
 */
export function computeKeyFingerprint(publicKeyJwk: JsonWebKey): string {
  return sha256Hex(
    JSON.stringify({
      crv: publicKeyJwk.crv ?? '',
      kty: publicKeyJwk.kty ?? '',
      n: publicKeyJwk.n ?? '',
      x: publicKeyJwk.x ?? '',
      y: publicKeyJwk.y ?? '',
    })
  );
}

export async function verifyProofSignature(session: ProofSession): Promise<boolean> {
  if (!session.signature || !session.publicKeyJwk) return true; // legacy unsigned session
  return verifyManifestWithKey(session.sessionHash, session.signature, session.publicKeyJwk);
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
