import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import { createConsentPrompt, submitConsentResponse } from '../src/engine/consentBinder';
import { FROZEN_KITCHEN_PIPE_DEMO } from '../src/engine/demoScenarios';
import { extractCommitments } from '../src/engine/extractor';
import { compareNormalizedLabourClaims } from '../src/engine/claimNormalizer';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
  isResolutionValidForComparison,
  sha256Hex,
} from '../src/engine/receiptGate';
import { previewResolutionValidity } from '../src/engine/resolutionBuilder';
import { ResolutionRecord, TermComparison, TermId } from '../src/engine/schema';

function compsFor(cText: string, tText: string) {
  return compareCommitments(
    extractCommitments('customer', cText),
    extractCommitments('technician', tText)
  );
}

function makeResolution(comp: TermComparison, summary: string): ResolutionRecord {
  return {
    termId: comp.termId,
    resolvedSummary: summary,
    originalCustomerPosition: comp.customerPosition,
    originalTechnicianPosition: comp.technicianPosition,
    resolvedByTranscript: summary,
    customerConfirmed: true,
    technicianConfirmed: true,
    summaryHash: computeResolutionHash({
      termId: comp.termId,
      resolvedSummary: summary,
      originalCustomerPosition: comp.customerPosition,
      originalTechnicianPosition: comp.technicianPosition,
    }),
  };
}

function gateFor(
  cText: string,
  tText: string,
  resolutions: Partial<Record<TermId, ResolutionRecord>> = {}
) {
  const hash = computeSessionHash(cText, tText, resolutions as Record<string, ResolutionRecord>);
  return evaluateReceiptGate({
    customerTranscript: cText,
    technicianTranscript: tText,
    comparisons: compsFor(cText, tText),
    resolutions,
    confirmation: {
      customerConfirmed: true,
      technicianConfirmed: true,
      customerConfirmedAt: '2026-12-10T10:00:00.000Z',
      technicianConfirmedAt: '2026-12-10T10:00:05.000Z',
      transcriptHashAtConfirmation: hash,
    },
  });
}

const FROZEN_RESOLUTIONS: Partial<Record<TermId, string>> = {
  price_boundary: '₹1,800 maximum total',
  parts_coverage: 'Parts included within ₹1,800 maximum',
  exclusions: 'No granite cutting without separate customer approval',
  extra_work_auth: 'Prior customer approval required for any extra work',
};

function frozenResolutions(overrides: Partial<Record<TermId, string>> = {}) {
  const comps = compsFor(
    FROZEN_KITCHEN_PIPE_DEMO.customerTranscript,
    FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript
  );
  const sentences = { ...FROZEN_RESOLUTIONS, ...overrides };
  const out: Partial<Record<TermId, ResolutionRecord>> = {};
  for (const [termId, sentence] of Object.entries(sentences)) {
    const comp = comps.find((c) => c.termId === termId)!;
    out[termId as TermId] = makeResolution(comp, sentence);
  }
  return { comps, resolutions: out };
}

describe('Audit blocker 1: cap vs fixed price with unknown basis must CONFLICT', () => {
  it('maximum-cap customer vs fixed labour technician is not equivalent-agreed', () => {
    const cText =
      'Replace the leaking pipe. Maximum ₹1,500 including labour. Parts are extra. No granite cutting. Ask me before any extra work.';
    const tText =
      'I will replace the leaking pipe. ₹1,500 including labour. Parts are extra. No granite cutting. I will ask before any extra work.';
    const c = extractCommitments('customer', cText);
    const t = extractCommitments('technician', tText);
    expect(c.price.basis.value).toBe('unknown');
    expect(t.price.basis.value).toBe('unknown');
    expect(c.price.isCap.value).toBe(true);
    expect(t.price.isCap.value).toBe(false);
    // Precondition documenting the old shortcut:
    expect(compareNormalizedLabourClaims(c, t)).toBe('equivalent');
    const price = compsFor(cText, tText).find((x) => x.termId === 'price_boundary');
    expect(price?.state).toBe('CONFLICT');
    expect(gateFor(cText, tText).canIssueVerifiedCard).toBe(false);
  });
});

describe('Audit blocker 2: one-sided vague parts addon on a total price must not VERIFY', () => {
  it('tech total + gas extra about ₹1,500 is ambiguous/conflict, never agreed', () => {
    const cText =
      'Replace the leaking pipe. Total ₹2,000 including parts. No granite cutting. Ask me before any extra work.';
    const tText =
      'I will replace the leaking pipe. ₹2,000 total including parts. Gas extra, about ₹1,500. No granite cutting. I will ask before any extra work.';
    const comps = compsFor(cText, tText);
    expect(comps.find((x) => x.termId === 'price_boundary')?.state).not.toBe('AGREED');
    expect(comps.find((x) => x.termId === 'parts_coverage')?.state).not.toBe('AGREED');
    expect(gateFor(cText, tText).canIssueVerifiedCard).toBe(false);
  });
});

describe('Audit blocker 3: Hindi "पुर्जे शामिल नहीं" must mean parts NOT included', () => {
  it('extracts partsIncluded=false despite कुल मिलाकर total wording', () => {
    const cust = extractCommitments(
      'customer',
      'पाइप बदलना है। कुल मिलाकर ₹1500, पुर्जे शामिल नहीं। ग्रेनाइट मत काटना। पहले पूछकर करना।'
    );
    expect(cust.price.partsIncluded.value).toBe(false);
    const comps = compsFor(
      'पाइप बदलना है। कुल मिलाकर ₹1500, पुर्जे शामिल नहीं। ग्रेनाइट मत काटना। पहले पूछकर करना।',
      'मैं पाइप बदलूँगा। कुल मिलाकर पंद्रह सौ, पुर्जे शामिल। ग्रेनाइट नहीं काटूँगा। पहले अनुमति लूँगा।'
    );
    expect(comps.find((x) => x.termId === 'parts_coverage')?.state).toBe('CONFLICT');
  });
});

describe('Audit blocker 4: conditional repair item must not become explicit agreement', () => {
  it('both sides "may replace the tap if needed" stays UNCONFIRMED scope', () => {
    const cText =
      'Replace the pipe. May replace the tap if needed. Total ₹1,500 including parts. No granite cutting. Ask me before any extra work.';
    const tText =
      'I will replace the pipe. I may replace the tap if needed. Total ₹1,500 including parts. No granite cutting. I will ask before any extra work.';
    const cust = extractCommitments('customer', cText);
    expect(cust.work.repairItems.confidence).toBe('conditional');
    expect(compsFor(cText, tText).find((x) => x.termId === 'repair_scope')?.state).toBe(
      'UNCONFIRMED'
    );
    expect(gateFor(cText, tText).canIssueVerifiedCard).toBe(false);
  });
});

describe('Audit blocker 5: conditional exclusions resolution cannot override a prohibition', () => {
  it('"Granite cutting may be needed" is not a valid exclusions resolution', () => {
    const { comps, resolutions } = frozenResolutions({
      exclusions: 'Granite cutting may be needed',
    });
    const excl = comps.find((c) => c.termId === 'exclusions')!;
    expect(
      isResolutionValidForComparison(excl, resolutions.exclusions, resolutions)
    ).toBe(false);
    const gate = gateFor(
      FROZEN_KITCHEN_PIPE_DEMO.customerTranscript,
      FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript,
      resolutions
    );
    expect(gate.canIssueVerifiedCard).toBe(false);
  });
});

describe('Audit blocker 6: price and parts resolutions must agree on the amount', () => {
  it('₹1,800 price vs ₹9,999 parts resolution is rejected', () => {
    const { comps, resolutions } = frozenResolutions({
      parts_coverage: 'Parts included within ₹9,999 maximum total',
    });
    const parts = comps.find((c) => c.termId === 'parts_coverage')!;
    expect(isResolutionValidForComparison(parts, resolutions.parts_coverage, resolutions)).toBe(
      false
    );
    const gate = gateFor(
      FROZEN_KITCHEN_PIPE_DEMO.customerTranscript,
      FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript,
      resolutions
    );
    expect(gate.canIssueVerifiedCard).toBe(false);
    // Builder preview must agree (same validity path):
    expect(
      previewResolutionValidity(
        parts,
        'Parts included within ₹9,999 maximum total',
        resolutions
      )
    ).toBe(false);
  });
});

describe('Audit blocker 7: deferred/uncertain spoken consent must be rejected as unclear', () => {
  function prompt() {
    return createConsentPrompt({
      promptId: 'p1',
      party: 'customer',
      summaryHash: 'hash1',
      displayedBoundary: 'boundary',
      questionText: 'Confirm?',
    });
  }

  it('rejects "yes, not now" / "yes maybe" / "haan, ruko" / "yes later"', () => {
    for (const spoken of ['yes, not now', 'yes maybe', 'haan, ruko', 'yes later', 'not now']) {
      const res = submitConsentResponse({
        activePrompt: prompt(),
        responsePromptId: 'p1',
        currentSummaryHash: 'hash1',
        rawResponse: spoken,
      });
      expect(res.accepted, spoken).toBe(false);
      expect(res.reason, spoken).toBe('AMBIGUOUS_RESPONSE');
    }
  });

  it('still accepts plain affirmative and amount-restating consent', () => {
    for (const spoken of ['Yes', 'Yes, ₹2,300 total', 'हाँ', 'okay']) {
      const res = submitConsentResponse({
        activePrompt: prompt(),
        responsePromptId: 'p1',
        currentSummaryHash: 'hash1',
        rawResponse: spoken,
      });
      expect(res.accepted, spoken).toBe(true);
    }
  });
});

describe('Audit hardening: SHA-256 session hash + gate recomputes comparisons', () => {
  it('sha256Hex matches node crypto vectors', () => {
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    const sample = 'पाइप ₹1,500 कुल मिलाकर';
    expect(sha256Hex(sample)).toBe(createHash('sha256').update(sample, 'utf8').digest('hex'));
    expect(computeSessionHash('a', 'b', {})).toHaveLength(64);
  });

  it('tampered all-AGREED comparisons cannot force VERIFIED', () => {
    const cText = FROZEN_KITCHEN_PIPE_DEMO.customerTranscript;
    const tText = FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript;
    const tampered = compsFor(cText, tText).map((c) => ({ ...c, state: 'AGREED' as const }));
    const gate = evaluateReceiptGate({
      customerTranscript: cText,
      technicianTranscript: tText,
      comparisons: tampered,
      resolutions: {},
      confirmation: {
        customerConfirmed: true,
        technicianConfirmed: true,
        customerConfirmedAt: '2026-12-10T10:00:00.000Z',
        technicianConfirmedAt: '2026-12-10T10:00:05.000Z',
        transcriptHashAtConfirmation: computeSessionHash(cText, tText, {}),
      },
    });
    expect(gate.canIssueVerifiedCard).toBe(false);
    expect(gate.status).toBe('BLOCKED');
  });
});

describe('Final sweep: large Indian amounts and natural future-tense verbs', () => {
  it('parses tens-thousands, lakh composites, and Indian digit grouping', () => {
    const cases: Array<[string, number]> = [
      ['Total fifty thousand rupees including parts', 50000],
      ['Total twenty-five thousand rupees including parts', 25000],
      ['Total thirty-five hundred rupees including parts', 3500],
      ['Total one lakh rupees including parts', 100000],
      ['Total one lakh fifty thousand rupees including parts', 150000],
      ['Total two lakh rupees including parts', 200000],
      ['Total ₹1,00,000 including parts', 100000],
      ['कुल मिलाकर एक लाख रुपये, पुर्जे शामिल', 100000],
      ['कुल मिलाकर पचास हज़ार रुपये, पुर्जे शामिल', 50000],
      ['మొత్తం ఒక లక్ష, అన్ని కలిపి', 100000],
      ['ಒಟ್ಟು ಒಂದು ಲಕ್ಷ, ಎಲ್ಲ ಸೇರಿ', 100000],
    ];
    for (const [text, expected] of cases) {
      expect(extractCommitments('customer', text).price.amount.value, text).toBe(expected);
    }
  });

  it('extracts repair scope from natural future-tense verbs in TE/KN/HI', () => {
    expect(
      extractCommitments('technician', 'నేను పైపు మార్చేస్తాను').work.repairItems.value
    ).toContain('pipe_replacement');
    expect(
      extractCommitments('technician', 'ನಾನು ಪೈಪ್ ಮಾಡುತ್ತೇನೆ').work.repairItems.value
    ).toContain('pipe_replacement');
    expect(
      extractCommitments('technician', 'मैं पाइप बदल दूँगा').work.repairItems.value
    ).toContain('pipe_replacement');
  });
});

describe('Final sweep: natural bathroom-list scope, American labor charges, capped-total resolution', () => {
  const CUST =
    'I want to change the bathroom tiles, pipe, and basin. Under ₹1,500';
  const TECH =
    'I can change the bathroom tiles and basin, and I need 1,500 for labor charges only. Extra money for parts';

  it('captures every listed scope item, not just the first fragment', () => {
    const cust = extractCommitments('customer', CUST);
    expect(cust.work.repairItems.value).toContain('tile_replacement');
    expect(cust.work.repairItems.value).toContain('pipe_replacement');
    expect(cust.work.repairItems.value).toContain('sink_repair');
    const tech = extractCommitments('technician', TECH);
    expect(tech.work.repairItems.value).toContain('tile_replacement');
    expect(tech.work.repairItems.value).toContain('sink_repair');
    expect(tech.work.repairItems.value).not.toContain('pipe_replacement');
  });

  it('reads American "labor charges only" as a numeric labour-only price', () => {
    const tech = extractCommitments('technician', TECH);
    expect(tech.price.amount.value).toBe(1500);
    expect(tech.price.basis.value).toBe('labour_only');
    const comps = compsFor(CUST, TECH);
    expect(comps.find((c) => c.termId === 'repair_scope')?.state).toBe('CONFLICT');
    expect(comps.find((c) => c.termId === 'price_boundary')?.state).toBe('CONFLICT');
  });

  it('captures basin when it is fused with the price phrase ("and basin under ₹1,500")', () => {
    const cust = extractCommitments(
      'customer',
      'I need to replace bathroom tiles, tap, and basin under ₹1,500.'
    );
    expect(cust.work.repairItems.value).toContain('tile_replacement');
    expect(cust.work.repairItems.value).toContain('tap_replacement');
    expect(cust.work.repairItems.value).toContain('sink_repair');
    const tech = extractCommitments(
      'technician',
      'I can only change bathroom tiles and basin for ₹1,500, and parts cost extra.'
    );
    expect(tech.work.repairItems.value).toContain('tile_replacement');
    expect(tech.work.repairItems.value).toContain('sink_repair');
    expect(tech.price.amount.value).toBe(1500);
    const comps = compareCommitments(cust, tech);
    // Technician did not offer the tap -> scope must conflict, not silently agree.
    expect(comps.find((c) => c.termId === 'repair_scope')?.state).toBe('CONFLICT');
  });

  it('accepts the natural capped-total resolution sentence dictated by voice', () => {
    const comps = compsFor(CUST, TECH);
    const price = comps.find((c) => c.termId === 'price_boundary')!;
    expect(
      previewResolutionValidity(
        price,
        'Okay, I will give an extra 200 for extra parts, and the maximum total is ₹1,700, including parts.'
      )
    ).toBe(true);
  });
});

describe('Audit hygiene: Telugu customer line codepoints + dangling retractions', () => {
  it('TE_CUSTOMER_LINE in App.tsx is pure Telugu and extracts gas_refill', () => {
    const appSource = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    const match = appSource.match(/TE_CUSTOMER_LINE =\s*\n?\s*'([^']+)'/);
    expect(match).toBeTruthy();
    const line = match![1];
    const kannadaBlock = [...line].filter((ch) => {
      const cp = ch.codePointAt(0) ?? 0;
      return cp >= 0x0c80 && cp <= 0x0cff;
    });
    expect(kannadaBlock).toEqual([]);
    const ext = extractCommitments('customer', line);
    expect(ext.work.repairItems.value).toContain('gas_refill');
    expect(ext.price.amount.value).toBe(1500);
  });

  it('dangling retractions revoke the amount ("sorry about that much", "wait, never mind")', () => {
    const a = extractCommitments('customer', 'Total ₹1,500, sorry about that much');
    expect(a.price.amount.value).toBeNull();
    const b = extractCommitments('customer', '₹1,500 wait, never mind');
    expect(b.price.amount.value).toBeNull();
  });

  it('same-clause vague qualifier keeps an explicit amount from becoming AGREED', () => {
    const cText =
      'Replace the leaking pipe. ₹1,500 total including parts well see. No granite cutting. Ask me before any extra work.';
    const tText =
      'I will replace the leaking pipe. Total ₹1,500 including parts. No granite cutting. I will ask before any extra work.';
    const price = compsFor(cText, tText).find((x) => x.termId === 'price_boundary');
    expect(price?.state).not.toBe('AGREED');
  });
});
