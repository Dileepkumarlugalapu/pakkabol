import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import {
  createConsentPrompt,
  submitConsentResponse,
  toPartyConfirmation,
} from '../src/engine/consentBinder';
import { extractCommitments } from '../src/engine/extractor';
import { normalizeIndicNumbers } from '../src/engine/indicParser';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
} from '../src/engine/receiptGate';
import { ResolutionRecord, TermId } from '../src/engine/schema';
import { getAgreementHeading } from '../src/voice/bilingualJobCard';
import { getRecordedModeBadge } from '../src/voice/SpeechInputAdapter';

describe('Step 4c: Compositional Numerals, Secondary-Amount Guard, Stage Resolutions & Headings', () => {
  it('parses compositional Telugu numerals (1,200 / 1,800 / 2,300 / 2,500)', () => {
    expect(normalizeIndicNumbers('మొత్తం వెయ్యి రెండు వందలు')).toContain('₹1200');
    expect(normalizeIndicNumbers('మొత్తం వెయ్యి ఎనిమిది వందలు')).toContain('₹1800');
    expect(normalizeIndicNumbers('మొత్తం రెండు వేల మూడు వందలు')).toContain('₹2300');
    expect(normalizeIndicNumbers('మొత్తం రెండున్నర వేలు')).toContain('₹2500');
    expect(normalizeIndicNumbers('మొత్తం రెండు వేల ఐదు వందలు')).toContain('₹2500');
  });

  it('parses compositional Kannada numerals with -ದ joiner (1,200 / 2,300 / 2,500, PENDING_NATIVE_REVIEW)', () => {
    expect(normalizeIndicNumbers('ಒಟ್ಟು ಒಂದು ಸಾವಿರದ ಇನ್ನೂರು')).toContain('₹1200');
    expect(normalizeIndicNumbers('ಒಟ್ಟು ಒಂದು ಸಾವಿರದ ಎರಡು ನೂರು')).toContain('₹1200');
    expect(normalizeIndicNumbers('ಒಟ್ಟು ಎರಡು ಸಾವಿರದ ಮುನ್ನೂರು')).toContain('₹2300');
    expect(normalizeIndicNumbers('ಒಟ್ಟು ಎರಡೂವರೆ ಸಾವಿರ')).toContain('₹2500');
    expect(normalizeIndicNumbers('ಒಟ್ಟು ಎರಡು ಸಾವಿರದ ಐದು ನೂರು')).toContain('₹2500');
  });

  it('secondary-amount rule: reversed order "Gas 800, labour 1,500" extracts labour 1500 and partsEstimate 800', () => {
    const ext = extractCommitments('technician', 'Gas 800, labour 1,500');
    expect(ext.price.amount.value).toBe(1500);
    expect(ext.price.partsEstimate?.value).toBe(800);
  });

  it('secondary-amount rule: "Total 2,300: labour 1,500, gas 800" extracts 2300 total with parts included', () => {
    const ext = extractCommitments('technician', 'Total 2,300: labour 1,500, gas 800');
    expect(ext.price.amount.value).toBe(2300);
    expect(ext.price.basis.value).toBe('total');
    expect(ext.price.partsIncluded.value).toBe(true);
  });

  it('secondary-amount rule: old ambiguous line 3 must NOT silently produce 2300 total', () => {
    const ext = extractCommitments(
      'technician',
      'ಸರಿ, ಎರಡು ಸಾವಿರದ ಮುನ್ನೂರು ಓಕೆ. ಗ್ಯಾಸ್ ಎಂಟು ನೂರು ಬೇರೆ.'
    );
    expect(ext.price.basis.value).not.toBe('total');
    expect(ext.price.amount.confidence).toBe('ambiguous');
  });

  it('secondary-amount rule: original technician line stores partsEstimate 800 alongside labour 1500', () => {
    const ext = extractCommitments(
      'technician',
      'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.'
    );
    expect(ext.price.amount.value).toBe(1500);
    expect(ext.price.partsEstimate?.value).toBe(800);
    expect(ext.price.basis.value).toBe('labour_only');
    expect(ext.price.partsIncluded.value).toBe(false);
  });

  it('restores "Any extra work requires customer approval first" as a passing extraction test', () => {
    const ext = extractCommitments('customer', 'Any extra work requires customer approval first');
    expect(ext.extraWork.priorApprovalRequired.value).toBe(true);
  });

  it('parses new Telugu and Kannada stage resolution lines as 2300 total, parts included, and opens Receipt Gate', () => {
    const teRes = 'సరే, మొత్తం రెండు వేల మూడు వందలు, అన్ని కలిపి.';
    const knRes = 'ಸರಿ, ಒಟ್ಟು ಎರಡು ಸಾವಿರದ ಮುನ್ನೂರು, ಗ್ಯಾಸ್ ಸೇರಿ.';

    const teExt = extractCommitments('customer', teRes);
    const knExt = extractCommitments('technician', knRes);
    expect(teExt.price.amount.value).toBe(2300);
    expect(teExt.price.basis.value).toBe('total');
    expect(teExt.price.partsIncluded.value).toBe(true);
    expect(knExt.price.amount.value).toBe(2300);
    expect(knExt.price.basis.value).toBe('total');
    expect(knExt.price.partsIncluded.value).toBe(true);

    const custInit = 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.';
    const techInit =
      'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.';
    const comps = compareCommitments(
      extractCommitments('customer', custInit),
      extractCommitments('technician', techInit)
    );

    const termSummaries: Record<TermId, string> = {
      price_boundary: teRes,
      parts_coverage: knRes,
      exclusions: 'No exclusions',
      extra_work_auth: 'Any extra work requires customer approval first',
      repair_scope: 'Refill AC gas',
    };
    const resolutions: Partial<Record<TermId, ResolutionRecord>> = {};
    for (const c of comps) {
      if (c.state !== 'AGREED') {
        const s = termSummaries[c.termId];
        const base: ResolutionRecord = {
          termId: c.termId,
          resolvedSummary: s,
          originalCustomerPosition: c.customerPosition,
          originalTechnicianPosition: c.technicianPosition,
          resolvedByTranscript: s,
          customerConfirmed: true,
          technicianConfirmed: true,
        };
        resolutions[c.termId] = { ...base, summaryHash: computeResolutionHash(base) };
      }
    }

    const hash = computeSessionHash(
      custInit,
      techInit,
      resolutions as Record<string, ResolutionRecord>
    );
    const cp = createConsentPrompt({
      promptId: 'c1',
      party: 'customer',
      summaryHash: hash,
      displayedBoundary: '₹2,300 total',
      questionText: 'Confirm?',
      nowMs: 1000,
    });
    const cb = submitConsentResponse({
      activePrompt: cp,
      responsePromptId: 'c1',
      currentSummaryHash: hash,
      rawResponse: 'avunu',
      nowMs: 2000,
    });
    const tp = createConsentPrompt({
      promptId: 't1',
      party: 'technician',
      summaryHash: hash,
      displayedBoundary: '₹2,300 total',
      questionText: 'Confirm?',
      nowMs: 3000,
    });
    const tb = submitConsentResponse({
      activePrompt: tp,
      responsePromptId: 't1',
      currentSummaryHash: hash,
      rawResponse: 'sari',
      nowMs: 4000,
    });

    const gate = evaluateReceiptGate({
      customerTranscript: custInit,
      technicianTranscript: techInit,
      comparisons: comps,
      resolutions,
      confirmation: toPartyConfirmation(
        { customer: cb.record!, technician: tb.record! },
        hash
      ),
    });
    expect(gate.status).toBe('VERIFIED');
    expect(gate.canIssueVerifiedCard).toBe(true);
  });

  it('treats placeholder audio (< 1 KB) as Deterministic sample and supports isSynthesised badge', () => {
    expect(getRecordedModeBadge('/audio/technician_kn.mp3', true, 417)).toBe(
      'Deterministic sample'
    );
    expect(getRecordedModeBadge('/audio/technician_kn.mp3', true, 4096)).toBe(
      'Synthesised technician voice · live extraction and verification'
    );
    expect(getRecordedModeBadge('/audio/technician_kn.mp3', false, 4096)).toBe(
      'Recorded technician audio · live extraction and verification'
    );
  });

  it('returns Agreement Review until VERIFIED and Verified Job Card only after', () => {
    expect(getAgreementHeading(false)).toBe('Agreement Review');
    expect(getAgreementHeading(true)).toBe('Verified Job Card');
  });
});
