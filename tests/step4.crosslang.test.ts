import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import {
  createConsentPrompt,
  submitConsentResponse,
  toPartyConfirmation,
} from '../src/engine/consentBinder';
import { extractCommitments } from '../src/engine/extractor';
import { selectNextIntervention } from '../src/engine/intervention';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
} from '../src/engine/receiptGate';
import { ResolutionRecord, TermId } from '../src/engine/schema';
import {
  formatBilingualInterventionPair,
  formatLocalizedIntervention,
} from '../src/voice/bilingualIntervention';

describe('Step 4: Cross-Language Agreement Verification (TE <-> KN)', () => {
  it('blocks mismatched TE customer and KN technician statements, formats bilingual intervention, and verifies only after mutual consent', () => {
    const customerTranscript = 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం ₹1,500, అన్ని కలిపి.';
    const technicianTranscript = 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ₹1,500 ಲೇಬರ್ ಮಾತ್ರ, ಪಾರ್ಟ್ಸ್ ಬೇರೆ.';

    const customerCommitments = extractCommitments('customer', customerTranscript);
    const technicianCommitments = extractCommitments('technician', technicianTranscript);
    const comparisons = compareCommitments(customerCommitments, technicianCommitments);

    const priceComp = comparisons.find((c) => c.termId === 'price_boundary');
    expect(priceComp?.state).toBe('CONFLICT');

    // Gate must remain closed while conflict is unresolved
    const blockedGate = evaluateReceiptGate({
      customerTranscript,
      technicianTranscript,
      comparisons,
      resolutions: {},
      confirmation: {
        customerConfirmed: false,
        technicianConfirmed: false,
        transcriptHashAtConfirmation: null,
      },
    });
    expect(blockedGate.canIssueVerifiedCard).toBe(false);
    expect(blockedGate.status).toBe('BLOCKED');

    // Bilingual intervention generated for TE customer and KN technician
    const intervention = selectNextIntervention(comparisons, {});
    expect(intervention).not.toBeNull();
    const bilingual = formatBilingualInterventionPair(intervention!, 'te-IN', 'kn-IN');
    expect(bilingual.english).toContain('agreed amount');
    expect(bilingual.customerPrompt).toContain('కస్టమర్');
    expect(bilingual.technicianPrompt).toContain('ಗ್ರಾಹಕರು');

    // Resolve all non-agreed terms with term-appropriate agreed summaries
    const termSummaries: Record<TermId, string> = {
      price_boundary: '₹1,800 maximum total including gas and parts',
      parts_coverage: 'Parts included in ₹1,800 total',
      exclusions: 'No exclusions',
      extra_work_auth: 'Any extra work, ask me first before starting',
      repair_scope: 'Refill AC gas',
    };
    const resolutions: Partial<Record<TermId, ResolutionRecord>> = {};
    for (const comp of comparisons) {
      if (comp.state !== 'AGREED') {
        const summary = termSummaries[comp.termId];
        const baseRecord: ResolutionRecord = {
          termId: comp.termId,
          resolvedSummary: summary,
          originalCustomerPosition: comp.customerPosition,
          originalTechnicianPosition: comp.technicianPosition,
          resolvedByTranscript: summary,
          customerConfirmed: true,
          technicianConfirmed: true,
        };
        resolutions[comp.termId] = {
          ...baseRecord,
          summaryHash: computeResolutionHash(baseRecord),
        };
      }
    }

    const sessionHash = computeSessionHash(
      customerTranscript,
      technicianTranscript,
      resolutions as Record<string, ResolutionRecord>
    );

    // Only customer confirms -> gate MUST remain closed
    const custPrompt = createConsentPrompt({
      promptId: 'cust-1',
      party: 'customer',
      summaryHash: sessionHash,
      displayedBoundary: '₹1,800 total',
      questionText: 'Confirm ₹1,800 total?',
      nowMs: 1000,
    });
    const custBound = submitConsentResponse({
      activePrompt: custPrompt,
      responsePromptId: 'cust-1',
      currentSummaryHash: sessionHash,
      rawResponse: 'avunu',
      nowMs: 2000,
    });
    expect(custBound.accepted).toBe(true);

    const oneSidedGate = evaluateReceiptGate({
      customerTranscript,
      technicianTranscript,
      comparisons,
      resolutions,
      confirmation: toPartyConfirmation({ customer: custBound.record! }, sessionHash),
    });
    expect(oneSidedGate.canIssueVerifiedCard).toBe(false);

    // Technician also confirms -> Receipt Gate opens VERIFIED
    const techPrompt = createConsentPrompt({
      promptId: 'tech-1',
      party: 'technician',
      summaryHash: sessionHash,
      displayedBoundary: '₹1,800 total',
      questionText: 'Confirm ₹1,800 total?',
      nowMs: 3000,
    });
    const techBound = submitConsentResponse({
      activePrompt: techPrompt,
      responsePromptId: 'tech-1',
      currentSummaryHash: sessionHash,
      rawResponse: 'sari',
      nowMs: 4000,
    });
    expect(techBound.accepted).toBe(true);

    const verifiedGate = evaluateReceiptGate({
      customerTranscript,
      technicianTranscript,
      comparisons,
      resolutions,
      confirmation: toPartyConfirmation(
        { customer: custBound.record!, technician: techBound.record! },
        sessionHash
      ),
    });
    expect(verifiedGate.canIssueVerifiedCard).toBe(true);
    expect(verifiedGate.status).toBe('VERIFIED');
  });

  it('formats localized interventions across all 5 TermIds in te-IN, kn-IN, hi-IN, and en-IN', () => {
    const terms: TermId[] = [
      'price_boundary',
      'parts_coverage',
      'exclusions',
      'extra_work_auth',
      'repair_scope',
    ];
    for (const termId of terms) {
      const prompt = {
        termId,
        customerSummary: 'A',
        technicianSummary: 'B',
        question: 'English neutral question?',
      };
      expect(formatLocalizedIntervention(prompt, 'en-IN')).toBe('English neutral question?');
      expect(formatLocalizedIntervention(prompt, 'te-IN').length).toBeGreaterThan(10);
      expect(formatLocalizedIntervention(prompt, 'kn-IN').length).toBeGreaterThan(10);
      expect(formatLocalizedIntervention(prompt, 'hi-IN').length).toBeGreaterThan(10);
    }
  });
});
