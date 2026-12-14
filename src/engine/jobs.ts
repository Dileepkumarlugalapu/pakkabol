import { BoundConsentRecord } from './consentBinder';
import { LedgerEvent } from './ledger';
import { ProofSession } from '../voice/proofStore';
import { Party, ResolutionRecord, TermId } from './schema';
import { SupportedVoiceLang } from '../voice/SpeechInputAdapter';

export type JobDomain = 'repair' | 'construction' | 'loan' | 'transport' | 'general';
export type JobStatus = 'active' | 'completed' | 'archived';

export interface JobSnapshot {
  customerLang: SupportedVoiceLang;
  technicianLang: SupportedVoiceLang;
  customerTranscript: string;
  technicianTranscript: string;
  resolutions: Partial<Record<TermId, ResolutionRecord>>;
  consents: Partial<Record<Party, BoundConsentRecord>>;
  proofSessionId: string | null;
}

export interface JobAuditEntry {
  atIso: string;
  action: string;
  detail: string;
}

export interface JobRecord {
  /** Immutable identity — never derived from the (mutable) title. */
  id: string;
  title: string;
  domain: JobDomain;
  counterparty: string;
  status: JobStatus;
  createdAtIso: string;
  updatedAtIso: string;
  snapshot: JobSnapshot;
  auditTrail: JobAuditEntry[];
  /** Append-only payment ledger events for this job (Step 3). */
  ledgerEvents?: LedgerEvent[];
}

/** Appends an audit entry to one job (used for amendments, moves, archive/restore). Pure. */
export function withAuditEntry(
  jobs: JobRecord[],
  jobId: string,
  entry: JobAuditEntry
): JobRecord[] {
  return jobs.map((j) =>
    j.id === jobId
      ? { ...j, updatedAtIso: entry.atIso, auditTrail: [...j.auditTrail, entry] }
      : j
  );
}

export const JOBS_STORAGE_KEY = 'pakkabol:jobs:v1';
export const ACTIVE_JOB_STORAGE_KEY = 'pakkabol:activeJobId:v1';

export function emptySnapshot(): JobSnapshot {
  return {
    customerLang: 'en-IN',
    technicianLang: 'en-IN',
    customerTranscript: '',
    technicianTranscript: '',
    resolutions: {},
    consents: {},
    proofSessionId: null,
  };
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `job-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createJobRecord(input: {
  title: string;
  domain: JobDomain;
  counterparty?: string;
  snapshot?: JobSnapshot;
  nowIso?: string;
  id?: string;
}): JobRecord {
  const nowIso = input.nowIso ?? new Date().toISOString();
  return {
    id: input.id ?? newId(),
    title: input.title.trim() || 'Untitled job',
    domain: input.domain,
    counterparty: input.counterparty?.trim() ?? '',
    status: 'active',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    snapshot: input.snapshot ?? emptySnapshot(),
    auditTrail: [{ atIso: nowIso, action: 'created', detail: input.title.trim() || 'Untitled job' }],
    ledgerEvents: [],
  };
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return window.localStorage;
}

export function loadJobs(storage: StorageLike | null = defaultStorage()): JobRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(JOBS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as JobRecord[]) : [];
    return Array.isArray(parsed) ? parsed.filter((j) => j && typeof j.id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveJobs(jobs: JobRecord[], storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(JOBS_STORAGE_KEY, JSON.stringify(jobs));
  } catch {
    // Storage quota/privacy mode — in-memory state still works for this visit.
  }
}

export function loadActiveJobId(
  jobs: JobRecord[],
  storage: StorageLike | null = defaultStorage()
): string | null {
  if (jobs.length === 0) return null;
  try {
    const stored = storage?.getItem(ACTIVE_JOB_STORAGE_KEY) ?? null;
    if (stored && jobs.some((j) => j.id === stored)) return stored;
  } catch {
    // Fall through to first job
  }
  return jobs[0].id;
}

export function saveActiveJobId(
  id: string,
  storage: StorageLike | null = defaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(ACTIVE_JOB_STORAGE_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

/** Tags legacy (pre-jobs) history entries and proof sessions with the legacy job id. Pure. */
export function tagLegacyJobOwnership<
  H extends { jobId?: string },
  P extends { jobId?: string },
>(historyEntries: H[], proofSessions: P[], legacyJobId: string): { history: H[]; proof: P[] } {
  return {
    history: historyEntries.map((h) => (h.jobId ? h : { ...h, jobId: legacyJobId })),
    proof: proofSessions.map((p) => (p.jobId ? p : { ...p, jobId: legacyJobId })),
  };
}

/**
 * Audited reassignment of a proof session to another job. Returns the moved session and
 * updated job records with entries appended to BOTH jobs' audit trails — the previous
 * association is preserved in the trail, never silently rewritten.
 */
export function moveProofSessionToJob(
  jobs: JobRecord[],
  session: ProofSession,
  toJobId: string,
  nowIso: string = new Date().toISOString()
): { jobs: JobRecord[]; session: ProofSession } | null {
  const target = jobs.find((j) => j.id === toJobId);
  if (!target || target.id === session.jobId) return null;
  const source = jobs.find((j) => j.id === session.jobId);
  const shortId = session.id.slice(0, 8);
  const moved: ProofSession = { ...session, jobId: toJobId };
  const nextJobs = jobs.map((j) => {
    if (j.id === toJobId) {
      return {
        ...j,
        updatedAtIso: nowIso,
        auditTrail: [
          ...j.auditTrail,
          {
            atIso: nowIso,
            action: 'proof-received',
            detail: `Proof ${shortId} moved in from ${source ? source.title : 'an unknown job'}`,
          },
        ],
      };
    }
    if (source && j.id === source.id) {
      return {
        ...j,
        updatedAtIso: nowIso,
        // Clear the stale reference so switching back cannot resurrect the moved proof here.
        snapshot:
          j.snapshot.proofSessionId === session.id
            ? { ...j.snapshot, proofSessionId: null }
            : j.snapshot,
        auditTrail: [
          ...j.auditTrail,
          {
            atIso: nowIso,
            action: 'proof-moved-out',
            detail: `Proof ${shortId} moved to ${target.title}`,
          },
        ],
      };
    }
    return j;
  });
  return { jobs: nextJobs, session: moved };
}
