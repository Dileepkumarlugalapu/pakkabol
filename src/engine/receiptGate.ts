import { extractCommitments, findAmbiguousPhrase } from './extractor';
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

function fnv1aHash(payload: string): string {
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function computeResolutionHash(res: {
  termId: TermId;
  resolvedSummary: string;
  originalCustomerPosition: string;
  originalTechnicianPosition: string;
}): string {
  return fnv1aHash(
    JSON.stringify({
      id: res.termId,
      s: res.resolvedSummary.trim(),
      oc: res.originalCustomerPosition,
      ot: res.originalTechnicianPosition,
    })
  );
}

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
        sh: resolutions[k].summaryHash ?? null,
      })),
  });
  return fnv1aHash(payload);
}

export function isResolutionValidForComparison(
  comp: TermComparison,
  res: ResolutionRecord | undefined,
  allResolutions?: Partial<Record<TermId, ResolutionRecord>>
): boolean {
  if (!res) return false;
  const summary = res.resolvedSummary.trim();
  const transcript = res.resolvedByTranscript.trim();
  if (!summary || !transcript) return false;
  if (findAmbiguousPhrase(summary) !== null) return false;
  if (!res.customerConfirmed || !res.technicianConfirmed) return false;
  if (res.originalCustomerPosition !== comp.customerPosition) return false;
  if (res.originalTechnicianPosition !== comp.technicianPosition) return false;
  if (!res.summaryHash || res.summaryHash !== computeResolutionHash(res)) {
    return false;
  }

  // Re-run commitment extractor on resolvedSummary to verify it genuinely resolves the term
  const extracted = extractCommitments('customer', summary);

  switch (comp.termId) {
    case 'price_boundary': {
      if (extracted.price.amount.value === null || extracted.price.amount.confidence !== 'explicit') {
        return false;
      }
      // resolvedByTranscript must independently ground the same numeric amount (no fabricated transcripts)
      const transcriptExtracted = extractCommitments('customer', transcript);
      if (transcriptExtracted.price.amount.value !== extracted.price.amount.value) {
        return false;
      }
      // Cross-check against parts_coverage resolution if present
      const partsRes = allResolutions?.parts_coverage;
      if (partsRes && extracted.price.partsIncluded.value !== null) {
        const partsExtracted = extractCommitments('customer', partsRes.resolvedSummary);
        if (
          partsExtracted.price.partsIncluded.value !== null &&
          partsExtracted.price.partsIncluded.value !== extracted.price.partsIncluded.value
        ) {
          return false;
        }
      }
      return true;
    }
    case 'parts_coverage':
      return extracted.price.partsIncluded.value !== null;
    case 'exclusions':
      return (
        extracted.work.exclusions.value.length > 0 ||
        extracted.work.allowedActions.value.length > 0 ||
        /\bno\s+exclusions?\b/i.test(summary)
      );
    case 'extra_work_auth':
      return extracted.extraWork.priorApprovalRequired.value !== null;
    case 'repair_scope':
      return (
        extracted.work.repairItems.value.length > 0 &&
        extracted.work.repairItems.confidence === 'explicit'
      );
  }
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
    if (isResolutionValidForComparison(comp, res, resolutions)) {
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

  // Cross-check resolved/agreed parts_coverage against resolved/agreed price_boundary
  const priceComp = comparisons.find((c) => c.termId === 'price_boundary');
  const partsComp = comparisons.find((c) => c.termId === 'parts_coverage');
  if (priceComp && partsComp) {
    const priceRes = resolutions.price_boundary;
    const partsRes = resolutions.parts_coverage;
    const priceText =
      priceRes && isResolutionValidForComparison(priceComp, priceRes, resolutions)
        ? priceRes.resolvedSummary
        : priceComp.state === 'AGREED'
          ? `${priceComp.customerSource ?? ''} ${priceComp.technicianSource ?? ''}`
          : '';
    const partsText =
      partsRes && isResolutionValidForComparison(partsComp, partsRes, resolutions)
        ? partsRes.resolvedSummary
        : partsComp.state === 'AGREED'
          ? `${partsComp.customerSource ?? ''} ${partsComp.technicianSource ?? ''}`
          : '';
    if (priceText.trim() && partsText.trim()) {
      const pExtracted = extractCommitments('customer', priceText).price.partsIncluded.value;
      const cExtracted = extractCommitments('customer', partsText).price.partsIncluded.value;
      if (pExtracted !== null && cExtracted !== null && pExtracted !== cExtracted) {
        blockingTerms.push('parts_coverage');
        reasons.push(
          'Parts Inclusion contradicts the agreed Price & Coverage Boundary.'
        );
      }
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

  const cAt = confirmation.customerConfirmedAt?.trim() ?? '';
  const tAt = confirmation.technicianConfirmedAt?.trim() ?? '';
  const cTime = Date.parse(cAt);
  const tTime = Date.parse(tAt);
  const hasDistinctSequentialConfirmation =
    cAt.length > 0 &&
    tAt.length > 0 &&
    cAt !== tAt &&
    !Number.isNaN(cTime) &&
    !Number.isNaN(tTime) &&
    tTime >= cTime;

  if (
    !confirmation.customerConfirmed ||
    !confirmation.technicianConfirmed ||
    !hasDistinctSequentialConfirmation ||
    confirmation.transcriptHashAtConfirmation !== currentHash
  ) {
    reasons.push(
      'Both parties must sequentially confirm the current terms (Customer first, then Technician).'
    );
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
