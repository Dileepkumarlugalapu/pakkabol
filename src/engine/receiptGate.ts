import { compareCommitments } from './comparator';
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

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/**
 * Synchronous SHA-256 (FIPS 180-4). Replaces the previous 32-bit FNV-1a session
 * hash, whose small space allowed second-preimage collisions that could keep
 * stale consent alive after a transcript edit.
 */
export function sha256Bytes(bytes: Uint8Array): string {
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
  const buffer = new Uint8Array(paddedLength);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;
  const view = new DataView(buffer.buffer);
  view.setUint32(paddedLength - 4, bitLength >>> 0);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 4294967296));

  let H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let block = 0; block < paddedLength; block += 64) {
    for (let t = 0; t < 16; t += 1) w[t] = view.getUint32(block + t * 4);
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H = [
      (H[0] + a) >>> 0, (H[1] + b) >>> 0, (H[2] + c) >>> 0, (H[3] + d) >>> 0,
      (H[4] + e) >>> 0, (H[5] + f) >>> 0, (H[6] + g) >>> 0, (H[7] + h) >>> 0,
    ];
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

export function sha256Hex(message: string): string {
  return sha256Bytes(new TextEncoder().encode(message));
}

function fnv1aHash(payload: string): string {
  return sha256Hex(payload);
}

/**
 * A parts sentence whose amount is the overall price boundary ("within ₹1,800 maximum
 * total") must match the price amount. An estimate sentence ("estimated ₹1,500" gas/labour
 * addon) legitimately differs from the headline price and is exempt.
 */
function isBoundaryAmountSentence(text: string): boolean {
  return (
    /within\s+₹|maximum\s+total|total\s+including/i.test(text) && !/estimat/i.test(text)
  );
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
      // Cross-check against parts_coverage resolution if present: boolean AND amount must agree
      const partsRes = allResolutions?.parts_coverage;
      if (partsRes) {
        const partsExtracted = extractCommitments('customer', partsRes.resolvedSummary);
        if (
          partsExtracted.price.partsIncluded.value !== null &&
          extracted.price.partsIncluded.value !== null &&
          partsExtracted.price.partsIncluded.value !== extracted.price.partsIncluded.value
        ) {
          return false;
        }
        const partsAmount = partsExtracted.price.amount.value;
        if (
          partsAmount !== null &&
          partsAmount !== extracted.price.amount.value &&
          isBoundaryAmountSentence(partsRes.resolvedSummary)
        ) {
          return false;
        }
      }
      return true;
    }
    case 'parts_coverage': {
      if (
        extracted.price.partsIncluded.value === null ||
        extracted.price.partsIncluded.confidence !== 'explicit'
      ) {
        return false;
      }
      // Symmetric cross-check against the price resolution: same included-flag, same amount
      const priceRes = allResolutions?.price_boundary;
      if (priceRes) {
        const priceExtracted = extractCommitments('customer', priceRes.resolvedSummary);
        if (
          priceExtracted.price.partsIncluded.value !== null &&
          priceExtracted.price.partsIncluded.value !== extracted.price.partsIncluded.value
        ) {
          return false;
        }
        const priceAmount = priceExtracted.price.amount.value;
        if (
          priceAmount !== null &&
          extracted.price.amount.value !== null &&
          priceAmount !== extracted.price.amount.value &&
          isBoundaryAmountSentence(res.resolvedSummary)
        ) {
          return false;
        }
      }
      return true;
    }
    case 'exclusions': {
      // A conditional "may be needed" restatement must not override the other party's prohibition.
      const explicitExclusion =
        extracted.work.exclusions.value.length > 0 &&
        extracted.work.exclusions.confidence === 'explicit';
      const explicitAllowed =
        extracted.work.allowedActions.value.length > 0 &&
        extracted.work.allowedActions.confidence === 'explicit';
      return explicitExclusion || explicitAllowed || /\bno\s+exclusions?\b/i.test(summary);
    }
    case 'extra_work_auth':
      return (
        extracted.extraWork.priorApprovalRequired.value !== null &&
        extracted.extraWork.priorApprovalRequired.confidence === 'explicit'
      );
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
    comparisons: _suppliedComparisons,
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

  // Structurally invalid caller input (unknown term/state, non-critical, duplicates)
  // is default-denied outright; well-formed but lying comparisons are ignored below
  // in favour of recomputation from the transcripts.
  if (_suppliedComparisons.length > 0) {
    const seenIds = new Set<string>();
    for (const comp of _suppliedComparisons) {
      if (
        !REQUIRED_TERM_IDS.includes(comp.termId) ||
        !comp.critical ||
        !VALID_STATES.has(comp.state) ||
        seenIds.has(comp.termId)
      ) {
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
      seenIds.add(comp.termId);
    }
  }

  // Never trust caller-supplied comparisons: recompute from the transcripts so a
  // tampered all-AGREED array cannot force VERIFIED.
  const comparisons = compareCommitments(
    extractCommitments('customer', customerTranscript),
    extractCommitments('technician', technicianTranscript)
  );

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
      const pPrice = extractCommitments('customer', priceText).price;
      const cPrice = extractCommitments('customer', partsText).price;
      const pExtracted = pPrice.partsIncluded.value;
      const cExtracted = cPrice.partsIncluded.value;
      if (pExtracted !== null && cExtracted !== null && pExtracted !== cExtracted) {
        blockingTerms.push('parts_coverage');
        reasons.push(
          'Parts Inclusion contradicts the agreed Price & Coverage Boundary.'
        );
      } else if (
        priceRes &&
        partsRes &&
        pPrice.amount.value !== null &&
        cPrice.amount.value !== null &&
        pPrice.amount.value !== cPrice.amount.value &&
        isBoundaryAmountSentence(partsRes.resolvedSummary)
      ) {
        blockingTerms.push('parts_coverage');
        reasons.push(
          'Parts Inclusion amount contradicts the agreed Price & Coverage Boundary amount.'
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
