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
  [/(?:ఒక\s+లక్ష|\boka\s+laksha\b)/gi, 100000],
  [/(?:రెండు\s+లక్షలు|\brendu\s+lakshalu\b)/gi, 200000],
  [/(?:మూడు\s+లక్షలు|\bmoodu\s+lakshalu\b)/gi, 300000],
  [/(?:నాలుగు\s+లక్షలు|\bnaalugu\s+lakshalu\b)/gi, 400000],
  [/(?:ఐదు\s+లక్షలు|\b(?:aidu|ayidu)\s+lakshalu\b)/gi, 500000],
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
  [/(?:ಒಂದು\s+ಲಕ್ಷ|\bondu\s+laksha\b)/gi, 100000], // PENDING_NATIVE_REVIEW
  [/(?:ಎರಡು\s+ಲಕ್ಷ|\beradu\s+laksha\b)/gi, 200000], // PENDING_NATIVE_REVIEW
  [/(?:ಮೂರು\s+ಲಕ್ಷ|\bmooru\s+laksha\b)/gi, 300000], // PENDING_NATIVE_REVIEW
  [/(?:ನಾಲ್ಕು\s+ಲಕ್ಷ|\bnaalku\s+laksha\b)/gi, 400000], // PENDING_NATIVE_REVIEW
  [/(?:ಐದು\s+ಲಕ್ಷ|\baidu\s+laksha\b)/gi, 500000], // PENDING_NATIVE_REVIEW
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

// Hindi (Devanagari + Hinglish roman) numerals: e.g. पंद्रह सौ = 1500, एक हजार पाँच सौ = 1500
const HI_HUNDREDS_MAP: Array<[RegExp, number]> = [
  [/(?:नौ\s+सौ|\bnau\s+sau\b)/i, 900],
  [/(?:आठ\s+सौ|\baath\s+sau\b)/i, 800],
  [/(?:सात\s+सौ|\bsaat\s+sau\b)/i, 700],
  [/(?:छह\s+सौ|छः\s+सौ|\bchhah\s+sau\b)/i, 600],
  [/(?:पाँच\s+सौ|पांच\s+सौ|\bpaanch\s+sau\b)/i, 500],
  [/(?:चार\s+सौ|\bchaar\s+sau\b)/i, 400],
  [/(?:तीन\s+सौ|\bteen\s+sau\b)/i, 300],
  [/(?:दो\s+सौ|\bdo\s+sau\b)/i, 200],
  [/(?:एक\s+सौ|\bek\s+sau\b)/i, 100],
];

const HI_THOUSANDS_PREFIXES: Array<[RegExp, number]> = [
  [/(?:नौ\s+हज़ार|नौ\s+हजार|\bnau\s+haza+r\b)/i, 9000],
  [/(?:आठ\s+हज़ार|आठ\s+हजार|\baath\s+haza+r\b)/i, 8000],
  [/(?:सात\s+हज़ार|सात\s+हजार|\bsaat\s+haza+r\b)/i, 7000],
  [/(?:छह\s+हज़ार|छह\s+हजार|छः\s+हज़ार|छः\s+हजार|\bchhah\s+haza+r\b)/i, 6000],
  [/(?:पाँच\s+हज़ार|पाँच\s+हजार|पांच\s+हज़ार|पांच\s+हजार|\bpaanch\s+haza+r\b)/i, 5000],
  [/(?:चार\s+हज़ार|चार\s+हजार|\bchaar\s+haza+r\b)/i, 4000],
  [/(?:तीन\s+हज़ार|तीन\s+हजार|\bteen\s+haza+r\b)/i, 3000],
  [/(?:दो\s+हज़ार|दो\s+हजार|\bdo\s+haza+r\b)/i, 2000],
  [/(?:एक\s+हज़ार|एक\s+हजार|\bek\s+haza+r\b)/i, 1000],
];

const HI_STANDALONE_THOUSANDS: Array<[RegExp, number]> = [
  [/(?:एक\s+लाख|\bek\s+lakh\b)/gi, 100000],
  [/(?:दो\s+लाख|\bdo\s+lakh\b)/gi, 200000],
  [/(?:तीन\s+लाख|\bteen\s+lakh\b)/gi, 300000],
  [/(?:चार\s+लाख|\bchaar\s+lakh\b)/gi, 400000],
  [/(?:पाँच\s+लाख|पांच\s+लाख|\bpaanch\s+lakh\b)/gi, 500000],
  [/(?:दस\s+हज़ार|दस\s+हजार|\bdas\s+haza+r\b)/gi, 10000],
  [/(?:बीस\s+हज़ार|बीस\s+हजार|\bbees\s+haza+r\b)/gi, 20000],
  [/(?:तीस\s+हज़ार|तीस\s+हजार|\btees\s+haza+r\b)/gi, 30000],
  [/(?:चालीस\s+हज़ार|चालीस\s+हजार|\bchaalees\s+haza+r\b)/gi, 40000],
  [/(?:पचास\s+हज़ार|पचास\s+हजार|\bpachaas\s+haza+r\b)/gi, 50000],
  [/(?:साठ\s+हज़ार|साठ\s+हजार|\bsaath\s+haza+r\b)/gi, 60000],
  [/(?:सत्तर\s+हज़ार|सत्तर\s+हजार|\bsattar\s+haza+r\b)/gi, 70000],
  [/(?:अस्सी\s+हज़ार|अस्सी\s+हजार|\basshi\s+haza+r\b)/gi, 80000],
  [/(?:नब्बे\s+हज़ार|नब्बे\s+हजार|\bnabbe\s+haza+r\b)/gi, 90000],
  [/(?:ढाई\s+हज़ार|ढाई\s+हजार|\bdhai\s+haza+r\b)/gi, 2500],
  [/(?:डेढ़\s+हज़ार|डेढ़\s+हजार|\bdedh\s+haza+r\b)/gi, 1500],
  [/(?:उन्नीस\s+सौ|\bunnis\s+sau\b)/gi, 1900],
  [/(?:अठारह\s+सौ|\batharah\s+sau\b)/gi, 1800],
  [/(?:सत्रह\s+सौ|\bsathrah\s+sau\b|\bsatra\s+sau\b)/gi, 1700],
  [/(?:सोलह\s+सौ|\bsolah\s+sau\b)/gi, 1600],
  [/(?:पंद्रह\s+सौ|पन्द्रह\s+सौ|\bpandrah\s+sau\b)/gi, 1500],
  [/(?:चौदह\s+सौ|\bchaudah\s+sau\b)/gi, 1400],
  [/(?:तेरह\s+सौ|\bterah\s+sau\b)/gi, 1300],
  [/(?:बारह\s+सौ|\bbaarah\s+sau\b)/gi, 1200],
  [/(?:ग्यारह\s+सौ|\bgyarah\s+sau\b)/gi, 1100],
  [/(?:नौ\s+हज़ार|नौ\s+हजार|\bnau\s+haza+r\b)/gi, 9000],
  [/(?:आठ\s+हज़ार|आठ\s+हजार|\baath\s+haza+r\b)/gi, 8000],
  [/(?:सात\s+हज़ार|सात\s+हजार|\bsaat\s+haza+r\b)/gi, 7000],
  [/(?:छह\s+हज़ार|छह\s+हजार|छः\s+हज़ार|छः\s+हजार|\bchhah\s+haza+r\b)/gi, 6000],
  [/(?:पाँच\s+हज़ार|पाँच\s+हजार|पांच\s+हज़ार|पांच\s+हजार|\bpaanch\s+haza+r\b)/gi, 5000],
  [/(?:चार\s+हज़ार|चार\s+हजार|\bchaar\s+haza+r\b)/gi, 4000],
  [/(?:तीन\s+हज़ार|तीन\s+हजार|\bteen\s+haza+r\b)/gi, 3000],
  [/(?:दो\s+हज़ार|दो\s+हजार|\bdo\s+haza+r\b)/gi, 2000],
  [/(?:एक\s+हज़ार|एक\s+हजार|\bek\s+haza+r\b)/gi, 1000],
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
  out = applyCompositionalPairs(out, HI_THOUSANDS_PREFIXES, HI_HUNDREDS_MAP);

  // 2. Standalone thousands / half-thousands / 11-19 hundreds
  for (const [pat, val] of [
    ...TE_STANDALONE_THOUSANDS,
    ...KN_STANDALONE_THOUSANDS,
    ...HI_STANDALONE_THOUSANDS,
  ]) {
    out = out.replace(pat, `₹${val}`);
  }

  // 3. Standalone hundreds (100 - 900)
  for (const [pat, val] of [...TE_HUNDREDS_MAP, ...KN_HUNDREDS_MAP, ...HI_HUNDREDS_MAP]) {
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
  'बाद में देखेंगे',
  'देख लेंगे',
  'जो भी लगेगा',
  'सब ठीक कर देना',
  'baad mein dekhenge',
  'dekh lenge',
];

export const INDIC_PARTS_INCLUDED_RE =
  /(?:అన్ని\s+కలిపి|పార్ట్స్\s+కలిపి|మొత్తం|\banni\s+kalipi\b|\bparts\s+kalipi\b|\bmotham\b|ಎಲ್ಲ\s+ಸೇರಿ|ಪಾರ್ಟ್ಸ್\s+ಸೇರಿ|ಗ್ಯಾಸ್\s+ಸೇರಿ|ಒಳಗೊಂಡಿದೆ|\bella\s+seri\b|\bparts\s+seri\b|\bgas\s+seri\b|\bolagonde\b|पुर्ज़े\s+शामिल|पुर्जे\s+शामिल|सब\s+मिला(?:कर)?|कुल\s+मिलाकर|\bpujre\s+shamil\b|\bsab\s+milakar\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_PARTS_EXTRA_RE =
  /(?:పార్ట్స్\s+వేరు|పార్ట్స్\s+అదనం|పార్ట్స్\s+లేవు|గ్యాస్\s+వేరే|\b(?:parts|gas)\s+(?:veru|ledu)\b|ಪಾರ್ಟ್ಸ್\s+ಬೇರೆ|ಗ್ಯಾಸ್\s+ಬೇರೆ|ಪಾರ್ಟ್ಸ್\s+ಇಲ್ಲ|ಪಾರ್ಟ್ಸ್\s+ಪ್ರತ್ಯೇಕ|\b(?:parts|gas)\s+(?:bere|illa)\b|\bhortu\b|पुर्ज़े\s+अलग|पुर्जे\s+अलग|पुर्ज़े\s+शामिल\s+नहीं|पुर्जे\s+शामिल\s+नहीं|सामान\s+अलग|\bpujre\s+alag\b|\bsamaan\s+alag\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_LABOUR_ONLY_RE =
  /(?:లేబర్\s+మాత్రమే|కూలి\s+మాత్రమే|\b(?:labour|kooli)\s+matrame\b|ಲೇಬರ್\s+ಮಾತ್ರ|ಲೇಬರ್\s+ಚಾರ್ಜ್|ಕೂಲಿ\s+ಮಾತ್ರ|\b(?:labour|kooli)\s+matra\b|केवल\s+लेबर|सिर्फ\s+(?:लेबर|मजदूरी)|लेबर\s+ही|मजदूरी\s+मात्र|\bsirf\s+(?:labour|majdoori)\b|\bkeval\s+labour\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_PRIOR_APPROVAL_RE =
  /(?:ముందుగా\s+అడగండి|అడగకుండా\s+చేయవద్దు|\bmunduga\s+adagandi\b|\badagakunda\s+cheyavaddu\b|ಮೊದಲು\s+ಕೇಳಿ|ಕೇಳದೆ\s+ಮಾಡಬೇಡಿ|\bmodalu\s+keli\b|\bkelade\s+madabedi\b|पहले\s+पूछ|पूछे\s+बिना\s+नहीं|पहले\s+अनुमति|अनुमति\s+ले(?:कर|ूँगा|ूंगा|ना|गा)|\bpehle\s+pooch\b|\b bina\s+pooche\s+nahi\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_UNILATERAL_EXTRA_RE =
  /(?:అవసరమైతే\s+మార్చేస్తాను|\bavasaramaite\s+marchestanu\b|ಅಗತ್ಯವಿದ್ದರೆ\s+ಬದಲಾಯಿಸುತ್ತೇನೆ|\bagatyaviddare\s+badalayisuttene\b|ज़रूरत\s+पड़े\s+तो\s+बदल\s+(?:दूँगा|दूंगा)|आवश्यकता\s+हो\s+तो\s+बदल|\bzaroorat\s+pade\s+to\s+badal\b)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_NEGATION_RE =
  /(?:వద్దు|చేయవద్దు|పగలగొట్టవద్దు|లేదు|కాదు|\b(?:vaddu|cheyavaddu|ledu|kaadu)\b|ಬೇಡ|ಒಡೆಯಬೇಡಿ|ಇಲ್ಲ|ಅಲ್ಲ|\b(?:beda|odeyabedi|illa|alla)\b|नहीं\s+काटना|मत\s+काटना|नहीं\s+करना|बिल्कुल\s+नहीं|मना\s+है)/i; // Kannada entries PENDING_NATIVE_REVIEW

export const INDIC_REPAIR_VERB_RE =
  /(?:\b(?:refill|kavali|madtini)\b|కావాలి|మార్చాలి|చేయాలి|ಮಾಡ್ತೀನಿ|ಬದಲಾಯಿಸಿ|करना\s+है|कर\s+दो|बदलना\s+है|बदलूँगा|बदलूंगा|बदलेगा|करूँगा|करूंगा|करेगा|बदल\s+दूँगा|बदल\s+दूंगा|कर\s+दूँगा|మార్చేస్తాను|మారుస్తాను|చేస్తాను|చేసేస్తాను|ಮಾಡುತ್ತೇನೆ|ಬದಲಾಯಿಸುತ್ತೇನೆ|चाहिए|ख़राब\s+है|खराब\s+है|बंद\s+है)/i; // Kannada PENDING_NATIVE_REVIEW

export const INDIC_INVASIVE_VERB_RE = /(?:కట్|పగలగొట్ట|ಕಟ್|ಒಡೆಯ|काटना|तोड़ना|छेद\s+करना)/i; // Kannada PENDING_NATIVE_REVIEW

export const INDIC_REPAIR_TARGETS: Array<{ tag: string; patterns: RegExp[] }> = [
  { tag: 'pipe_replacement', patterns: [/పైపు/, /ಪೈಪ್/, /पाइप/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'gas_refill', patterns: [/\bgas\s+refill\b/i, /గ్యాస్\s+రీఫిల్/, /ಗ್ಯಾಸ್\s+ರೀಫಿಲ್/, /गैस\s+रिफिल/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'motor_repair', patterns: [/\bmotor\b/i, /మోటార్/, /ಮೋಟಾರ್/, /मोटर/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'tap_replacement', patterns: [/ట్యాప్/, /ಟ್ಯಾಪ್/, /टोटी/, /\bनल\b/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'ac_service', patterns: [/\bएसी\b/, /\bac\b/i, /ಏಸಿ/, /ఏసీ/] },
  { tag: 'fan_repair', patterns: [/\bपंखा\b/, /\bफैन\b/i] },
  { tag: 'fridge_repair', patterns: [/\bफ़्रिज\b/, /\bफ्रिज\b/, /\bफ्रीज\b/] },
  { tag: 'door_lock_repair', patterns: [/\bदरवाज़ा\b/, /\bदरवाजा\b/, /\bताला\b/] },
];

export const INDIC_EXCLUSION_TARGETS: Array<{ tag: string; patterns: RegExp[] }> = [
  { tag: 'granite_cutting', patterns: [/గ్రానైట్/, /ಗ್ರಾನೈಟ್/, /ग्रेनाइट/, /ग्रानाइट/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'tile_damage', patterns: [/టైల్స్/, /ಟೈಲ್ಸ್/, /टाइल(?:स|ें)?/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'tap_replacement', patterns: [/ట్యాప్/, /ಟ್ಯಾಪ್/, /टोटी/, /\bनल\b/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'pipe_replacement', patterns: [/పైపు/, /ಪೈಪ್/, /पाइप/] }, // Kannada PENDING_NATIVE_REVIEW
  { tag: 'general_cutting', patterns: [/కట్/, /ಕಟ್/, /काट/] }, // Kannada PENDING_NATIVE_REVIEW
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
