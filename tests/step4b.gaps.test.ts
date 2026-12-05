import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import {
  createConsentPrompt,
  submitConsentResponse,
  toPartyConfirmation,
} from '../src/engine/consentBinder';
import { extractCommitments } from '../src/engine/extractor';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
} from '../src/engine/receiptGate';
import { ResolutionRecord, TermId } from '../src/engine/schema';
import { buildBilingualJobCard } from '../src/voice/bilingualJobCard';
import {
  clearSessionState,
  loadSessionState,
  PersistedSessionState,
  restoreSessionConsents,
  saveSessionState,
  StorageLike,
} from '../src/voice/sessionRecovery';
import { getRecordedModeBadge } from '../src/voice/SpeechInputAdapter';

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Step 4b: Stage Script Alignment, Session Recovery, Bilingual Card & Badges', () => {
  it('matches stage script with native-script numerals, resolves to ₹2,300 via consentBinder, and matches digit variant', () => {
    const custNative = 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.';
    const techNative =
      'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.';

    const custExt = extractCommitments('customer', custNative);
    const techExt = extractCommitments('technician', techNative);
    expect(custExt.price.amount.value).toBe(1500);
    expect(techExt.price.amount.value).toBe(1500);

    const compsNative = compareCommitments(custExt, techExt);
    const partsComp = compsNative.find((c) => c.termId === 'parts_coverage');
    expect(partsComp?.state).toBe('CONFLICT');

    // Digit variant must produce identical comparison states
    const custDigits = 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం ₹1,500, అన్ని కలిపి.';
    const techDigits = 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ₹1,500 ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ₹800 ಆಗುತ್ತೆ.';
    const compsDigits = compareCommitments(
      extractCommitments('customer', custDigits),
      extractCommitments('technician', techDigits)
    );
    expect(compsDigits.map((c) => c.state)).toEqual(compsNative.map((c) => c.state));

    // Resolve all non-agreed terms to ₹2,300 total and verify via consentBinder
    const termSummaries: Record<TermId, string> = {
      price_boundary: '₹2,300 maximum total including gas refill and parts',
      parts_coverage: 'Parts included in ₹2,300 total',
      exclusions: 'No exclusions',
      extra_work_auth: 'Any extra work, ask me first before starting',
      repair_scope: 'Refill AC gas',
    };
    const resolutions: Partial<Record<TermId, ResolutionRecord>> = {};
    for (const comp of compsNative) {
      if (comp.state !== 'AGREED') {
        const summary = termSummaries[comp.termId];
        const base: ResolutionRecord = {
          termId: comp.termId,
          resolvedSummary: summary,
          originalCustomerPosition: comp.customerPosition,
          originalTechnicianPosition: comp.technicianPosition,
          resolvedByTranscript: summary,
          customerConfirmed: true,
          technicianConfirmed: true,
        };
        resolutions[comp.termId] = {
          ...base,
          summaryHash: computeResolutionHash(base),
        };
      }
    }

    const sessionHash = computeSessionHash(
      custNative,
      techNative,
      resolutions as Record<string, ResolutionRecord>
    );
    const cp = createConsentPrompt({
      promptId: 'c1',
      party: 'customer',
      summaryHash: sessionHash,
      displayedBoundary: '₹2,300 total',
      questionText: 'Confirm ₹2,300?',
      nowMs: 1000,
    });
    const cb = submitConsentResponse({
      activePrompt: cp,
      responsePromptId: 'c1',
      currentSummaryHash: sessionHash,
      rawResponse: 'avunu',
      nowMs: 2000,
    });
    const tp = createConsentPrompt({
      promptId: 't1',
      party: 'technician',
      summaryHash: sessionHash,
      displayedBoundary: '₹2,300 total',
      questionText: 'Confirm ₹2,300?',
      nowMs: 3000,
    });
    const tb = submitConsentResponse({
      activePrompt: tp,
      responsePromptId: 't1',
      currentSummaryHash: sessionHash,
      rawResponse: 'sari',
      nowMs: 4000,
    });

    const gate = evaluateReceiptGate({
      customerTranscript: custNative,
      technicianTranscript: techNative,
      comparisons: compsNative,
      resolutions,
      confirmation: toPartyConfirmation(
        { customer: cb.record!, technician: tb.record! },
        sessionHash
      ),
    });
    expect(gate.status).toBe('VERIFIED');
    expect(gate.canIssueVerifiedCard).toBe(true);
  });

  it('stage liveness proof: customer saying వెయ్యి ఆరు వందలు (1600) triggers price_boundary CONFLICT in addition to parts', () => {
    const cust1600 = 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఆరు వందలు, అన్ని కలిపి.';
    const tech1500 =
      'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.';

    const custExt = extractCommitments('customer', cust1600);
    const techExt = extractCommitments('technician', tech1500);
    expect(custExt.price.amount.value).toBe(1600);
    expect(techExt.price.amount.value).toBe(1500);

    const comps = compareCommitments(custExt, techExt);
    expect(comps.find((c) => c.termId === 'price_boundary')?.state).toBe('CONFLICT');
    expect(comps.find((c) => c.termId === 'parts_coverage')?.state).toBe('CONFLICT');
  });

  it('persists session recovery to sessionStorage, restores valid consents, wipes on Start Over, and invalidates stale hash', () => {
    const storage = makeMemoryStorage();
    const cust = 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.';
    const tech = 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್.';
    const sessionHash = computeSessionHash(cust, tech, {});

    const cp = createConsentPrompt({
      promptId: 'c-rec',
      party: 'customer',
      summaryHash: sessionHash,
      displayedBoundary: '₹1,500',
      questionText: 'Confirm?',
      nowMs: 1000,
    });
    const cb = submitConsentResponse({
      activePrompt: cp,
      responsePromptId: 'c-rec',
      currentSummaryHash: sessionHash,
      rawResponse: 'Yes',
      nowMs: 2000,
    });

    const state: PersistedSessionState = {
      customerLang: 'te-IN',
      technicianLang: 'kn-IN',
      customerTranscript: cust,
      technicianTranscript: tech,
      resolutions: {},
      consents: { customer: cb.record! },
      isDemoSampleMode: true,
      isRecordedAudioMode: false,
      recordedAudioUrl: null,
      isSynthesisedClip: false,
      savedAtIso: '2026-12-05T09:00:00.000Z',
    };

    saveSessionState(state, storage);
    const loaded = loadSessionState(storage);
    expect(loaded).not.toBeNull();
    expect(loaded!.customerTranscript).toBe(cust);
    expect(restoreSessionConsents(loaded!).customer).toBeDefined();

    // If transcript changed -> summaryHash differs -> stale consents are invalidated
    const tampered: PersistedSessionState = {
      ...loaded!,
      customerTranscript: `${cust} extra`,
    };
    expect(restoreSessionConsents(tampered)).toEqual({});

    // Start Over wipes sessionStorage
    clearSessionState(storage);
    expect(loadSessionState(storage)).toBeNull();
  });

  it('buildBilingualJobCard lists all 5 terms with digits + native words under 1,000 chars', () => {
    const cust = 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.';
    const tech = 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್.';
    const comps = compareCommitments(
      extractCommitments('customer', cust),
      extractCommitments('technician', tech)
    );
    const priceComp = comps.find((c) => c.termId === 'price_boundary')!;
    const basePrice: ResolutionRecord = {
      termId: 'price_boundary',
      resolvedSummary: '₹2,300 total',
      originalCustomerPosition: priceComp.customerPosition,
      originalTechnicianPosition: priceComp.technicianPosition,
      resolvedByTranscript: '₹2,300 total',
      customerConfirmed: true,
      technicianConfirmed: true,
    };
    const resolutions: Partial<Record<TermId, ResolutionRecord>> = {
      price_boundary: { ...basePrice, summaryHash: computeResolutionHash(basePrice) },
    };

    const card = buildBilingualJobCard({
      comparisons: comps,
      resolutions,
      customerLang: 'te-IN',
      technicianLang: 'kn-IN',
    });

    expect(card.length).toBeLessThanOrEqual(1000);
    expect(card).toContain('Price/ధర/ಬೆಲೆ');
    expect(card).toContain('Parts/విడిభాగాలు/ಬಿಡಿಭಾಗಗಳು');
    expect(card).toContain('Exclusions/మార్పుల్లేవు/ಬದಲಾವಣೆ ಇಲ್ಲ');
    expect(card).toContain('Extra/అదనపు పని/ಹೆಚ್ಚುವರಿ ಕೆಲಸ');
    expect(card).toContain('Work/పని/ಕೆಲಸ');
    expect(card).toContain('₹2,300');
    expect(card).toContain('రెండు వేల మూడు వందలు రూపాయలు');
    expect(card).toContain('ಎರಡು ಸಾವಿರದ ಮುನ್ನೂರು ರೂಪಾಯಿ');
  });

  it('getRecordedModeBadge returns all three badge states accurately', () => {
    expect(getRecordedModeBadge(null, false)).toBe('Deterministic sample');
    expect(getRecordedModeBadge('/audio/technician_kn.mp3', false)).toBe(
      'Recorded technician audio · live extraction and verification'
    );
    expect(getRecordedModeBadge('/audio/technician_kn.mp3', true)).toBe(
      'Synthesised technician voice · live extraction and verification'
    );
  });
});
