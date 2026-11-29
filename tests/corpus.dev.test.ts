import { describe, expect, it } from 'vitest';
import { extractCommitments } from '../src/engine/extractor';
import { compareCommitments } from '../src/engine/comparator';
import { computeSessionHash, evaluateReceiptGate } from '../src/engine/receiptGate';
import { selectNextIntervention } from '../src/engine/intervention';

describe('Development Corpus (CP1)', () => {
  it('detects all expected mismatches in the frozen kitchen pipe demo scenario', () => {
    const cText =
      "Replace the leaking pipe. Don't cut the granite. I want the total including parts under ₹1,500. Any extra work, ask me first.";
    const tText =
      "I can replace the pipe. Granite may need cutting. ₹1,500 is labour only, parts extra. If needed, I'll replace other fittings too.";

    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);

    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));
    expect(byId.repair_scope.state).toBe('AGREED');
    expect(byId.exclusions.state).toBe('CONFLICT');
    expect(byId.price_boundary.state).toBe('CONFLICT');
    expect(byId.parts_coverage.state).toBe('CONFLICT');
    expect(byId.extra_work_auth.state).toBe('CONFLICT');

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-11-28T10:00:00.000Z',
        technicianConfirmedAt: '2026-11-28T10:00:05.000Z',
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, {}),
      },
    });
    expect(gate.status).toBe('BLOCKED');
    expect(gate.canIssueVerifiedCard).toBe(false);

    const next = selectNextIntervention(comps, {});
    expect(next).not.toBeNull();
    expect(next?.termId).toBe('price_boundary');
  });

  it('allows VERIFIED only when all critical terms agree and both parties confirm', () => {
    const cText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,800 including parts. Prior approval required for extra work.';
    const tText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,800 including parts. Will ask prior approval for extra work.';

    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);

    expect(comps.every((x) => x.state === 'AGREED')).toBe(true);

    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-11-28T10:00:00.000Z',
        technicianConfirmedAt: '2026-11-28T10:00:05.000Z',
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, {}),
      },
    });
    expect(gate.status).toBe('VERIFIED');
    expect(gate.canIssueVerifiedCard).toBe(true);
  });

  it('treats missing price or missing parts confirmation as UNCONFIRMED, never AGREED', () => {
    const cText = 'Replace the leaking pipe. Maximum ₹1,500 including parts.';
    const tText = 'I will replace the leaking pipe.';

    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));

    expect(byId.repair_scope.state).toBe('AGREED');
    expect(byId.price_boundary.state).toBe('UNCONFIRMED');
    expect(byId.parts_coverage.state).toBe('UNCONFIRMED');
  });

  it('handles natural spoken-English phrasing from live mic validation script', () => {
    const cText =
      "Replace the leaking pipe. Don't cut the granite. Total cost should not exceed fifteen hundred rupees including parts. Ask me before doing any extra work.";
    const tText =
      "I'll replace the pipe. I might need to cut the granite. Fifteen hundred is for labour only, parts are extra. I'll replace other fittings if necessary.";

    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));

    expect(c.price.amount.value).toBe(1500);
    expect(t.price.amount.value).toBe(1500);
    expect(byId.repair_scope.state).toBe('AGREED');
    expect(byId.exclusions.state).toBe('CONFLICT');
    expect(byId.price_boundary.state).toBe('CONFLICT');
    expect(byId.parts_coverage.state).toBe('CONFLICT');
    expect(byId.extra_work_auth.state).toBe('CONFLICT');
  });

  it('handles unpunctuated real Safari Web Speech transcripts with ASR "lab only"', () => {
    const cText =
      "Replace the leaking pipe don't cut the granite total cost should not exceed ₹1500 including parts ask me before doing any extra work";
    const tText =
      'I will replace the pipe I might need to cut the granite 1500 rupees for lab only parts are extra I will replace other fittings if necessary';

    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    const comps = compareCommitments(c, t);
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));

    expect(byId.repair_scope.state).toBe('AGREED');
    expect(byId.exclusions.state).toBe('CONFLICT');
    expect(byId.price_boundary.state).toBe('CONFLICT');
    expect(byId.parts_coverage.state).toBe('CONFLICT');
    expect(byId.extra_work_auth.state).toBe('CONFLICT');
  });
});
