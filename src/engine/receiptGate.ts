import { findAmbiguousPhrase } from './extractor';
import {
  ComparisonState,
  GateResult,
  PartyConfirmation,
  ResolutionRecord,
  TermComparison,
  TermId,
} from './schema';

const REQUIRED_TERM_IDS: TermId[] = [
  'repair_scope',
  'exclusions',
  'price_boundary',
  'parts_coverage',
  'extra_work_auth',
];

const VALID_STATES = new Set<ComparisonState>([
  'AGREED',
  'CONFLICT',
  'UNCONFIRMED',
  'AMBIGUOUS',
]);

export function computeSessionHash(
  customerTranscript: string,
  technicianTranscript: string,
  resolutions: Record<string, ResolutionRecord>
): string {
  const payload = JSON.stringify({
    c: customerTranscript.trim(),
    t: technicianTranscript.trim(),
    r: Object.keys(resolutions)
      .sort()
      .map((k) => ({
        k,
        s: resolutions[k].resolvedSummary,
        oc: resolutions[k].originalCustomerPosition,
        ot: resolutions[k].originalTechnicianPosition,
        rb: resolutions[k].resolvedByTranscript,
        cc: resolutions[k].customerConfirmed,
        tc: resolutions[k].technicianConfirmed,
      })),
  });
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function isResolutionValidForComparison(
  comp: TermComparison,
  res: ResolutionRecord | undefined
): boolean {
  if (!res) return false;
  const summary = res.resolvedSummary.trim();
  const transcript = res.resolvedByTranscript.trim();
  if (!summary || !transcript) return false;
  if (findAmbiguousPhrase(summary) !== null) return false;
  if (!res.customerConfirmed || !res.technicianConfirmed) return false;
  if (res.originalCustomerPosition !== comp.customerPosition) return false;
  if (res.originalTechnicianPosition !== comp.technicianPosition) return false;
  // Reject contradictory resolution summaries (e.g. "not included" on parts when agreed)
  if (comp.termId === 'parts_coverage' && /\bnot\s+included\s+after\s+all\b/i.test(summary)) {
    return false;
  }
  return true;
}

export function evaluateReceiptGate(params: {
  customerTranscript: string;
  technicianTranscript: string;
  comparisons: TermComparison[];
  resolutions: Partial<Record<TermId, ResolutionRecord>>;
  confirmation: PartyConfirmation;
}): GateResult {
  const {
    customerTranscript,
    technicianTranscript,
    comparisons,
    resolutions,
    confirmation,
  } = params;

  const reasons: string[] = [];
  const blockingTerms: TermId[] = [];
  const incompleteTerms: TermId[] = [];
  const ambiguousTerms: TermId[] = [];

  if (!customerTranscript.trim() || !technicianTranscript.trim()) {
    reasons.push('Both customer and technician must provide statements.');
    return {
      status: 'INCOMPLETE',
      canIssueVerifiedCard: false,
      reasons,
      blockingTerms,
      incompleteTerms: REQUIRED_TERM_IDS,
      ambiguousTerms,
    };
  }

  // Default-deny: require all 5 known critical terms and reject unknown states or unknown terms
  const presentIds = new Set(comparisons.map((c) => c.termId));
  const missingIds = REQUIRED_TERM_IDS.filter((id) => !presentIds.has(id));
  if (missingIds.length > 0) {
    reasons.push(`Missing required comparison terms: ${missingIds.join(', ')}.`);
    return {
      status: 'INCOMPLETE',
      canIssueVerifiedCard: false,
      reasons,
      blockingTerms,
      incompleteTerms: missingIds,
      ambiguousTerms,
    };
  }

  for (const comp of comparisons) {
    if (!REQUIRED_TERM_IDS.includes(comp.termId) || !comp.critical || !VALID_STATES.has(comp.state)) {
      reasons.push(`Invalid or unknown comparison term/state for "${String(comp.termId)}".`);
      return {
        status: 'NEEDS_CLARIFICATION',
        canIssueVerifiedCard: false,
        reasons,
        blockingTerms,
        incompleteTerms,
        ambiguousTerms: [...ambiguousTerms, comp.termId],
      };
    }

    const res = resolutions[comp.termId];
    if (isResolutionValidForComparison(comp, res)) {
      continue;
    }

    if (comp.state === 'CONFLICT') {
      blockingTerms.push(comp.termId);
      reasons.push(`${comp.label}: ${comp.reason}`);
    } else if (comp.state === 'AMBIGUOUS') {
      ambiguousTerms.push(comp.termId);
      reasons.push(`${comp.label}: ${comp.reason}`);
    } else if (comp.state === 'UNCONFIRMED') {
      incompleteTerms.push(comp.termId);
      reasons.push(`${comp.label}: ${comp.reason}`);
    } else if (comp.state !== 'AGREED') {
      ambiguousTerms.push(comp.termId);
      reasons.push(`${comp.label}: Unrecognized state.`);
    }
  }

  if (blockingTerms.length > 0) {
    return {
      status: 'BLOCKED',
      canIssueVerifiedCard: false,
      reasons,
      blockingTerms,
      incompleteTerms,
      ambiguousTerms,
    };
  }

  if (ambiguousTerms.length > 0) {
    return {
      status: 'NEEDS_CLARIFICATION',
      canIssueVerifiedCard: false,
      reasons,
      blockingTerms,
      incompleteTerms,
      ambiguousTerms,
    };
  }

  if (incompleteTerms.length > 0) {
    return {
      status: 'INCOMPLETE',
      canIssueVerifiedCard: false,
      reasons,
      blockingTerms,
      incompleteTerms,
      ambiguousTerms,
    };
  }

  const currentHash = computeSessionHash(
    customerTranscript,
    technicianTranscript,
    resolutions as Record<string, ResolutionRecord>
  );

  if (
    !confirmation.customerConfirmed ||
    !confirmation.technicianConfirmed ||
    confirmation.transcriptHashAtConfirmation !== currentHash
  ) {
    reasons.push('Both parties must explicitly confirm the current terms.');
    return {
      status: 'INCOMPLETE',
      canIssueVerifiedCard: false,
      reasons,
      blockingTerms,
      incompleteTerms,
      ambiguousTerms,
    };
  }

  return {
    status: 'VERIFIED',
    canIssueVerifiedCard: true,
    reasons: ['All critical terms are compatible and explicitly confirmed by both parties.'],
    blockingTerms: [],
    incompleteTerms: [],
    ambiguousTerms: [],
  };
}
