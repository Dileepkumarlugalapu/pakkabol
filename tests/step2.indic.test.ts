import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import { extractCommitments } from '../src/engine/extractor';
import { normalizeIndicNumbers, normalizeIndicUnicode } from '../src/engine/indicParser';

describe('Step 2 — Telugu & Kannada Multilingual Engine (50+ Phrases, 20+ Native Script)', () => {
  // 1-4: Unicode NFC & zero-width joiner normalization
  it('strips zero-width joiners and normalizes Unicode NFC', () => {
    const withZwj = 'వెయ్యి\u200D ఐదు\u200C వందలు\u200B';
    expect(normalizeIndicUnicode(withZwj)).toBe('వెయ్యి ఐదు వందలు');
    expect(normalizeIndicNumbers(withZwj)).toBe('₹1500');
  });

  // 5-28: 24 Native-script Telugu & Kannada phrases (numerals, scope, parts, exclusions, extra work, ambiguity)
  const nativeCases: Array<{
    name: string;
    text: string;
    expectedAmount?: number | null;
    expectedParts?: boolean | null;
    expectedLabour?: boolean;
    expectedPrior?: boolean | null;
    expectedExcl?: string;
    expectedRepair?: string;
  }> = [
    // Telugu native script (12 cases)
    { name: 'TE native 1500 veyyi aidu vandalu', text: 'గ్యాస్ రీఫిల్ కావాలి, వెయ్యి ఐదు వందలు మొత్తం.', expectedAmount: 1500, expectedParts: true, expectedRepair: 'gas_refill' },
    { name: 'TE native 1500 padihenu vandalu', text: 'పైపు మార్చాలి, పదిహేను వందలు అన్ని కలిపి.', expectedAmount: 1500, expectedParts: true, expectedRepair: 'pipe_replacement' },
    { name: 'TE native 1500 okatinnara velu', text: 'మోటార్ రిపేర్ కావాలి, ఒకటిన్నర వేలు పార్ట్స్ కలిపి.', expectedAmount: 1500, expectedParts: true, expectedRepair: 'motor_repair' },
    { name: 'TE native 1000 oka veyyi', text: 'ట్యాప్ మార్చాలి, ఒక వెయ్యి లేబర్ మాత్రమే.', expectedAmount: 1000, expectedLabour: true, expectedRepair: 'tap_replacement' },
    { name: 'TE native 2000 rendu velu', text: 'పైపు రిపేర్ కావాలి, రెండు వేలు మొత్తం.', expectedAmount: 2000, expectedParts: true },
    { name: 'TE native 2500 rendunnara velu', text: 'మోటార్ కావాలి, రెండున్నర వేలు అన్ని కలిపి.', expectedAmount: 2500, expectedParts: true },
    { name: 'TE native 800 enimidi vandalu', text: 'గ్యాస్ రీఫిల్ కావాలి, ఎనిమిది వందలు పార్ట్స్ వేరు.', expectedAmount: 800, expectedParts: false },
    { name: 'TE native 500 aidu vandalu', text: 'ట్యాప్ కావాలి, ఐదు వందలు కూలి మాత్రమే.', expectedAmount: 500, expectedLabour: true },
    { name: 'TE native 3000 moodu velu', text: 'మోటార్ మార్చాలి, మూడు వేలు మొత్తం.', expectedAmount: 3000, expectedParts: true },
    { name: 'TE native exclusion granite', text: 'పైపు మార్చాలి, గ్రానైట్ కట్ చేయవద్దు.', expectedExcl: 'granite_cutting' },
    { name: 'TE native exclusion tiles', text: 'పైపు మార్చాలి, టైల్స్ పగలగొట్టవద్దు.', expectedExcl: 'tile_damage' },
    { name: 'TE native prior approval', text: 'పైపు మార్చాలి, ముందుగా అడగండి.', expectedPrior: true },

    // Kannada native script (12 cases — PENDING_NATIVE_REVIEW)
    { name: 'KN native 1500 ondu saavirada ainooru', text: 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ, ಒಂದು ಸಾವಿರದ ಐನೂರು ಎಲ್ಲ ಸೇರಿ.', expectedAmount: 1500, expectedParts: true, expectedRepair: 'gas_refill' }, // PENDING_NATIVE_REVIEW
    { name: 'KN native 1500 ondoovare saavira', text: 'ಪೈಪ್ ಮಾಡ್ತೀನಿ, ಒಂದೂವರೆ ಸಾವಿರ ಪಾರ್ಟ್ಸ್ ಸೇರಿ.', expectedAmount: 1500, expectedParts: true, expectedRepair: 'pipe_replacement' }, // PENDING_NATIVE_REVIEW
    { name: 'KN native 1000 ondu saavira', text: 'ಮೋಟಾರ್ ಮಾಡ್ತೀನಿ, ಒಂದು ಸಾವಿರ ಲೇಬರ್ ಮಾತ್ರ.', expectedAmount: 1000, expectedLabour: true, expectedRepair: 'motor_repair' }, // PENDING_NATIVE_REVIEW
    { name: 'KN native 2000 eradu saavira', text: 'ಪೈಪ್ ಮಾಡ್ತೀನಿ, ಎರಡು ಸಾವಿರ ಎಲ್ಲ ಸೇರಿ.', expectedAmount: 2000, expectedParts: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN native 2500 eradoovare saavira', text: 'ಮೋಟಾರ್ ಮಾಡ್ತೀನಿ, ಎರಡೂವರೆ ಸಾವಿರ ಪಾರ್ಟ್ಸ್ ಸೇರಿ.', expectedAmount: 2500, expectedParts: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN native 800 entu nooru', text: 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ, ಎಂಟು ನೂರು ಪಾರ್ಟ್ಸ್ ಬೇರೆ.', expectedAmount: 800, expectedParts: false }, // PENDING_NATIVE_REVIEW
    { name: 'KN native 500 aidu nooru', text: 'ಟ್ಯಾಪ್ ಮಾಡ್ತೀನಿ, ಐದು ನೂರು ಕೂಲಿ ಮಾತ್ರ.', expectedAmount: 500, expectedLabour: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN native 3000 mooru saavira', text: 'ಮೋಟಾರ್ ಬದಲಾಯಿಸಿ, ಮೂರು ಸಾವಿರ ಎಲ್ಲ ಸೇರಿ.', expectedAmount: 3000, expectedParts: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN native exclusion granite', text: 'ಪೈಪ್ ಮಾಡ್ತೀನಿ, ಗ್ರಾನೈಟ್ ಕಟ್ ಬೇಡ.', expectedExcl: 'granite_cutting' }, // PENDING_NATIVE_REVIEW
    { name: 'KN native exclusion tiles', text: 'ಪೈಪ್ ಮಾಡ್ತೀನಿ, ಟೈಲ್ಸ್ ಒಡೆಯಬೇಡಿ.', expectedExcl: 'tile_damage' }, // PENDING_NATIVE_REVIEW
    { name: 'KN native prior approval', text: 'ಪೈಪ್ ಮಾಡ್ತೀನಿ, ಮೊದಲು ಕೇಳಿ.', expectedPrior: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN native parts illa', text: 'ಪೈಪ್ ಮಾಡ್ತೀನಿ, ಲೇಬರ್ ಮಾತ್ರ, ಪಾರ್ಟ್ಸ್ ಇಲ್ಲ.', expectedParts: false, expectedLabour: true }, // PENDING_NATIVE_REVIEW
  ];

  for (const tc of nativeCases) {
    it(`extracts native script: ${tc.name}`, () => {
      const res = extractCommitments('customer', tc.text);
      if (tc.expectedAmount !== undefined) {
        expect(res.price.amount.value).toBe(tc.expectedAmount);
      }
      if (tc.expectedParts !== undefined) {
        expect(res.price.partsIncluded.value).toBe(tc.expectedParts);
      }
      if (tc.expectedLabour) {
        expect(res.price.basis.value).toBe('labour_only');
      }
      if (tc.expectedPrior !== undefined) {
        expect(res.extraWork.priorApprovalRequired.value).toBe(tc.expectedPrior);
      }
      if (tc.expectedExcl) {
        expect(res.work.exclusions.value).toContain(tc.expectedExcl);
      }
      if (tc.expectedRepair) {
        expect(res.work.repairItems.value).toContain(tc.expectedRepair);
      }
    });
  }

  // 29-48: 20 Romanised variants & plain digits
  const romanAndDigitCases: Array<{
    name: string;
    text: string;
    expectedAmount?: number;
    expectedParts?: boolean;
    expectedLabour?: boolean;
    expectedExcl?: string;
    expectedPrior?: boolean;
  }> = [
    { name: 'TE roman veyyi', text: 'veyyi aidu vandalu motham', expectedAmount: 1500, expectedParts: true },
    { name: 'TE roman veyi variant', text: 'veyi aidu vandalu anni kalipi', expectedAmount: 1500, expectedParts: true },
    { name: 'TE roman veiyi variant', text: 'veiyi aidu vandalu parts kalipi', expectedAmount: 1500, expectedParts: true },
    { name: 'TE roman padihenu vandalu', text: 'padihenu vandalu motham', expectedAmount: 1500, expectedParts: true },
    { name: 'TE roman okatinnara velu', text: 'okatinnara velu parts kalipi', expectedAmount: 1500, expectedParts: true },
    { name: 'TE roman parts veru', text: '1500 labour matrame, parts veru', expectedAmount: 1500, expectedParts: false, expectedLabour: true },
    { name: 'TE roman parts ledu', text: '₹1500, parts ledu', expectedAmount: 1500, expectedParts: false },
    { name: 'TE roman granite cut vaddu', text: 'pipe replace, granite cut vaddu', expectedExcl: 'granite_cutting' },
    { name: 'TE roman munduga adagandi', text: 'extra work munduga adagandi', expectedPrior: true },
    { name: 'TE roman adagakunda cheyavaddu', text: 'adagakunda cheyavaddu', expectedPrior: true },
    { name: 'KN roman ondu saavirada ainooru', text: 'ondu saavirada ainooru ella seri', expectedAmount: 1500, expectedParts: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN roman ondoovare saavira', text: 'ondoovare saavira parts seri', expectedAmount: 1500, expectedParts: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN roman ondu savira aidu nooru', text: 'ondu savira aidu nooru ella seri', expectedAmount: 1500, expectedParts: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN roman parts bere', text: '1500 labour matra, parts bere', expectedAmount: 1500, expectedParts: false, expectedLabour: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN roman parts illa', text: '1,500 kooli matra, parts illa', expectedAmount: 1500, expectedParts: false, expectedLabour: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN roman granite cut beda', text: 'pipe repair, granite cut beda', expectedExcl: 'granite_cutting' }, // PENDING_NATIVE_REVIEW
    { name: 'KN roman modalu keli', text: 'extra work modalu keli', expectedPrior: true }, // PENDING_NATIVE_REVIEW
    { name: 'KN roman kelade madabedi', text: 'kelade madabedi', expectedPrior: true }, // PENDING_NATIVE_REVIEW
    { name: 'Plain digits 1500 with kalipi', text: '1500 anni kalipi', expectedAmount: 1500, expectedParts: true },
    { name: 'Plain digits 1,500 with bere', text: '1,500 parts bere', expectedAmount: 1500, expectedParts: false }, // PENDING_NATIVE_REVIEW
  ];

  for (const tc of romanAndDigitCases) {
    it(`extracts roman/digit variant: ${tc.name}`, () => {
      const res = extractCommitments('customer', tc.text);
      if (tc.expectedAmount !== undefined) expect(res.price.amount.value).toBe(tc.expectedAmount);
      if (tc.expectedParts !== undefined) expect(res.price.partsIncluded.value).toBe(tc.expectedParts);
      if (tc.expectedLabour) expect(res.price.basis.value).toBe('labour_only');
      if (tc.expectedExcl) expect(res.work.exclusions.value).toContain(tc.expectedExcl);
      if (tc.expectedPrior !== undefined) expect(res.extraWork.priorApprovalRequired.value).toBe(tc.expectedPrior);
    });
  }

  // 49-52: Cross-language Telugu Customer vs Kannada Technician comparisons & ambiguity
  it('catches Bengaluru AC Gas Refill mismatch: Telugu customer (1500 kalipi) vs Kannada technician (1500 bere)', () => {
    const c = extractCommitments(
      'customer',
      'గ్యాస్ రీఫిల్ కావాలి. పదిహేను వందలు అన్ని కలిపి. ముందుగా అడగండి.'
    );
    const t = extractCommitments(
      'technician',
      'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಮಾತ್ರ, ಪಾರ್ಟ್ಸ್ ಬೇರೆ.' // PENDING_NATIVE_REVIEW
    );
    const comps = compareCommitments(c, t);
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));
    expect(byId.repair_scope.state).toBe('AGREED');
    expect(byId.price_boundary.state).toBe('CONFLICT');
    expect(byId.parts_coverage.state).toBe('CONFLICT');
  });

  it('aligns when both Telugu and Kannada parties agree on 1500 inclusive + no granite cutting + prior approval', () => {
    const c = extractCommitments(
      'customer',
      'పైపు మార్చాలి. గ్రానైట్ కట్ చేయవద్దు. వెయ్యి ఐదు వందలు అన్ని కలిపి. ముందుగా అడగండి.'
    );
    const t = extractCommitments(
      'technician',
      'ಪೈಪ್ ಮಾಡ್ತೀನಿ. ಗ್ರಾನೈಟ್ ಕಟ್ ಬೇಡ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಎಲ್ಲ ಸೇರಿ. ಮೊದಲು ಕೇಳಿ.' // PENDING_NATIVE_REVIEW
    );
    const comps = compareCommitments(c, t);
    expect(comps.every((x) => x.state === 'AGREED')).toBe(true);
  });

  it('marks Telugu "చూసి చెప్తాను" and Kannada "ನೋಡಿ ಹೇಳ್ತೀನಿ" as AMBIGUOUS', () => {
    const c = extractCommitments('customer', 'పైపు మార్చాలి.');
    const t1 = extractCommitments('technician', 'చూసి చెప్తాను.');
    const t2 = extractCommitments('technician', 'ನೋಡಿ ಹೇಳ್ತೀನಿ.'); // PENDING_NATIVE_REVIEW
    expect(compareCommitments(c, t1).find((x) => x.termId === 'price_boundary')?.state).toBe('AMBIGUOUS');
    expect(compareCommitments(c, t2).find((x) => x.termId === 'price_boundary')?.state).toBe('AMBIGUOUS');
  });

  it('detects Kannada unilateral extra work vs Telugu prior approval as CONFLICT', () => {
    const c = extractCommitments('customer', 'పైపు మార్చాలి. ముందుగా అడగండి.');
    const t = extractCommitments('technician', 'ಪೈಪ್ ಮಾಡ್ತೀನಿ. ಅಗತ್ಯವಿದ್ದರೆ ಬದಲಾಯಿಸುತ್ತೇನೆ.'); // PENDING_NATIVE_REVIEW
    const extra = compareCommitments(c, t).find((x) => x.termId === 'extra_work_auth');
    expect(extra?.state).toBe('CONFLICT');
  });

  it('handles plain digits ₹1500 with Telugu "పార్ట్స్ వేరు" as partsIncluded=false', () => {
    const t = extractCommitments('technician', '₹1500 లేబర్ మాత్రమే, పార్ట్స్ వేరు.');
    expect(t.price.amount.value).toBe(1500);
    expect(t.price.basis.value).toBe('labour_only');
    expect(t.price.partsIncluded.value).toBe(false);
  });

  it('handles plain digits 1500 with Kannada "ಎಲ್ಲ ಸೇರಿ" as partsIncluded=true', () => {
    const c = extractCommitments('customer', '1500 ಎಲ್ಲ ಸೇರಿ.'); // PENDING_NATIVE_REVIEW
    expect(c.price.amount.value).toBe(1500);
    expect(c.price.partsIncluded.value).toBe(true);
  });
});
