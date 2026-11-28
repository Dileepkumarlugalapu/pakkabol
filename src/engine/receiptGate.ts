import { findAmbiguousPhrase } from './extractor';
import {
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

  // Enforce completeness: all 5 required terms must be present in comparisons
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
    const res = resolutions[comp.termId];
    const isValidResolution =
      res !== undefined &&
      res.resolvedSummary.trim().length > 0 &&
      findAmbiguousPhrase(res.resolvedSummary) === null &&
      res.customerConfirmed &&
      res.technicianConfirmed &&
      res.originalCustomerPosition === comp.customerPosition &&
      res.originalTechnicianPosition === comp.technicianPosition;

    if (isValidResolution) {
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
