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
      'Replace the leaking pipe. Total ₹1,800 including parts. Prior approval required for extra work.';
    const tText =
      'Replace the leaking pipe. Total ₹1,800 including parts. Will ask prior approval for extra work.';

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
});
