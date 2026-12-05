export type AuditEventKind = 'REVOKED_VALUE' | 'UNRESOLVED_REVISION' | 'CONSENT_RECORDED' | 'CONSENT_INVALIDATED';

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
  '(?:no|sorry|actually|i\\s+mean|make\\s+it|instead|nahi|illa|alla|beda|kaadu|ledu|vaddu|correction)';

const AMOUNT_TOKEN = '(?:₹|rs\\.?|inr)?\\s*(\\d{1,3}(?:,\\d{3})+|\\d{3,6})(?:\\s*(?:\\/-|rupees|rupaye|rs))?';

// Matches: [amount A] <sep/words up to ~6 words> <correction marker> <sep> [amount B]
const REVOKED_PAIR_RE = new RegExp(
  `(${AMOUNT_TOKEN})([^.!?;]{0,40}?\\b${CORRECTION_MARKERS}\\b[,:\\s—-]*)((?:₹|rs\\.?|inr)?\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d{3,6})(?:\\s*(?:\\/-|rupees|rupaye|rs))?)`,
  'gi'
);

// Matches dangling correction with no replacement amount: e.g. "₹2,000, no..." or "₹2,000, no"
const DANGLING_CORRECTION_RE = new RegExp(
  `(${AMOUNT_TOKEN})([^.!?;]{0,30}?\\b${CORRECTION_MARKERS}\\b[.,\\s—-]*)$`,
  'i'
);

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
      (fullMatch, _aFull, aNumStr, _mid, bFull) => {
        matchedInPass = true;
        const aNum = Number(String(aNumStr).replace(/,/g, ''));
        if (!Number.isNaN(aNum) && aNum > 0) {
          revokedAmounts.push(aNum);
          auditTrail.push({
            kind: 'REVOKED_VALUE',
            field: 'price_boundary.amount',
            value: String(aNum),
            sourceSpan: fullMatch.trim(),
            reason: 'Superseded by self-correction within clause.',
          });
        }
        return String(bFull);
      }
    );
    if (!matchedInPass) break;
  }

  // Check for dangling correction with no replacement value
  const danglingMatch = activeTranscript.match(DANGLING_CORRECTION_RE);
  if (danglingMatch) {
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

  return {
    rawTranscript: trimmed,
    activeTranscript,
    revokedAmounts,
    hasUnresolvedRevision,
    unresolvedSourceSpan,
    auditTrail,
  };
}
