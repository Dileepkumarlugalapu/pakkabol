import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { classifySpokenConsent, isSpokenAffirmative } from '../src/engine/consentBinder';
import {
  AmbientPartyConfig,
  AmbientTurnState,
  assignSegment,
  detectSegmentLang,
} from '../src/engine/ambientTurns';
import {
  computeProofSessionHash,
  getProofSessionStatus,
  hashBlobSha256,
  ProofSession,
  resolveProofSessionStatus,
  verifySegmentIntegrity,
} from '../src/voice/proofStore';

const EN_TE: [AmbientPartyConfig, AmbientPartyConfig] = [
  { party: 'customer', lang: 'en-IN' },
  { party: 'technician', lang: 'te-IN' },
];
const EN_EN: [AmbientPartyConfig, AmbientPartyConfig] = [
  { party: 'customer', lang: 'en-IN' },
  { party: 'technician', lang: 'en-US' },
];

describe('Proof recording status distinctions (complete/interrupted/partial)', () => {
  const seg = (withBlob: boolean) =>
    ({
      party: 'customer',
      kind: 'conversation',
      text: 'hello',
      startMs: 0,
      endMs: 1000,
      by: 'script',
      ...(withBlob ? { blob: new Blob(['x']) } : {}),
    }) as never;

  it('normal stop with all audio captured = complete', () => {
    expect(resolveProofSessionStatus([seg(true)], false)).toBe('complete');
  });

  it('unexpected end = interrupted even when audio is missing too', () => {
    expect(resolveProofSessionStatus([seg(false)], true)).toBe('interrupted');
  });

  it('normal stop with a missing segment blob = partial', () => {
    expect(resolveProofSessionStatus([seg(true), seg(false)], false)).toBe('partial');
  });

  it('legacy sessions resolve status from the complete flag', () => {
    const legacy = { complete: false } as unknown as ProofSession;
    expect(getProofSessionStatus(legacy)).toBe('interrupted');
    const legacyDone = { complete: true } as unknown as ProofSession;
    expect(getProofSessionStatus(legacyDone)).toBe('complete');
  });
});

describe('Segment-level audio integrity (independent of session status)', () => {
  it('hashes blob bytes to the same SHA-256 as node crypto', async () => {
    const blob = new Blob(['hello proof'], { type: 'audio/webm' });
    const expected = createHash('sha256').update('hello proof').digest('hex');
    expect(await hashBlobSha256(blob)).toBe(expected);
  });

  it('verifies intact segments and rejects tampered audio', async () => {
    const blob = new Blob(['original voice bytes'], { type: 'audio/webm' });
    const seg = {
      party: 'customer',
      kind: 'conversation',
      text: 'hello',
      startMs: 0,
      endMs: 1000,
      by: 'script',
      blob,
      segmentHash: await hashBlobSha256(blob),
    } as never;
    expect(await verifySegmentIntegrity(seg)).toBe(true);
    const tampered = {
      ...(seg as object),
      blob: new Blob(['altered voice bytes'], { type: 'audio/webm' }),
    } as never;
    expect(await verifySegmentIntegrity(tampered)).toBe(false);
  });

  it('session manifest hash changes when a segment hash changes', () => {
    const base = [
      {
        party: 'customer',
        kind: 'conversation',
        text: 'hello',
        startMs: 0,
        endMs: 1000,
        by: 'script',
        segmentHash: 'aaa',
      },
    ] as never[];
    const other = [
      {
        party: 'customer',
        kind: 'conversation',
        text: 'hello',
        startMs: 0,
        endMs: 1000,
        by: 'script',
        segmentHash: 'bbb',
      },
    ] as never[];
    expect(computeProofSessionHash(base, '2026-12-14T00:00:00.000Z')).not.toBe(
      computeProofSessionHash(other, '2026-12-14T00:00:00.000Z')
    );
  });
});

describe('Ambient turn assignment (one-tap continuous capture)', () => {
  it('detects script family from Unicode ranges', () => {
    expect(detectSegmentLang('Replace the leaking pipe')).toBe('en-IN');
    expect(detectSegmentLang('పైపు మార్చాలి')).toBe('te-IN');
    expect(detectSegmentLang('ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ')).toBe('kn-IN');
    expect(detectSegmentLang('पाइप बदलना है')).toBe('hi-IN');
    expect(detectSegmentLang('1500')).toBeNull();
  });

  it('script match wins over alternation (Telugu segment -> technician even when customer is next)', () => {
    const res = assignSegment('పైపు మార్చాలి, వెయ్యి ఐదు వందలు', EN_TE, {
      nextParty: 'customer',
      counts: { customer: 0, technician: 0 },
    });
    expect(res.party).toBe('technician');
    expect(res.by).toBe('script');
    expect(res.detectedLang).toBe('te-IN');
    expect(res.nextState.nextParty).toBe('customer');
    expect(res.nextState.counts.technician).toBe(1);
  });

  it('Latin segment assigns to the English party by script', () => {
    const res = assignSegment('Total 1500 including parts', EN_TE, {
      nextParty: 'technician',
      counts: { customer: 0, technician: 0 },
    });
    expect(res.party).toBe('customer');
    expect(res.by).toBe('script');
  });

  it('same-language pairs fall back to strict alternation', () => {
    let state: AmbientTurnState = { nextParty: 'customer', counts: { customer: 0, technician: 0 } };
    const seq: string[] = [];
    for (const text of ['Replace the pipe', 'Fifteen hundred labour only', 'Ask me first']) {
      const res = assignSegment(text, EN_EN, state);
      seq.push(`${res.party}:${res.by}`);
      state = res.nextState;
    }
    expect(seq).toEqual(['customer:alternation', 'technician:alternation', 'customer:alternation']);
    expect(state.counts).toEqual({ customer: 2, technician: 1 });
  });

  it('spoken recording-consent check accepts clear yes in all scripts, rejects waffle', () => {
    for (const yes of ['Yes', 'हाँ', 'అవును', 'ಹೌದು', 'okay']) {
      expect(isSpokenAffirmative(yes), yes).toBe(true);
    }
    for (const no of ['yes maybe', 'not now', 'later', 'haan ruko', 'no']) {
      expect(isSpokenAffirmative(no), no).toBe(false);
    }
  });

  it('classifies spoken consent from interim-style short answers', () => {
    expect(classifySpokenConsent('Yes')).toBe('yes');
    expect(classifySpokenConsent('हाँ')).toBe('yes');
    expect(classifySpokenConsent('అవును')).toBe('yes');
    expect(classifySpokenConsent('No')).toBe('no');
    expect(classifySpokenConsent('नहीं')).toBe('no');
    expect(classifySpokenConsent('yes maybe')).toBe('unclear');
    expect(classifySpokenConsent('the weather is nice')).toBe('unclear');
    expect(classifySpokenConsent('')).toBe('unclear');
  });

  it('Devanagari segment assigns to the Hindi party', () => {
    const res = assignSegment(
      'पंद्रह सौ केवल लेबर है',
      [
        { party: 'customer' as const, lang: 'en-IN' as const },
        { party: 'technician' as const, lang: 'hi-IN' as const },
      ],
      { nextParty: 'customer', counts: { customer: 0, technician: 0 } }
    );
    expect(res.party).toBe('technician');
    expect(res.detectedLang).toBe('hi-IN');
  });
});
