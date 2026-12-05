import { isResolutionValidForComparison } from '../engine/receiptGate';
import { ResolutionRecord, TermComparison, TermId } from '../engine/schema';
import { SupportedVoiceLang } from './SpeechInputAdapter';
import { expandNumbersForTTS } from './SpeechOutputAdapter';

const FIXED_TERM_LABELS: Record<
  TermId,
  { en: string; te: string; kn: string; hi: string }
> = {
  price_boundary: {
    en: 'Price',
    te: 'ధర',
    kn: 'ಬೆಲೆ', // PENDING_NATIVE_REVIEW
    hi: 'कीमत',
  },
  parts_coverage: {
    en: 'Parts',
    te: 'విడిభాగాలు',
    kn: 'ಬಿಡಿಭಾಗಗಳು', // PENDING_NATIVE_REVIEW
    hi: 'पुर्ज़े',
  },
  exclusions: {
    en: 'Exclusions',
    te: 'మార్పుల్లేవు',
    kn: 'ಬದಲಾವಣೆ ಇಲ್ಲ', // PENDING_NATIVE_REVIEW
    hi: 'बदलाव नहीं',
  },
  extra_work_auth: {
    en: 'Extra',
    te: 'అదనపు పని',
    kn: 'ಹೆಚ್ಚುವರಿ ಕೆಲಸ', // PENDING_NATIVE_REVIEW
    hi: 'अतिरिक्त काम',
  },
  repair_scope: {
    en: 'Work',
    te: 'పని',
    kn: 'ಕೆಲಸ', // PENDING_NATIVE_REVIEW
    hi: 'काम',
  },
};

const ALL_TERM_IDS: TermId[] = [
  'price_boundary',
  'parts_coverage',
  'exclusions',
  'extra_work_auth',
  'repair_scope',
];

function langLabel(termId: TermId, lang: SupportedVoiceLang): string {
  const entry = FIXED_TERM_LABELS[termId];
  if (lang === 'te-IN') return entry.te;
  if (lang === 'kn-IN') return entry.kn;
  if (lang === 'hi-IN') return entry.hi;
  return entry.en;
}

function formatWithDigitsAndNativeWords(
  rawValue: string,
  lang: SupportedVoiceLang
): string {
  if (!/₹\s*\d/.test(rawValue) || lang === 'en-IN' || lang === 'en-US') {
    return rawValue;
  }
  const expanded = expandNumbersForTTS(rawValue, lang);
  if (expanded === rawValue) return rawValue;
  const numMatch = rawValue.match(/₹\s*[\d,]+/);
  const wordsMatch = expandNumbersForTTS(numMatch?.[0] ?? '', lang);
  return numMatch && wordsMatch ? `${numMatch[0]} (${wordsMatch})` : expanded;
}

export function getAgreementHeading(
  canIssueVerifiedCard: boolean
): 'Verified Job Card' | 'Agreement Review' {
  return canIssueVerifiedCard ? 'Verified Job Card' : 'Agreement Review';
}

export function buildBilingualJobCard(params: {
  comparisons: TermComparison[];
  resolutions: Partial<Record<TermId, ResolutionRecord>>;
  customerLang: SupportedVoiceLang;
  technicianLang: SupportedVoiceLang;
}): string {
  const { comparisons, resolutions, customerLang, technicianLang } = params;
  const lines: string[] = [
    `PakkaBol Verified Card (${customerLang} ↔ ${technicianLang})`,
  ];

  for (const termId of ALL_TERM_IDS) {
    const comp = comparisons.find((c) => c.termId === termId);
    const res = resolutions[termId];
    const valid = comp ? isResolutionValidForComparison(comp, res, resolutions) : false;
    const agreedEn =
      valid && res ? res.resolvedSummary : comp?.customerPosition || 'Agreed';

    const enLabel = FIXED_TERM_LABELS[termId].en;
    const custTag =
      customerLang !== 'en-IN' && customerLang !== 'en-US'
        ? `/${langLabel(termId, customerLang)}`
        : '';
    const techTag =
      technicianLang !== 'en-IN' &&
      technicianLang !== 'en-US' &&
      technicianLang !== customerLang
        ? `/${langLabel(termId, technicianLang)}`
        : '';

    const custValue = formatWithDigitsAndNativeWords(agreedEn, customerLang);
    const techValue =
      technicianLang !== customerLang
        ? formatWithDigitsAndNativeWords(agreedEn, technicianLang)
        : '';

    const valuePart =
      techValue && techValue !== custValue
        ? `${custValue} | ${techValue}`
        : custValue;

    lines.push(`- ${enLabel}${custTag}${techTag}: ${valuePart}`);
  }

  lines.push('Confirmed: Customer & Technician. Clarity record, not legal contract.');
  const text = lines.join('\n');
  return text.length <= 1000 ? text : `${text.slice(0, 997)}...`;
}
