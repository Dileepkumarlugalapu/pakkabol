import { describe, expect, it, vi } from 'vitest';
import { extractNormalizedLabourClaim } from '../src/engine/claimNormalizer';
import { compareCommitments } from '../src/engine/comparator';
import { extractCommitments } from '../src/engine/extractor';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
  isResolutionValidForComparison,
} from '../src/engine/receiptGate';
import { runRevisionPass } from '../src/engine/revisionPass';
import { ResolutionRecord, TermId } from '../src/engine/schema';
import {
  BrowserSpeechAdapter,
  evaluateUtteranceConfidence,
} from '../src/voice/SpeechInputAdapter';

describe('P0 Audit Regressions: 8 Semantic P1s + Voice Confidence/Lifecycle Fixes', () => {
  it('P1-1: Cap ("Maximum ₹1,800") vs Fixed Total ("Total ₹1,800") is CONFLICT, never AGREED', () => {
    const c = extractCommitments('customer', 'Maximum ₹1,800 including parts');
    const t = extractCommitments('technician', 'Total ₹1,800 including parts');
    const comps = compareCommitments(c, t);
    const price = comps.find((x) => x.termId === 'price_boundary');
    expect(price?.state).toBe('CONFLICT');
  });

  it('P1-2: Rejects resolution when resolvedByTranscript does not ground the resolved amount', () => {
    const c = extractCommitments('customer', '₹1,500 total including parts');
    const t = extractCommitments('technician', '₹1,800 total including parts');
    const comps = compareCommitments(c, t);
    const priceComp = comps.find((x) => x.termId === 'price_boundary')!;

    const fabricated: ResolutionRecord = {
      termId: 'price_boundary',
      resolvedSummary: 'Agreed ₹9,999 total including parts',
      originalCustomerPosition: priceComp.customerPosition,
      originalTechnicianPosition: priceComp.technicianPosition,
      resolvedByTranscript: 'blah blah',
      customerConfirmed: true,
      technicianConfirmed: true,
      summaryHash: computeResolutionHash({
        termId: 'price_boundary',
        resolvedSummary: 'Agreed ₹9,999 total including parts',
        originalCustomerPosition: priceComp.customerPosition,
        originalTechnicianPosition: priceComp.technicianPosition,
      }),
    };

    expect(isResolutionValidForComparison(priceComp, fabricated)).toBe(false);
  });

  it('P1-3: Compositional spoken English numerals ("one thousand six hundred") extract 1600, not 1000', () => {
    const ext = extractCommitments('customer', 'Total one thousand six hundred rupees including parts');
    expect(ext.price.amount.value).toBe(1600);
  });

  it('P1-4: Parts resolution contradicting AGREED total-incl-parts blocks VERIFIED', () => {
    const cText = 'Replace pipe. No granite cutting. Total ₹1,500 including parts. Ask me first.';
    const tText = 'Replace pipe. No granite cutting. Total ₹1,500 including parts. Will ask first.';
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const partsComp = comps.find((x) => x.termId === 'parts_coverage')!;
    const resolutions: Partial<Record<TermId, ResolutionRecord>> = {
      parts_coverage: {
        termId: 'parts_coverage',
        resolvedSummary: 'Parts are extra',
        originalCustomerPosition: partsComp.customerPosition,
        originalTechnicianPosition: partsComp.technicianPosition,
        resolvedByTranscript: 'Parts are extra',
        customerConfirmed: true,
        technicianConfirmed: true,
        summaryHash: computeResolutionHash({
          termId: 'parts_coverage',
          resolvedSummary: 'Parts are extra',
          originalCustomerPosition: partsComp.customerPosition,
          originalTechnicianPosition: partsComp.technicianPosition,
        }),
      },
    };
    const hash = computeSessionHash(cText, tText, resolutions as Record<string, ResolutionRecord>);
    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions,
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-12-06T10:00:00.000Z',
        technicianConfirmedAt: '2026-12-06T10:00:05.000Z',
        transcriptHashAtConfirmation: hash,
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('BLOCKED');
  });

  it('P1-5: Conditional price ("₹1,800 total if needed") is AMBIGUOUS, never AGREED', () => {
    const c = extractCommitments('customer', '₹1,800 total if needed');
    const t = extractCommitments('technician', '₹1,800 total if needed');
    expect(c.price.amount.confidence).toBe('conditional');
    const comps = compareCommitments(c, t);
    expect(comps.find((x) => x.termId === 'price_boundary')?.state).toBe('AMBIGUOUS');
  });

  it('P1-6: Differing partsEstimate (₹800 vs ₹900) triggers parts_coverage CONFLICT', () => {
    const c = extractCommitments('customer', '₹1,500 labour only, parts extra, parts ₹800');
    const t = extractCommitments('technician', '₹1,500 labour only, parts extra, parts ₹900');
    const comps = compareCommitments(c, t);
    expect(comps.find((x) => x.termId === 'parts_coverage')?.state).toBe('CONFLICT');
  });

  it('P1-7: Contradictory "including labour, extra labour charged separately" is AMBIGUOUS', () => {
    const t = extractCommitments(
      'technician',
      '₹1,500 total including labour, extra labour charged separately'
    );
    expect(t.price.basis.confidence).toBe('ambiguous');
    expect(extractNormalizedLabourClaim(t).labourIncludedInBoundary).toBeNull();
    const comps = compareCommitments(
      extractCommitments('customer', '₹1,500 total including labour'),
      t
    );
    expect(comps.find((x) => x.termId === 'price_boundary')?.state).toBe('AMBIGUOUS');
  });

  it('P1-8: Mid-clause retracted price ("₹1,500 total, sorry, that was wrong.") revokes 1500 and is AMBIGUOUS', () => {
    const rev = runRevisionPass('₹1,500 total, sorry, that was wrong.');
    expect(rev.revokedAmounts).toEqual([1500]);
    expect(rev.hasUnresolvedRevision).toBe(true);
    const ext = extractCommitments('customer', '₹1,500 total, sorry, that was wrong.');
    expect(ext.price.amount.value).toBeNull();
    expect(ext.price.amount.confidence).toBe('ambiguous');
  });

  it('Voice P0-2: Indic numeral words ("మొత్తం వెయ్యి ఐదు వందలు") trigger low-confidence readback check', () => {
    const res = evaluateUtteranceConfidence('మొత్తం వెయ్యి ఐదు వందలు', 0.2, 'readback_only');
    expect(res.amount).toBe(1500);
    expect(res.requiresReadbackConsent).toBe(true);
    expect(res.blockTranscript).toBe(false);
  });

  it('Voice P0-3: Stopped BrowserSpeechAdapter ignores stale onresult/onerror/onend events', () => {
    const fakeRec = {
      lang: '',
      continuous: false,
      interimResults: false,
      onresult: null as ((ev: unknown) => void) | null,
      onerror: null as ((ev: { error: string }) => void) | null,
      onend: null as (() => void) | null,
      start: vi.fn(),
      stop: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    };
    const onResult = vi.fn();
    const onError = vi.fn();
    const onEnd = vi.fn();

    const adapter = new BrowserSpeechAdapter('en-IN', () => fakeRec as never);
    adapter.start(onResult, onError, onEnd);
    const savedOnEnd = fakeRec.onend;
    const savedOnError = fakeRec.onerror;
    adapter.stop();

    // Even if a browser fires stale callbacks after stop(), they are ignored
    savedOnError?.({ error: 'aborted' });
    savedOnEnd?.();
    expect(onError).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });
});
