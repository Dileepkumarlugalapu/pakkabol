import { describe, expect, it } from 'vitest';
import {
  createJobRecord,
  emptySnapshot,
  loadJobs,
  moveProofSessionToJob,
  saveJobs,
  tagLegacyJobOwnership,
} from '../src/engine/jobs';
import { ProofSession } from '../src/voice/proofStore';

describe('Job layer: identity, legacy migration, audited reassignment', () => {
  it('creates jobs with immutable unique ids even for identical titles', () => {
    const a = createJobRecord({ title: 'Bathroom repair', domain: 'repair', counterparty: 'Ravi' });
    const b = createJobRecord({ title: 'Bathroom repair', domain: 'repair', counterparty: 'Ravi' });
    expect(a.id).not.toBe(b.id);
    expect(a.title).toBe('Bathroom repair');
    expect(a.status).toBe('active');
    expect(a.snapshot.customerTranscript).toBe('');
  });

  it('round-trips jobs through storage and keeps snapshots separate', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    const a = createJobRecord({
      title: 'Job A',
      domain: 'repair',
      snapshot: { ...emptySnapshot(), customerTranscript: 'Job A pipe 1500' },
    });
    const b = createJobRecord({
      title: 'Job B',
      domain: 'loan',
      snapshot: { ...emptySnapshot(), customerTranscript: 'Job B loan 50000' },
    });
    saveJobs([a, b], storage);
    const loaded = loadJobs(storage);
    expect(loaded).toHaveLength(2);
    expect(loaded.find((j) => j.id === a.id)?.snapshot.customerTranscript).toBe('Job A pipe 1500');
    expect(loaded.find((j) => j.id === b.id)?.snapshot.customerTranscript).toBe('Job B loan 50000');
  });

  it('tags only legacy (untagged) history and proof items with the legacy job', () => {
    const { history, proof } = tagLegacyJobOwnership(
      [{ jobId: 'existing' }, {}] as Array<{ jobId?: string }>,
      [{ jobId: undefined }, { jobId: 'other' }] as Array<{ jobId?: string }>,
      'legacy-1'
    );
    expect(history.map((h) => h.jobId)).toEqual(['existing', 'legacy-1']);
    expect(proof.map((p) => p.jobId)).toEqual(['legacy-1', 'other']);
  });

  it('reassigning proof preserves the previous association in both audit trails', () => {
    const aRaw = createJobRecord({ title: 'Job A', domain: 'repair' });
    const a: typeof aRaw = {
      ...aRaw,
      snapshot: { ...aRaw.snapshot, proofSessionId: 'proof-12345678' },
    };
    const b = createJobRecord({ title: 'Job B', domain: 'loan' });
    const session = {
      id: 'proof-12345678',
      jobId: a.id,
      savedAtIso: '2026-12-14T00:00:00.000Z',
      mimeType: 'audio/webm',
      segments: [],
      sessionHash: 'abc',
    } as unknown as ProofSession;
    const result = moveProofSessionToJob([a, b], session, b.id, '2026-12-14T01:00:00.000Z');
    expect(result).not.toBeNull();
    expect(result!.session.jobId).toBe(b.id);
    const srcJob = result!.jobs.find((j) => j.id === a.id)!;
    const dstJob = result!.jobs.find((j) => j.id === b.id)!;
    expect(srcJob.snapshot.proofSessionId).toBeNull();
    expect(srcJob.auditTrail.at(-1)?.action).toBe('proof-moved-out');
    expect(dstJob.auditTrail.at(-1)?.action).toBe('proof-received');
    // Same-job and unknown-target moves are rejected (null).
    expect(moveProofSessionToJob([a, b], session, a.id)).toBeNull();
    expect(moveProofSessionToJob([a, b], session, 'no-such-job')).toBeNull();
  });
});
