import { hasIndicPriceContext } from './indicParser';

export type AuditEventKind = 'REVOKED_VALUE' | 'UNRESOLVED_REVISION';

export interface AuditTrailEntry {
  kind: AuditEventKind;
  field: string;
  value: string;
  sourceSpan: string;
  reason: string;
}

export interface RevisionPassResult {
  rawTranscript: string;
  activeTranscript: string;
  revokedAmounts: number[];
  hasUnresolvedRevision: boolean;
  unresolvedSourceSpan: string | null;
  auditTrail: AuditTrailEntry[];
}

const CORRECTION_MARKERS =
  '(?:no|sorry|wait|actually|i\\s+mean|make\\s+it|instead|nahi|illa|alla|beda|kaadu|ledu|vaddu|correction)';

const AMOUNT_TOKEN =
  '(?:₹|rs\\.?|inr)?\\s*(\\d{1,3}(?:,\\d{3})+|\\d{3,6})(?:\\s*(?:\\/-|rupees|rupaye|rs))?';

// Match nearest amount before correction marker (never crossing another 3-6 digit amount)
const REVOKED_PAIR_RE = new RegExp(
  `(${AMOUNT_TOKEN})((?:(?!\\b\\d{3,6}\\b)[^.!?;।]){0,35}?\\b${CORRECTION_MARKERS}\\b[,:\\s—-]*)((?:₹|rs\\.?|inr)?\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d{3,6})(?:\\s*(?:\\/-|rupees|rupaye|rs))?)`,
  'gi'
);

// Only treat as dangling correction if the correction marker is at the end (or followed by a retraction phrase like "that was wrong")
const DANGLING_CORRECTION_RE = new RegExp(
  `(${AMOUNT_TOKEN})((?:(?!\\b\\d{3,6}\\b)[^.!?;।]){0,25}?\\b${CORRECTION_MARKERS}\\b(?:[.,…\\s—-]*|[,:\\s—-]+(?:that\\s+was\\s+wrong|cancel\\s+that|ignore\\s+that|never\\s+mind|galat\\s+tha|thappu|tappu|about\\s+that(?:\\s+much)?|forget\\s+(?:that|it)|scratch\\s+that|take\\s+that\\s+back)[.,…\\s—-]*))$`,
  'i'
);

const PARTS_DIMENSION_RE = /\b(?:gas|parts?|material|coil|motor|valve|pipe)\b/i;
const LABOUR_DIMENSION_RE = /\b(?:labour|labor|service|visit)\b/i;
const PRICE_CUE_RE =
  /(?:₹|\brs\.?|\binr\b|\brupees?\b|\brupaye\b|\/-|\d{1,3},\d{3}|\b(?:price|cost|charge|charges|rate|budget|max|maximum|total|amount|bill|fee|fees|labour|labor|parts?|gas|extra)\b)/i;

function hasPriceCue(text: string): boolean {
  return PRICE_CUE_RE.test(text) || hasIndicPriceContext(text);
}

function isCrossDimensionCorrection(leftText: string, rightText: string): boolean {
  if (/\btotal\b/i.test(leftText) || /\btotal\b/i.test(rightText)) {
    return false;
  }
  const leftParts = PARTS_DIMENSION_RE.test(leftText);
  const leftLabour = LABOUR_DIMENSION_RE.test(leftText);
  const rightParts = PARTS_DIMENSION_RE.test(rightText);
  const rightLabour = LABOUR_DIMENSION_RE.test(rightText);
  return (leftParts && rightLabour && !leftLabour && !rightParts) ||
    (leftLabour && rightParts && !leftParts && !rightLabour);
}

export function runRevisionPass(rawTranscript: string): RevisionPassResult {
  const trimmed = rawTranscript.trim();
  const revokedAmounts: number[] = [];
  const auditTrail: AuditTrailEntry[] = [];
  let hasUnresolvedRevision = false;
  let unresolvedSourceSpan: string | null = null;

  let activeTranscript = trimmed;
  for (let pass = 0; pass < 10; pass += 1) {
    let matchedInPass = false;
    activeTranscript = activeTranscript.replace(
      REVOKED_PAIR_RE,
      (fullMatch, aFull, aNumStr, mid, bFull, offset: number, whole: string) => {
        // Check trailing words immediately after bFull in the same clause for dimension mismatch
        const afterEnd = offset + fullMatch.length;
        const tailMatch = whole.slice(afterEnd).match(/^[^.!?;।]{0,25}/);
        const rightContext = `${bFull}${tailMatch ? tailMatch[0] : ''}`;
        const leftContext = `${aFull}${mid}`;

        if (isCrossDimensionCorrection(leftContext, rightContext)) {
          hasUnresolvedRevision = true;
          unresolvedSourceSpan = `${fullMatch}${tailMatch ? tailMatch[0] : ''}`.trim();
          auditTrail.push({
            kind: 'UNRESOLVED_REVISION',
            field: 'price_boundary.amount',
            value: String(aNumStr).replace(/,/g, ''),
            sourceSpan: unresolvedSourceSpan,
            reason: 'Amounts in correction appear to belong to different cost dimensions.',
          });
          return fullMatch;
        }

        matchedInPass = true;
        const precedingWindow = whole.slice(Math.max(0, offset - 25), offset);
        const revokedHadPriceCue =
          hasPriceCue(String(aFull)) || hasPriceCue(leftContext) || hasPriceCue(precedingWindow);

        const aNum = Number(String(aNumStr).replace(/,/g, ''));
        if (revokedHadPriceCue && !Number.isNaN(aNum) && aNum > 0) {
          revokedAmounts.push(aNum);
          auditTrail.push({
            kind: 'REVOKED_VALUE',
            field: 'price_boundary.amount',
            value: String(aNum),
            sourceSpan: fullMatch.trim(),
            reason: 'Superseded by self-correction within clause.',
          });
        }
        const replacement = String(bFull).trim();
        if (!revokedHadPriceCue) {
          return replacement;
        }
        return /^(?:₹|rs\.?|inr)/i.test(replacement) ? replacement : `₹${replacement}`;
      }
    );
    if (!matchedInPass) break;
  }

  // Only flag dangling correction if it's not a negated noun phrase like "parts illa"
  const danglingMatch = activeTranscript.match(DANGLING_CORRECTION_RE);
  if (danglingMatch) {
    const midText = danglingMatch[3] ?? '';
    const hasNounBeforeMarker = /\b(?:parts?|labour|extra|gas)\b/i.test(midText);
    if (!hasNounBeforeMarker) {
      const aNum = Number(String(danglingMatch[2]).replace(/,/g, ''));
      if (!Number.isNaN(aNum) && aNum > 0) {
        revokedAmounts.push(aNum);
        auditTrail.push({
          kind: 'UNRESOLVED_REVISION',
          field: 'price_boundary.amount',
          value: String(aNum),
          sourceSpan: danglingMatch[0].trim(),
          reason: 'Speaker revoked initial amount without providing a replacement value.',
        });
      }
      hasUnresolvedRevision = true;
      unresolvedSourceSpan = danglingMatch[0].trim();
      activeTranscript = activeTranscript.replace(DANGLING_CORRECTION_RE, '').trim();
    }
  }

  return {
    rawTranscript: trimmed,
    activeTranscript,
    revokedAmounts,
    hasUnresolvedRevision,
    unresolvedSourceSpan,
    auditTrail,
  };
}
