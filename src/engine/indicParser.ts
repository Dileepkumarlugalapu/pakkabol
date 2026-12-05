export function normalizeIndicUnicode(text: string): string {
  return text.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '');
}

interface IndicNumberRule {
  value: string;
  patterns: RegExp[];
}

// Note: Every Kannada entry below is PENDING_NATIVE_REVIEW until confirmed by a native speaker.
const INDIC_NUMBER_RULES: IndicNumberRule[] = [
  {
    value: '2500',
    patterns: [
      /రెండున్నర\s+వేలు/gi,
      /రెండు\s+వేల\s+ఐదు\s+వందలు/gi,
      /\b(?:rendunnara\s+velu|rendu\s+vela\s+aidu\s+vandalu)\b/gi,
      /ಎರಡೂವರೆ\s+ಸಾವಿರ/gi, // PENDING_NATIVE_REVIEW
      /ಎರಡು\s+ಸಾವಿರದ\s+ಐನೂರು/gi, // PENDING_NATIVE_REVIEW
      /\b(?:eradoovare\s+saavira|eradu\s+saavirada\s+ainooru)\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '2300',
    patterns: [
      /రెండు\s+వేల\s+మూడు\s+వందలు/gi,
      /\brendu\s+vela\s+moodu\s+vandalu\b/gi,
      /ಎರಡು\s+ಸಾವಿರದ\s+ಮುನ್ನೂರು/gi, // PENDING_NATIVE_REVIEW
      /\beradu\s+saavirada\s+munnooru\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '1600',
    patterns: [
      /వెయ్యి\s+ఆరు\s+వందలు/gi,
      /\b(?:veyyi|veyi|veiyi)\s+aaru\s+vandalu\b/gi,
      /ಒಂದು\s+ಸಾವಿರದ\s+ಆರು\s+ನೂರು/gi, // PENDING_NATIVE_REVIEW
      /\bondu\s+saavirada\s+aaru\s+nooru\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '1500',
    patterns: [
      /వెయ్యి\s+ఐదు\s+వందలు/gi,
      /పదిహేను\s+వందలు/gi,
      /ఒకటిన్నర\s+వేలు/gi,
      /\b(?:veyyi|veyi|veiyi)\s+(?:aidu|ayidu)\s+vandalu\b/gi,
      /\bpadihenu\s+vandalu\b/gi,
      /\bokatinnara\s+velu\b/gi,
      /ಒಂದು\s+ಸಾವಿರದ\s+ಐನೂರು/gi, // PENDING_NATIVE_REVIEW
      /ಒಂದೂವರೆ\s+ಸಾವಿರ/gi, // PENDING_NATIVE_REVIEW
      /\bondu\s+(?:saavirada\s+ainooru|savira\s+aidu\s+nooru|vare\s+savira)\b/gi, // PENDING_NATIVE_REVIEW
      /\bondoovare\s+saavira\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '3000',
    patterns: [
      /మూడు\s+వేలు/gi,
      /\bmoodu\s+velu\b/gi,
      /ಮೂರು\s+ಸಾವಿರ/gi, // PENDING_NATIVE_REVIEW
      /\bmooru\s+(?:saavira|savira)\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '2000',
    patterns: [
      /రెండు\s+వేలు/gi,
      /\brendu\s+velu\b/gi,
      /ಎರಡು\s+ಸಾವಿರ/gi, // PENDING_NATIVE_REVIEW
      /\beradu\s+(?:saavira|savira)\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '1000',
    patterns: [
      /ఒక\s+వెయ్యి/gi,
      /వెయ్యి/gi,
      /\b(?:oka\s+)?(?:veyyi|veyi|veiyi)\b/gi,
      /ಒಂದು\s+ಸಾವಿರ/gi, // PENDING_NATIVE_REVIEW
      /\bondu\s+(?:saavira|savira)\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '800',
    patterns: [
      /ఎనిమిది\s+వందలు/gi,
      /\benimidi\s+vandalu\b/gi,
      /ಎಂಟು\s+ನೂರು/gi, // PENDING_NATIVE_REVIEW
      /\bentu\s+(?:nooru|noor)\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
  {
    value: '500',
    patterns: [
      /ఐదు\s+వందలు/gi,
      /\b(?:aidu|ayidu)\s+vandalu\b/gi,
      /ಐದು\s+ನೂರು/gi, // PENDING_NATIVE_REVIEW
      /\b(?:aidu\s+nooru|ainooru)\b/gi, // PENDING_NATIVE_REVIEW
    ],
  },
];

export function normalizeIndicNumbers(text: string): string {
  let out = normalizeIndicUnicode(text);
  for (const rule of INDIC_NUMBER_RULES) {
    for (const pat of rule.patterns) {
      out = out.replace(pat, `₹${rule.value}`);
    }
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
  /(?:అన్ని\s+కలిపి|పార్ట్స్\s+కలిపి|మొత్తం|\banni\s+kalipi\b|\bparts\s+kalipi\b|\bmotham\b|ಎಲ್ಲ\s+ಸೇರಿ|ಪಾರ್ಟ್ಸ್\s+ಸೇರಿ|ಒಳಗೊಂಡಿದೆ|\bella\s+seri\b|\bparts\s+seri\b|\bolagonde\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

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
