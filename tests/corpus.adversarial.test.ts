import { describe, expect, it } from 'vitest';
import { extractCommitments } from '../src/engine/extractor';
import { compareCommitments } from '../src/engine/comparator';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
} from '../src/engine/receiptGate';
import { ResolutionRecord } from '../src/engine/schema';

describe('Adversarial Corpus & Receipt Gate Hardening', () => {
  it('preserves negation: "no need to replace the tap" vs "replace the tap" is CONFLICT', () => {
    const c = extractCommitments('customer', 'Replace the pipe. No need to replace the tap.');
    const t = extractCommitments('technician', 'I will replace the pipe and replace the tap.');
    const comps = compareCommitments(c, t);
    const scope = comps.find((x) => x.termId === 'repair_scope');
    expect(scope?.state).toBe('CONFLICT');
  });

  it('does not confuse matching numbers with different qualifiers (₹1,500 total vs ₹1,500 labour)', () => {
    const c = extractCommitments('customer', 'Total ₹1,500.');
    const t = extractCommitments('technician', '₹1,500 labour only.');
    const comps = compareCommitments(c, t);
    const price = comps.find((x) => x.termId === 'price_boundary');
    expect(price?.state).toBe('CONFLICT');
  });

  it('marks vague/ambiguous statements ("we\'ll see", "fix everything") as AMBIGUOUS and blocks VERIFIED', () => {
    const cText = 'Fix everything. About that much.';
    const tText = "We'll see, do the usual.";
    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);

    const gate = evaluateReceiptGate({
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
    expect(gate.status).toBe('NEEDS_CLARIFICATION');
    expect(gate.canIssueVerifiedCard).toBe(false);
  });

  it('denies VERIFIED if transcript changes after confirmation (stale hash)', () => {
    const cText = 'Replace the leaking pipe. Total ₹1,800 including parts. Prior approval required.';
    const tText = 'Replace the leaking pipe. Total ₹1,800 including parts. Will ask prior approval.';
    const oldHash = computeSessionHash(cText, tText, {});

    const editedTechText = 'Replace the leaking pipe. Total ₹2,200 including parts. Will ask prior approval.';
    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', editedTechText);
    const comps = compareCommitments(c, t);

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: editedTechText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: oldHash,
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('BLOCKED');
  });

  it('denies VERIFIED when a resolution is only confirmed by one party', () => {
    const cText = 'Replace the leaking pipe. Total ₹1,500 including parts. Prior approval required.';
    const tText = 'Replace the leaking pipe. ₹1,500 labour only, parts extra. Will ask prior approval.';
    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);

    const partialRes: Record<string, ResolutionRecord> = {
      price_boundary: {
        termId: 'price_boundary',
        resolvedSummary: '₹1,800 total',
        originalCustomerPosition: '₹1,500',
        originalTechnicianPosition: '₹1,500 labour',
        resolvedByTranscript: 'Okay ₹1,800 total',
        customerConfirmed: true,
        technicianConfirmed: false, // NOT confirmed by technician!
      },
      parts_coverage: {
        termId: 'parts_coverage',
        resolvedSummary: 'Parts included up to ₹1,800',
        originalCustomerPosition: 'Parts included',
        originalTechnicianPosition: 'Parts extra',
        resolvedByTranscript: 'Parts included',
        customerConfirmed: true,
        technicianConfirmed: true,
      },
    };

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: partialRes,
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, partialRes),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('BLOCKED');
  });

  // Reviewer R2/R3 counterexamples
  it('does not treat "Around ₹1,500 total" vs "Maximum ₹1,500 total" as AGREED', () => {
    const c = extractCommitments('customer', 'Replace the pipe. Around ₹1,500 total including parts.');
    const t = extractCommitments('technician', 'Replace the pipe. Maximum ₹1,500 total including parts.');
    const comps = compareCommitments(c, t);
    const price = comps.find((x) => x.termId === 'price_boundary');
    expect(price?.state).toBe('CONFLICT');
  });

  it('ignores non-price measurements like "100mm pipe" when extracting ₹1,500', () => {
    const c = extractCommitments('customer', 'Replace the 100mm pipe. Total ₹1,500.');
    expect(c.price.amount.value).toBe(1500);
  });

  it('handles "no parts included" and "parts are not included" as false (not true)', () => {
    const t1 = extractCommitments('technician', 'Total ₹1,500, no parts included.');
    const t2 = extractCommitments('technician', '₹1,500, parts are not included.');
    expect(t1.price.partsIncluded.value).toBe(false);
    expect(t2.price.partsIncluded.value).toBe(false);
  });

  it('preserves negation on "No prior approval needed" and "You shouldn\'t cut the granite"', () => {
    const t = extractCommitments('technician', 'No prior approval needed, will do extra work if needed.');
    expect(t.extraWork.priorApprovalRequired.value).toBe(false);
    expect(t.extraWork.unilateralExtraWork.value).toBe(true);

    const c = extractCommitments('customer', "Replace the pipe without cutting the granite. You shouldn't cut the granite.");
    expect(c.work.repairItems.value).toContain('pipe_replacement');
    expect(c.work.exclusions.value).toContain('granite_cutting');
    expect(c.work.allowedActions.value).toEqual([]);
  });

  it('never marks conditional repair ("May replace the pipe if needed") as AGREED', () => {
    const c = extractCommitments('customer', 'Replace the pipe.');
    const t = extractCommitments('technician', 'May replace the pipe if needed.');
    const comps = compareCommitments(c, t);
    const scope = comps.find((x) => x.termId === 'repair_scope');
    expect(scope?.state).not.toBe('AGREED');
  });

  it('denies VERIFIED when comparisons array is empty or partial', () => {
    const gate = evaluateReceiptGate({
      customerTranscript: 'hi',
      technicianTranscript: 'hi',
      comparisons: [],
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: computeSessionHash('hi', 'hi', {}),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('INCOMPLETE');
  });

  it('denies VERIFIED when a stale ResolutionRecord no longer matches updated transcript positions', () => {
    const cText = 'Replace the leaking pipe. Total ₹1,500 including parts. Prior approval required.';
    const tTextUpdated = 'Replace the leaking pipe. ₹3,500 labour only, parts extra. Will ask prior approval.';
    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tTextUpdated);
    const comps = compareCommitments(c, t);

    const staleRes: Record<string, ResolutionRecord> = {
      price_boundary: {
        termId: 'price_boundary',
        resolvedSummary: '₹1,800 total',
        originalCustomerPosition: '₹1,500 (total)',
        originalTechnicianPosition: '₹2,000 (total)', // stale!
        resolvedByTranscript: '₹1,800 total',
        customerConfirmed: true,
        technicianConfirmed: true,
      },
    };

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tTextUpdated,
      comparisons: comps,
      resolutions: staleRes,
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: computeSessionHash(cText, tTextUpdated, staleRes),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('BLOCKED');
  });

  // Independent Audit §D & §E attack cases
  it('blocks VERIFIED when exclusions are mutually omitted (omission != agreement)', () => {
    const cText = 'Replace the pipe. Total ₹1,500 including parts. Ask me before any extra work.';
    const tText = 'I will replace the pipe. Total ₹1,500 including parts. Ask me before any extra work.';
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const gate = evaluateReceiptGate({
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
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('INCOMPLETE');
  });

  it('rejects unknown comparison states and non-critical terms (default-deny gate)', () => {
    const cText = 'Replace the pipe. No granite cutting. Total ₹1,500 including parts. Prior approval required.';
    const tText = 'Replace the pipe. No granite cutting. Total ₹1,500 including parts. Will ask prior approval.';
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const tampered = comps.map((c, idx) =>
      idx === 0 ? { ...c, state: 'GARBAGE' as unknown as typeof c.state } : c
    );
    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: tampered,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, {}),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('NEEDS_CLARIFICATION');
  });

  it('handles no-comma revisions, standalone spoken numbers, and missed extra-work phrases', () => {
    const rev1 = extractCommitments('technician', '₹1,500 actually ₹1,800.');
    const rev2 = extractCommitments('technician', '₹1,800 no ₹1,500.');
    const spoken = extractCommitments('customer', 'Fifteen hundred.');
    const noAsk = extractCommitments('customer', "Don't do extra work without asking.");
    const goAhead = extractCommitments('technician', 'Go ahead with whatever you think is needed.');
    const condScope = extractCommitments('technician', 'Repair the pipe if possible; replace it only if necessary.');

    expect(rev1.price.amount.value).toBe(1800);
    expect(rev2.price.amount.value).toBe(1500);
    expect(spoken.price.amount.value).toBe(1500);
    expect(noAsk.extraWork.priorApprovalRequired.value).toBe(true);
    expect(goAhead.extraWork.unilateralExtraWork.value).toBe(true);
    expect(condScope.work.repairItems.confidence).toBe('conditional');
  });

  it('blocks VERIFIED when price resolution contradicts parts_coverage resolution ("₹9,999 total, no parts at all")', () => {
    const cText = 'Replace the pipe. No granite cutting. Total ₹1,500 including parts. Prior approval required.';
    const tText = 'Replace the pipe. No granite cutting. ₹2,000 labour only, parts extra. Will ask prior approval.';
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const priceComp = comps.find((c) => c.termId === 'price_boundary')!;
    const partsComp = comps.find((c) => c.termId === 'parts_coverage')!;

    const res: Record<string, ResolutionRecord> = {
      parts_coverage: {
        termId: 'parts_coverage',
        resolvedSummary: 'Parts included in total',
        originalCustomerPosition: partsComp.customerPosition,
        originalTechnicianPosition: partsComp.technicianPosition,
        resolvedByTranscript: 'Parts included in total',
        customerConfirmed: true,
        technicianConfirmed: true,
        summaryHash: computeResolutionHash({
          termId: 'parts_coverage',
          resolvedSummary: 'Parts included in total',
          originalCustomerPosition: partsComp.customerPosition,
          originalTechnicianPosition: partsComp.technicianPosition,
        }),
      },
      price_boundary: {
        termId: 'price_boundary',
        resolvedSummary: '₹9,999 total, no parts at all',
        originalCustomerPosition: priceComp.customerPosition,
        originalTechnicianPosition: priceComp.technicianPosition,
        resolvedByTranscript: '₹9,999 total, no parts at all',
        customerConfirmed: true,
        technicianConfirmed: true,
        summaryHash: computeResolutionHash({
          termId: 'price_boundary',
          resolvedSummary: '₹9,999 total, no parts at all',
          originalCustomerPosition: priceComp.customerPosition,
          originalTechnicianPosition: priceComp.technicianPosition,
        }),
      },
    };

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: res,
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-11-28T10:00:00.000Z',
        technicianConfirmedAt: '2026-11-28T10:00:05.000Z',
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, res),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('BLOCKED');
  });

  it('rejects ResolutionRecord missing summaryHash', () => {
    const cText = 'Replace the pipe. No granite cutting. Total ₹1,500 including parts. Prior approval required.';
    const tText = 'Replace the pipe. No granite cutting. Total ₹1,800 including parts. Will ask prior approval.';
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const priceComp = comps.find((c) => c.termId === 'price_boundary')!;
    const res: Record<string, ResolutionRecord> = {
      price_boundary: {
        termId: 'price_boundary',
        resolvedSummary: '₹1,650 total',
        originalCustomerPosition: priceComp.customerPosition,
        originalTechnicianPosition: priceComp.technicianPosition,
        resolvedByTranscript: '₹1,650 total',
        customerConfirmed: true,
        technicianConfirmed: true,
      },
    };
    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: res,
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-11-28T10:00:00.000Z',
        technicianConfirmedAt: '2026-11-28T10:00:05.000Z',
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, res),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('BLOCKED');
  });

  it('rejects VERIFIED when confirmation timestamps are missing or identical', () => {
    const cText = 'Replace the leaking pipe. No granite cutting. Total ₹1,800 including parts. Prior approval required.';
    const tText = 'Replace the leaking pipe. No granite cutting. Total ₹1,800 including parts. Will ask prior approval.';
    const comps = compareCommitments(
      extractCommitments('customer', cText),
      extractCommitments('technician', tText)
    );
    const hash = computeSessionHash(cText, tText, {});

    const missingTs = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        transcriptHashAtConfirmation: hash,
      },
    });
    const identicalTs = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-11-28T10:00:00.000Z',
        technicianConfirmedAt: '2026-11-28T10:00:00.000Z',
        transcriptHashAtConfirmation: hash,
      },
    });
    expect(missingTs.canIssueVerifiedCard).toBe(false);
    expect(missingTs.status).toBe('INCOMPLETE');
    expect(identicalTs.canIssueVerifiedCard).toBe(false);
    expect(identicalTs.status).toBe('INCOMPLETE');
  });
});
