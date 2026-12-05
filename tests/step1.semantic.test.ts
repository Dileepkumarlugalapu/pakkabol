import { describe, expect, it } from 'vitest';
import { compareNormalizedLabourClaims } from '../src/engine/claimNormalizer';
import { compareCommitments } from '../src/engine/comparator';
import {
  createConsentPrompt,
  invalidateStaleConsents,
  submitConsentResponse,
  toPartyConfirmation,
} from '../src/engine/consentBinder';
import { extractCommitments } from '../src/engine/extractor';
import { computeSessionHash, evaluateReceiptGate } from '../src/engine/receiptGate';
import { runRevisionPass } from '../src/engine/revisionPass';
import { BoundConsentRecord } from '../src/engine/consentBinder';

describe('Step 1 — Revision Pass, Claim Normalizer & Consent Binder', () => {
  // 1-6: Revision-window self-corrections & audit trail
  it('marks ₹2,000 as REVOKED and ₹1,500 as ACTIVE in "₹2,000, no, ₹1,500"', () => {
    const rev = runRevisionPass('₹2,000, no, ₹1,500');
    expect(rev.revokedAmounts).toEqual([2000]);
    expect(rev.hasUnresolvedRevision).toBe(false);
    expect(rev.auditTrail[0]?.kind).toBe('REVOKED_VALUE');
    expect(rev.auditTrail[0]?.value).toBe('2000');

    const extracted = extractCommitments('technician', 'Replace pipe. ₹2,000, no, ₹1,500 total.');
    expect(extracted.price.amount.value).toBe(1500);
    expect(extracted.revokedAmounts).toEqual([2000]);
    expect(extracted.rawTranscript).toBe('Replace pipe. ₹2,000, no, ₹1,500 total.');
  });

  it('handles Kannada/Telugu/Hinglish self-correction markers (illa, kaadu, nahi)', () => {
    expect(extractCommitments('technician', '2,000, illa, 1,500').price.amount.value).toBe(1500);
    expect(extractCommitments('customer', '2,000, kaadu, 1,500').price.amount.value).toBe(1500);
    expect(extractCommitments('technician', '2,000, nahi, 1,500').price.amount.value).toBe(1500);
  });

  it('marks dangling correction "₹2,000, no..." with no replacement as AMBIGUOUS and keeps gate closed', () => {
    const cText = 'Replace the pipe. No granite cutting. Total ₹1,500 including parts. Ask me first.';
    const tText = 'Replace the pipe. No granite cutting. ₹2,000, no...';

    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    expect(t.price.amount.value).toBeNull();
    expect(t.price.amount.confidence).toBe('ambiguous');

    const comps = compareCommitments(c, t);
    expect(comps.find((x) => x.termId === 'price_boundary')?.state).toBe('AMBIGUOUS');

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-12-05T07:00:00.000Z',
        technicianConfirmedAt: '2026-12-05T07:00:05.000Z',
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, {}),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('NEEDS_CLARIFICATION');
  });

  it('preserves immutable rawTranscript when extracting after revision', () => {
    const raw = 'Replace pipe. ₹2,000, sorry, ₹1,500 total.';
    const extracted = extractCommitments('customer', raw);
    expect(extracted.rawTranscript).toBe(raw);
    expect(extracted.auditTrail?.length).toBeGreaterThan(0);
  });

  // 7-10: Claim Normalizer & Equivalent vs Incomplete vs Contradictory
  it('treats "₹1,500 including labour" vs "Labour ₹1,500, no extra labour" as equivalent on labour boundary', () => {
    const c = extractCommitments('customer', '₹1,500 including labour.');
    const t = extractCommitments('technician', 'Labour ₹1,500, no extra labour.');
    expect(compareNormalizedLabourClaims(c, t)).toBe('equivalent');

    const comps = compareCommitments(c, t);
    const price = comps.find((x) => x.termId === 'price_boundary');
    expect(price?.state).toBe('AGREED');
  });

  it('treats customer omitting parts vs technician saying parts extra as UNCONFIRMED, not CONFLICT', () => {
    const c = extractCommitments('customer', 'Replace the pipe. ₹1,500.');
    const t = extractCommitments('technician', 'Replace the pipe. ₹1,500, parts extra.');
    const comps = compareCommitments(c, t);
    const parts = comps.find((x) => x.termId === 'parts_coverage');
    expect(parts?.state).toBe('UNCONFIRMED');
  });

  it('detects contradictory amounts in claimNormalizer', () => {
    const c = extractCommitments('customer', '₹1,500 including labour.');
    const t = extractCommitments('technician', 'Labour ₹2,000, no extra labour.');
    expect(compareNormalizedLabourClaims(c, t)).toBe('contradictory');
  });

  it('returns compatible_incomplete when one side omits price', () => {
    const c = extractCommitments('customer', '₹1,500 including labour.');
    const t = extractCommitments('technician', 'I will replace the pipe.');
    expect(compareNormalizedLabourClaims(c, t)).toBe('compatible_incomplete');
  });

  // 11-22: Boundary-specific consent binder & Receipt Gate integration
  it('rejects generic "okay" when there is no active confirmation prompt', () => {
    const res = submitConsentResponse({
      activePrompt: null,
      responsePromptId: 'p1',
      currentSummaryHash: 'abc',
      rawResponse: 'okay',
    });
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe('NO_ACTIVE_PROMPT');
  });

  it('binds "Yes, ₹2,300 total" to matching active prompt and summaryHash', () => {
    const prompt = createConsentPrompt({
      promptId: 'price-parts-1',
      party: 'customer',
      summaryHash: 'hash-2300',
      displayedBoundary: '₹2,300 total',
      questionText: 'Total is ₹2,300. Is that correct?',
      nowMs: 1000,
      windowMs: 10000,
    });

    const res = submitConsentResponse({
      activePrompt: prompt,
      responsePromptId: 'price-parts-1',
      currentSummaryHash: 'hash-2300',
      rawResponse: 'Yes, ₹2,300 total',
      nowMs: 4000,
    });
    expect(res.accepted).toBe(true);
    expect(res.record?.summaryHash).toBe('hash-2300');
    expect(res.record?.promptId).toBe('price-parts-1');
  });

  it('accepts Telugu/Kannada/Hindi affirmative responses (avunu, sari, haan) on active prompt', () => {
    for (const word of ['avunu', 'sari', 'haan']) {
      const prompt = createConsentPrompt({
        promptId: 'p-indic',
        party: 'technician',
        summaryHash: 'hash-1',
        displayedBoundary: '₹1,500',
        questionText: 'Correct?',
        nowMs: 1000,
      });
      const res = submitConsentResponse({
        activePrompt: prompt,
        responsePromptId: 'p-indic',
        currentSummaryHash: 'hash-1',
        rawResponse: word,
        nowMs: 2000,
      });
      expect(res.accepted).toBe(true);
    }
  });

  it('rejects negative responses ("no, change amount", "vaddu", "beda")', () => {
    for (const word of ['No, change amount', 'vaddu', 'beda']) {
      const prompt = createConsentPrompt({
        promptId: 'p-neg',
        party: 'customer',
        summaryHash: 'hash-1',
        displayedBoundary: '₹2,300',
        questionText: 'Correct?',
        nowMs: 1000,
      });
      const res = submitConsentResponse({
        activePrompt: prompt,
        responsePromptId: 'p-neg',
        currentSummaryHash: 'hash-1',
        rawResponse: word,
        nowMs: 2000,
      });
      expect(res.accepted).toBe(false);
      expect(res.reason).toBe('REJECTED_BY_PARTY');
    }
  });

  it('rejects old voice response arriving after a new prompt appears (stale promptId)', () => {
    const newPrompt = createConsentPrompt({
      promptId: 'prompt-v2',
      party: 'customer',
      summaryHash: 'hash-2400',
      displayedBoundary: '₹2,400',
      questionText: 'Total is ₹2,400. Correct?',
      nowMs: 5000,
    });
    const res = submitConsentResponse({
      activePrompt: newPrompt,
      responsePromptId: 'prompt-v1', // old promptId!
      currentSummaryHash: 'hash-2400',
      rawResponse: 'Yes',
      nowMs: 6000,
    });
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe('STALE_PROMPT_ID');
  });

  it('rejects expired voice response outside the active time window', () => {
    const prompt = createConsentPrompt({
      promptId: 'p-exp',
      party: 'customer',
      summaryHash: 'hash-1',
      displayedBoundary: '₹2,300',
      questionText: 'Correct?',
      nowMs: 1000,
      windowMs: 10000,
    });
    const res = submitConsentResponse({
      activePrompt: prompt,
      responsePromptId: 'p-exp',
      currentSummaryHash: 'hash-1',
      rawResponse: 'Yes',
      nowMs: 12000,
    });
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe('PROMPT_EXPIRED');
  });

  it('invalidates previous confirmation when amount changes from ₹2,300 to ₹2,400', () => {
    const cRes = submitConsentResponse({
      activePrompt: createConsentPrompt({
        promptId: 'p-c',
        party: 'customer',
        summaryHash: 'hash-2300',
        displayedBoundary: '₹2,300',
        questionText: 'Correct?',
        nowMs: 1000,
      }),
      responsePromptId: 'p-c',
      currentSummaryHash: 'hash-2300',
      rawResponse: 'Yes, ₹2,300 total',
      nowMs: 2000,
    });
    const consents: Partial<Record<'customer' | 'technician', BoundConsentRecord>> = {
      customer: cRes.record!,
    };

    const invalidated = invalidateStaleConsents(consents, 'hash-2400');
    expect(invalidated.customer).toBeUndefined();
  });

  it('keeps Receipt Gate closed when both parties agree on some fields but one critical field is missing', () => {
    const cText = 'Replace the leaking pipe. Total ₹1,500 including parts. Ask me first.';
    const tText = 'Replace the leaking pipe. Total ₹1,500 including parts. Will ask prior approval.';
    // Notice both omitted exclusions -> critical field exclusions is UNCONFIRMED
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const hash = computeSessionHash(cText, tText, {});
    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-12-05T07:00:00.000Z',
        technicianConfirmedAt: '2026-12-05T07:00:05.000Z',
        transcriptHashAtConfirmation: hash,
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('INCOMPLETE');
  });

  it('removes VERIFIED status via consentBinder -> Receipt Gate when transcript is edited after verification', () => {
    const cText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,500 including parts. Ask me first.';
    const tText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,500 including parts. Will ask prior approval.';
    const hash1 = computeSessionHash(cText, tText, {});

    const cConsent = submitConsentResponse({
      activePrompt: createConsentPrompt({
        promptId: 'pc1',
        party: 'customer',
        summaryHash: hash1,
        displayedBoundary: '₹1,500 total',
        questionText: 'Confirm?',
        nowMs: 1000,
      }),
      responsePromptId: 'pc1',
      currentSummaryHash: hash1,
      rawResponse: 'Yes',
      nowMs: 2000,
    }).record!;

    const tConsent = submitConsentResponse({
      activePrompt: createConsentPrompt({
        promptId: 'pt1',
        party: 'technician',
        summaryHash: hash1,
        displayedBoundary: '₹1,500 total',
        questionText: 'Confirm?',
        nowMs: 3000,
      }),
      responsePromptId: 'pt1',
      currentSummaryHash: hash1,
      rawResponse: 'Sari',
      nowMs: 4000,
    }).record!;

    const consents = { customer: cConsent, technician: tConsent };
    const comps1 = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const gate1 = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps1,
      resolutions: {},
      confirmation: toPartyConfirmation(consents, hash1),
    });
    expect(gate1.status).toBe('VERIFIED');

    // Now edit technician transcript after verification
    const tTextEdited =
      'Replace the leaking pipe. No granite cutting. Total ₹1,800 including parts. Will ask prior approval.';
    const hash2 = computeSessionHash(cText, tTextEdited, {});
    const comps2 = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tTextEdited)
    );
    const gate2 = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tTextEdited,
      comparisons: comps2,
      resolutions: {},
      confirmation: toPartyConfirmation(consents, hash2),
    });
    expect(gate2.canIssueVerifiedCard).toBe(false);
    expect(gate2.status).toBe('BLOCKED');
  });

  it('rejects ambiguous response text ("maybe later") on an active consent prompt', () => {
    const prompt = createConsentPrompt({
      promptId: 'p-amb',
      party: 'customer',
      summaryHash: 'hash-1',
      displayedBoundary: '₹1,500',
      questionText: 'Confirm?',
      nowMs: 1000,
    });
    const res = submitConsentResponse({
      activePrompt: prompt,
      responsePromptId: 'p-amb',
      currentSummaryHash: 'hash-1',
      rawResponse: 'maybe later',
      nowMs: 2000,
    });
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe('AMBIGUOUS_RESPONSE');
  });

  it('rejects consent when currentSummaryHash changed before user answered', () => {
    const prompt = createConsentPrompt({
      promptId: 'p-hash',
      party: 'customer',
      summaryHash: 'hash-old',
      displayedBoundary: '₹2,300',
      questionText: 'Confirm?',
      nowMs: 1000,
    });
    const res = submitConsentResponse({
      activePrompt: prompt,
      responsePromptId: 'p-hash',
      currentSummaryHash: 'hash-new',
      rawResponse: 'Yes',
      nowMs: 2000,
    });
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe('SUMMARY_HASH_MISMATCH');
  });

  it('handles multiple sequential revisions in one utterance ("₹2,500, no, ₹2,000, actually ₹1,500")', () => {
    const extracted = extractCommitments(
      'technician',
      'Replace pipe. ₹2,500, no, ₹2,000, actually ₹1,500 total.'
    );
    expect(extracted.price.amount.value).toBe(1500);
    expect(extracted.revokedAmounts).toContain(2500);
    expect(extracted.revokedAmounts).toContain(2000);
  });

  // Step 1 verification adversarial cases (negation vs correction)
  it('treats "₹1,500, no extra labour" as 1500 ACTIVE, not AMBIGUOUS', () => {
    const extracted = extractCommitments('technician', '₹1,500, no extra labour');
    expect(extracted.price.amount.value).toBe(1500);
    expect(extracted.price.amount.confidence).toBe('explicit');
    expect(extracted.revokedAmounts).toEqual([]);
  });

  it('treats "Labour 1,500, parts illa" as 1500 ACTIVE with negation on parts only', () => {
    const extracted = extractCommitments('technician', 'Labour 1,500, parts illa');
    expect(extracted.price.amount.value).toBe(1500);
    expect(extracted.price.amount.confidence).toBe('explicit');
    expect(extracted.price.partsIncluded.value).toBe(false);
  });

  it('revokes only 800 and leaves 1500 untouched in "1,500 labour, 800 gas, no, 900"', () => {
    const rev = runRevisionPass('1,500 labour, 800 gas, no, 900');
    expect(rev.revokedAmounts).toEqual([800]);
    expect(rev.activeTranscript).toContain('1,500 labour');
    expect(rev.activeTranscript).toContain('900');
  });

  it('marks "2,000 for gas, no, 1,500 is labour" as AMBIGUOUS because amounts belong to different dimensions', () => {
    const extracted = extractCommitments('technician', '2,000 for gas, no, 1,500 is labour');
    expect(extracted.price.amount.value).toBeNull();
    expect(extracted.price.amount.confidence).toBe('ambiguous');
  });

  it('proves a generic confirm with no active prompt cannot reach VERIFIED via toPartyConfirmation -> Receipt Gate', () => {
    const cText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,500 including parts. Ask me first.';
    const tText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,500 including parts. Will ask prior approval.';
    const hash = computeSessionHash(cText, tText, {});
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );

    const consents: Partial<Record<'customer' | 'technician', BoundConsentRecord>> = {};
    const cAttempt = submitConsentResponse({
      activePrompt: null,
      responsePromptId: 'none',
      currentSummaryHash: hash,
      rawResponse: 'okay',
    });
    if (cAttempt.accepted && cAttempt.record) consents.customer = cAttempt.record;

    const tAttempt = submitConsentResponse({
      activePrompt: null,
      responsePromptId: 'none',
      currentSummaryHash: hash,
      rawResponse: 'okay',
    });
    if (tAttempt.accepted && tAttempt.record) consents.technician = tAttempt.record;

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: toPartyConfirmation(consents, hash),
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('INCOMPLETE');
  });
});
