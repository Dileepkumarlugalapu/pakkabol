import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import { FROZEN_KITCHEN_PIPE_DEMO } from '../src/engine/demoScenarios';
import { extractCommitments } from '../src/engine/extractor';
import { selectNextIntervention } from '../src/engine/intervention';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
} from '../src/engine/receiptGate';
import { ResolutionRecord, TermId } from '../src/engine/schema';

describe('End-to-End 10-Step Agreement & Receipt Gate Workflow', () => {
  it('completes capture -> mismatch -> intervention -> targeted resolution -> mutual confirm -> VERIFIED -> edit invalidation', () => {
    const cText = FROZEN_KITCHEN_PIPE_DEMO.customerTranscript;
    const tText = FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript;

    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);

    // 1. Initial gate must be BLOCKED even if both parties click confirm prematurely
    const initialGate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, {}),
      },
    });
    expect(initialGate.status).toBe('BLOCKED');
    expect(initialGate.canIssueVerifiedCard).toBe(false);

    // 2. Step through interventions and resolve all 4 blocking terms
    const resolutions: Partial<Record<TermId, ResolutionRecord>> = {};
    const resolutionTextByTerm: Record<string, string> = {
      price_boundary: '₹1,800 maximum total',
      parts_coverage: 'Parts included within ₹1,800 maximum',
      exclusions: 'No granite cutting without separate customer approval',
      extra_work_auth: 'Prior customer approval required for any extra work',
    };

    for (let i = 0; i < 4; i += 1) {
      const next = selectNextIntervention(comps, resolutions);
      expect(next).not.toBeNull();
      const comp = comps.find((x) => x.termId === next!.termId)!;
      resolutions[comp.termId] = {
        termId: comp.termId,
        resolvedSummary: resolutionTextByTerm[comp.termId],
        originalCustomerPosition: comp.customerPosition,
        originalTechnicianPosition: comp.technicianPosition,
        resolvedByTranscript: resolutionTextByTerm[comp.termId],
        customerConfirmed: true,
        technicianConfirmed: true,
        summaryHash: computeResolutionHash({
          termId: comp.termId,
          resolvedSummary: resolutionTextByTerm[comp.termId],
          originalCustomerPosition: comp.customerPosition,
          originalTechnicianPosition: comp.technicianPosition,
        }),
      };
    }

    expect(selectNextIntervention(comps, resolutions)).toBeNull();

    // 3. Mutual confirmation unlocks VERIFIED
    const verifiedHash = computeSessionHash(
      cText,
      tText,
      resolutions as Record<string, ResolutionRecord>
    );
    const verifiedGate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions,
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-11-28T10:00:00.000Z',
        technicianConfirmedAt: '2026-11-28T10:00:05.000Z',
        transcriptHashAtConfirmation: verifiedHash,
      },
    });
    expect(verifiedGate.status).toBe('VERIFIED');
    expect(verifiedGate.canIssueVerifiedCard).toBe(true);

    // 4. Editing customer transcript invalidates VERIFIED immediately
    const editedCustomer = `${cText} Also replace the tap.`;
    const compsAfterEdit = compareCommitments(
      extractCommitments('customer', editedCustomer),
      t
    );
    const invalidatedGate = evaluateReceiptGate({
      customerTranscript: editedCustomer,
      technicianTranscript: tText,
      comparisons: compsAfterEdit,
      resolutions,
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: verifiedHash, // stale hash!
      },
    });
    expect(invalidatedGate.canIssueVerifiedCard).toBe(false);
    expect(invalidatedGate.status).not.toBe('VERIFIED');
  });
});
