export function normalizeIndicUnicode(text: string): string {
  return text.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '');
}

// Note: Every Kannada entry below is PENDING_NATIVE_REVIEW until confirmed by a native speaker.
const TE_HUNDREDS_MAP: Array<[RegExp, number]> = [
  [/(?:తొమ్మిది\s+వందలు|\btommidi\s+vandalu\b)/i, 900],
  [/(?:ఎనిమిది\s+వందలు|\benimidi\s+vandalu\b)/i, 800],
  [/(?:ఏడు\s+వందలు|\bedu\s+vandalu\b)/i, 700],
  [/(?:ఆరు\s+వందలు|\baaru\s+vandalu\b)/i, 600],
  [/(?:ఐదు\s+వందలు|\b(?:aidu|ayidu)\s+vandalu\b)/i, 500],
  [/(?:నాలుగు\s+వందలు|\bnaalugu\s+vandalu\b)/i, 400],
  [/(?:మూడు\s+వందలు|\bmoodu\s+vandalu\b)/i, 300],
  [/(?:రెండు\s+వందలు|\brendu\s+vandalu\b)/i, 200],
  [/(?:ఒక\s+వంద|వంద|\b(?:oka\s+)?vanda\b)/i, 100],
];

const KN_HUNDREDS_MAP: Array<[RegExp, number]> = [
  [/(?:ಒಂಬೈನೂರು|ಒಂಬತ್ತು\s+ನೂರು|\b(?:ombainooru|ombattu\s+nooru)\b)/i, 900], // PENDING_NATIVE_REVIEW
  [/(?:ಎಂಟು\s+ನೂರು|\bentu\s+(?:nooru|noor)\b)/i, 800], // PENDING_NATIVE_REVIEW
  [/(?:ಏಳು\s+ನೂರು|\belu\s+nooru\b)/i, 700], // PENDING_NATIVE_REVIEW
  [/(?:ಆರ್ನೂರು|ಆರು\s+ನೂರು|\b(?:aarnooru|aaru\s+nooru)\b)/i, 600], // PENDING_NATIVE_REVIEW
  [/(?:ಐನೂರು|ಐದು\s+ನೂರು|\b(?:ainooru|aidu\s+nooru)\b)/i, 500], // PENDING_NATIVE_REVIEW
  [/(?:ನಾನೂರು|ನಾಲ್ಕು\s+ನೂರು|\b(?:naanooru|naalku\s+nooru)\b)/i, 400], // PENDING_NATIVE_REVIEW
  [/(?:ಮುನ್ನೂರು|ಮೂರು\s+ನೂರು|\b(?:munnooru|mooru\s+nooru)\b)/i, 300], // PENDING_NATIVE_REVIEW
  [/(?:ಇನ್ನೂರು|ಎರಡು\s+ನೂರು|\b(?:innooru|eradu\s+nooru)\b)/i, 200], // PENDING_NATIVE_REVIEW
  [/(?:ಒಂದು\s+ನೂರು|ನೂರು|\b(?:ondu\s+)?nooru\b)/i, 100], // PENDING_NATIVE_REVIEW
];

const TE_THOUSANDS_PREFIXES: Array<[RegExp, number]> = [
  [/(?:తొమ్మిది\s+వేల|\btommidi\s+vela\b)/i, 9000],
  [/(?:ఎనిమిది\s+వేల|\benimidi\s+vela\b)/i, 8000],
  [/(?:ఏడు\s+వేల|\bedu\s+vela\b)/i, 7000],
  [/(?:ఆరు\s+వేల|\baaru\s+vela\b)/i, 6000],
  [/(?:ఐదు\s+వేల|\b(?:aidu|ayidu)\s+vela\b)/i, 5000],
  [/(?:నాలుగు\s+వేల|\bnaalugu\s+vela\b)/i, 4000],
  [/(?:మూడు\s+వేల|\bmoodu\s+vela\b)/i, 3000],
  [/(?:రెండు\s+వేల|\brendu\s+vela\b)/i, 2000],
  [/(?:ఒక\s+వెయ్యి|వెయ్యి|\b(?:oka\s+)?(?:veyyi|veyi|veiyi)\b)/i, 1000],
];

const TE_STANDALONE_THOUSANDS: Array<[RegExp, number]> = [
  [/(?:రెండున్నర\s+వేలు|\brendunnara\s+velu\b)/gi, 2500],
  [/(?:ఒకటిన్నర\s+వేలు|\bokatinnara\s+velu\b)/gi, 1500],
  [/(?:పందొమ్మిది\s+వందలు|\bpandommidi\s+vandalu\b)/gi, 1900],
  [/(?:పద్దెనిమిది\s+వందలు|\bpaddenimidi\s+vandalu\b)/gi, 1800],
  [/(?:పదిహేడు\s+వందలు|\bpadihedu\s+vandalu\b)/gi, 1700],
  [/(?:పదహారు\s+వందలు|\bpadihaaru\s+vandalu\b)/gi, 1600],
  [/(?:పదిహేను\s+వందలు|\bpadihenu\s+vandalu\b)/gi, 1500],
  [/(?:పద్నాలుగు\s+వందలు|\bpadnaalugu\s+vandalu\b)/gi, 1400],
  [/(?:పదమూడు\s+వందలు|\bpadamoodu\s+vandalu\b)/gi, 1300],
  [/(?:పన్నెండు\s+వందలు|\bpannendu\s+vandalu\b)/gi, 1200],
  [/(?:పదకొండు\s+వందలు|\bpadakondu\s+vandalu\b)/gi, 1100],
  [/(?:తొమ్మిది\s+వేలు|\btommidi\s+velu\b)/gi, 9000],
  [/(?:ఎనిమిది\s+వేలు|\benimidi\s+velu\b)/gi, 8000],
  [/(?:ఏడు\s+వేలు|\bedu\s+velu\b)/gi, 7000],
  [/(?:ఆరు\s+వేలు|\baaru\s+velu\b)/gi, 6000],
  [/(?:ఐదు\s+వేలు|\b(?:aidu|ayidu)\s+velu\b)/gi, 5000],
  [/(?:నాలుగు\s+వేలు|\bnaalugu\s+velu\b)/gi, 4000],
  [/(?:మూడు\s+వేలు|\bmoodu\s+velu\b)/gi, 3000],
  [/(?:రెండు\s+వేలు|\brendu\s+velu\b)/gi, 2000],
  [/(?:ఒక\s+వెయ్యి|వెయ్యి|\b(?:oka\s+)?(?:veyyi|veyi|veiyi)\b)/gi, 1000],
];

const KN_THOUSANDS_PREFIXES: Array<[RegExp, number]> = [
  [/(?:ಒಂಬತ್ತು\s+ಸಾವಿರದ?|\bombattu\s+saavira(?:da)?\b)/i, 9000], // PENDING_NATIVE_REVIEW
  [/(?:ಎಂಟು\s+ಸಾವಿರದ?|\bentu\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 8000], // PENDING_NATIVE_REVIEW
  [/(?:ಏಳು\s+ಸಾವಿರದ?|\belu\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 7000], // PENDING_NATIVE_REVIEW
  [/(?:ಆರು\s+ಸಾವಿರದ?|\baaru\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 6000], // PENDING_NATIVE_REVIEW
  [/(?:ಐದು\s+ಸಾವಿರದ?|\baidu\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 5000], // PENDING_NATIVE_REVIEW
  [/(?:ನಾಲ್ಕು\s+ಸಾವಿರದ?|\bnaalku\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 4000], // PENDING_NATIVE_REVIEW
  [/(?:ಮೂರು\s+ಸಾವಿರದ?|\bmooru\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 3000], // PENDING_NATIVE_REVIEW
  [/(?:ಎರಡು\s+ಸಾವಿರದ?|\beradu\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 2000], // PENDING_NATIVE_REVIEW
  [/(?:ಒಂದು\s+ಸಾವಿರದ?|\bondu\s+(?:saavira(?:da)?|savira(?:da)?)\b)/i, 1000], // PENDING_NATIVE_REVIEW
];

const KN_STANDALONE_THOUSANDS: Array<[RegExp, number]> = [
  [/(?:ಎರಡೂವರೆ\s+ಸಾವಿರ|\beradoovare\s+saavira\b)/gi, 2500], // PENDING_NATIVE_REVIEW
  [/(?:ಒಂದೂವರೆ\s+ಸಾವಿರ|\bondoovare\s+saavira\b)/gi, 1500], // PENDING_NATIVE_REVIEW
  [/\bondu\s+vare\s+savira\b/gi, 1500], // PENDING_NATIVE_REVIEW
  [/(?:ಒಂಬತ್ತು\s+ಸಾವಿರ|\bombattu\s+(?:saavira|savira)\b)/gi, 9000], // PENDING_NATIVE_REVIEW
  [/(?:ಎಂಟು\s+ಸಾವಿರ|\bentu\s+(?:saavira|savira)\b)/gi, 8000], // PENDING_NATIVE_REVIEW
  [/(?:ಏಳು\s+ಸಾವಿರ|\belu\s+(?:saavira|savira)\b)/gi, 7000], // PENDING_NATIVE_REVIEW
  [/(?:ಆರು\s+ಸಾವಿರ|\baaru\s+(?:saavira|savira)\b)/gi, 6000], // PENDING_NATIVE_REVIEW
  [/(?:ಐದು\s+ಸಾವಿರ|\baidu\s+(?:saavira|savira)\b)/gi, 5000], // PENDING_NATIVE_REVIEW
  [/(?:ನಾಲ್ಕು\s+ಸಾವಿರ|\bnaalku\s+(?:saavira|savira)\b)/gi, 4000], // PENDING_NATIVE_REVIEW
  [/(?:ಮೂರು\s+ಸಾವಿರ|\bmooru\s+(?:saavira|savira)\b)/gi, 3000], // PENDING_NATIVE_REVIEW
  [/(?:ಎರಡು\s+ಸಾವಿರ|\beradu\s+(?:saavira|savira)\b)/gi, 2000], // PENDING_NATIVE_REVIEW
  [/(?:ಒಂದು\s+ಸಾವಿರ|\bondu\s+(?:saavira|savira)\b)/gi, 1000], // PENDING_NATIVE_REVIEW
];

function applyCompositionalPairs(
  text: string,
  thousands: Array<[RegExp, number]>,
  hundreds: Array<[RegExp, number]>
): string {
  let out = text;
  for (const [tRe, tVal] of thousands) {
    for (const [hRe, hVal] of hundreds) {
      const combined = new RegExp(`${tRe.source}\\s+${hRe.source}`, 'gi');
      out = out.replace(combined, `₹${tVal + hVal}`);
    }
  }
  return out;
}

export function normalizeIndicNumbers(text: string): string {
  let out = normalizeIndicUnicode(text);
  // 1. Compositional thousands + hundreds (1,100 - 9,900)
  out = applyCompositionalPairs(out, TE_THOUSANDS_PREFIXES, TE_HUNDREDS_MAP);
  out = applyCompositionalPairs(out, KN_THOUSANDS_PREFIXES, KN_HUNDREDS_MAP);

  // 2. Standalone thousands / half-thousands / 11-19 hundreds
  for (const [pat, val] of [...TE_STANDALONE_THOUSANDS, ...KN_STANDALONE_THOUSANDS]) {
    out = out.replace(pat, `₹${val}`);
  }

  // 3. Standalone hundreds (100 - 900)
  for (const [pat, val] of [...TE_HUNDREDS_MAP, ...KN_HUNDREDS_MAP]) {
    const globalPat = new RegExp(pat.source, 'gi');
    out = out.replace(globalPat, `₹${val}`);
  }
  return out;
}

export const INDIC_AMBIGUOUS_PHRASES = [
  'చూసి చెప్తాను',
  'chusi cheptanu',
  'నొడి హెల్తీని',
  'ನೋಡಿ ಹೇಳ್ತೀನಿ', // PENDING_NATIVE_REVIEW
  'nodi heltini', // PENDING_NATIVE_REVIEW
];

export const INDIC_PARTS_INCLUDED_RE =
  /(?:అన్ని\s+కలిపి|పార్ట్స్\s+కలిపి|మొత్తం|\banni\s+kalipi\b|\bparts\s+kalipi\b|\bmotham\b|ಎಲ್ಲ\s+ಸೇರಿ|ಪಾರ್ಟ್ಸ್\s+ಸೇರಿ|ಗ್ಯಾಸ್\s+ಸೇರಿ|ಒಳಗೊಂಡಿದೆ|\bella\s+seri\b|\bparts\s+seri\b|\bgas\s+seri\b|\bolagonde\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_PARTS_EXTRA_RE =
  /(?:పార్ట్స్\s+వేరు|పార్ట్స్\s+అదనం|పార్ట్స్\s+లేవు|గ్యాస్\s+వేరే|\b(?:parts|gas)\s+(?:veru|ledu)\b|ಪಾರ್ಟ್ಸ್\s+ಬೇರೆ|ಗ್ಯಾಸ್\s+ಬೇರೆ|ಪಾರ್ಟ್ಸ್\s+ಇಲ್ಲ|ಪಾರ್ಟ್ಸ್\s+ಪ್ರತ್ಯೇಕ|\b(?:parts|gas)\s+(?:bere|illa)\b|\bhortu\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_LABOUR_ONLY_RE =
  /(?:లేబర్\s+మాత్రమే|కూలి\s+మాత్రమే|\b(?:labour|kooli)\s+matrame\b|ಲೇಬರ್\s+ಮಾತ್ರ|ಲೇಬರ್\s+ಚಾರ್ಜ್|ಕೂಲಿ\s+ಮಾತ್ರ|\b(?:labour|kooli)\s+matra\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_PRIOR_APPROVAL_RE =
  /(?:ముందుగా\s+అడగండి|అడగకుండా\s+చేయవద్దు|\bmunduga\s+adagandi\b|\badagakunda\s+cheyavaddu\b|ಮೊದಲು\s+ಕೇಳಿ|ಕೇಳದೆ\s+ಮಾಡಬೇಡಿ|\bmodalu\s+keli\b|\bkelade\s+madabedi\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_UNILATERAL_EXTRA_RE =
  /(?:అవసరమైతే\s+మార్చేస్తాను|\bavasaramaite\s+marchestanu\b|ಅಗತ್ಯವಿದ್ದರೆ\s+ಬದಲಾಯಿಸುತ್ತೇನೆ|\bagatyaviddare\s+badalayisuttene\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_NEGATION_RE =
  /(?:వద్దు|చేయవద్దు|పగలగొట్టవద్దు|లేదు|కాదు|\b(?:vaddu|cheyavaddu|ledu|kaadu)\b|ಬೇಡ|ಒಡೆಯಬೇಡಿ|ಇಲ್ಲ|ಅಲ್ಲ|\b(?:beda|odeyabedi|illa|alla)\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_REPAIR_VERB_RE =
  /(?:\b(?:refill|kavali|madtini)\b|కావాలి|మార్చాలి|చేయాలి|ಮಾಡ್ತೀನಿ|ಬದಲಾಯಿಸಿ)/i; // Kannada PENDING_NATIVE_REVIEW

export const INDIC_INVASIVE_VERB_RE = /(?:కట్|పగలగొట్ట|ಕಟ್|ಒಡೆಯ)/i; // Kannada PENDING_NATIVE_REVIEW

export const INDIC_REPAIR_TARGETS: Array<{ tag: string; patterns: RegExp[] }> = [
  { tag: 'pipe_replacement', patterns: [/పైపు/, /ಪೈಪ್/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'gas_refill', patterns: [/\bgas\s+refill\b/i, /గ్యాస్\s+రీఫిల్/, /ಗ್ಯಾಸ್\s+ರೀಫಿಲ್/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'motor_repair', patterns: [/\bmotor\b/i, /మోటార్/, /ಮೋಟಾರ್/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'tap_replacement', patterns: [/ట్యాప్/, /ಟ್ಯಾಪ್/] }, // Kannada PENDING_NATIVE_REVIEW
];

export const INDIC_EXCLUSION_TARGETS: Array<{ tag: string; patterns: RegExp[] }> = [
  { tag: 'granite_cutting', patterns: [/గ్రానైట్/, /ಗ್ರಾನೈಟ್/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'tile_damage', patterns: [/టైల్స్/, /ಟೈಲ್ಸ್/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'tap_replacement', patterns: [/ట్యాప్/, /ಟ್ಯಾಪ್/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'pipe_replacement', patterns: [/పైపు/, /ಪೈಪ್/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'general_cutting', patterns: [/కట్/, /ಕಟ್/] }, // Kannada PENDING_NATIVE_REVIEW
];

export const INDIC_PRICE_CONTEXT_RE =
  /(?:\bkooli\b|\bkalipi\b|\bmotham\b|\bseri\b|\bbere\b|\bveru\b|\bmatra\b|\bmatrame\b)/i;

export function hasIndicPriceContext(clause: string): boolean {
  return (
    INDIC_PRICE_CONTEXT_RE.test(clause) ||
    INDIC_PARTS_INCLUDED_RE.test(clause) ||
    INDIC_PARTS_EXTRA_RE.test(clause) ||
    INDIC_LABOUR_ONLY_RE.test(clause)
  );
}
