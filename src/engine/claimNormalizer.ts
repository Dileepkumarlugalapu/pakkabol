import { PartyCommitments } from './schema';

export type ClaimRelation =
  | 'equivalent'
  | 'compatible_incomplete'
  | 'contradictory'
  | 'ambiguous';

export interface NormalizedLabourClaim {
  labourAmount: number | null;
  labourIncludedInBoundary: boolean | null;
  additionalLabourChargeAllowed: boolean | null;
}

export function extractNormalizedLabourClaim(
  commitments: PartyCommitments
): NormalizedLabourClaim {
  const raw = commitments.rawTranscript.toLowerCase();
  const amt = commitments.price.amount.value;

  const explicitlyExtraLabourSeparately =
    /\b(?:extra|additional)\s+labour\s+(?:charged\s+)?separately\b|\blabour\s+(?:charged\s+)?separately\b/i.test(
      raw
    );
  const explicitlyNoExtraLabour =
    /\bno\s+(?:additional|extra)\s+labour(?:\s+charge)?\b|\bwon't\s+charge\s+labour\s+again\b/i.test(
      raw
    );
  const explicitlyIncludesLabour =
    /\bincluding\s+labour\b|\blabour\s+included\b/i.test(raw);
  const isLabourOnly = commitments.price.basis.value === 'labour_only';

  // Self-contradictory labour statement (e.g. "including labour" AND "extra labour charged separately")
  if (explicitlyExtraLabourSeparately && (explicitlyIncludesLabour || explicitlyNoExtraLabour || commitments.price.basis.value === 'total')) {
    return {
      labourAmount: amt,
      labourIncludedInBoundary: null,
      additionalLabourChargeAllowed: true,
    };
  }

  if (amt !== null && (explicitlyIncludesLabour || explicitlyNoExtraLabour)) {
    return {
      labourAmount: amt,
      labourIncludedInBoundary: true,
      additionalLabourChargeAllowed: false,
    };
  }

  if (amt !== null && isLabourOnly) {
    return {
      labourAmount: amt,
      labourIncludedInBoundary: true,
      additionalLabourChargeAllowed: false,
    };
  }

  if (amt !== null && commitments.price.basis.value === 'total') {
    return {
      labourAmount: amt,
      labourIncludedInBoundary: true,
      additionalLabourChargeAllowed: false,
    };
  }

  return {
    labourAmount: amt,
    labourIncludedInBoundary: null,
    additionalLabourChargeAllowed: null,
  };
}

export function compareNormalizedLabourClaims(
  c: PartyCommitments,
  t: PartyCommitments
): ClaimRelation {
  if (
    c.price.amount.confidence === 'ambiguous' ||
    t.price.amount.confidence === 'ambiguous'
  ) {
    return 'ambiguous';
  }

  const nc = extractNormalizedLabourClaim(c);
  const nt = extractNormalizedLabourClaim(t);

  if (nc.labourAmount === null || nt.labourAmount === null) {
    return 'compatible_incomplete';
  }

  if (nc.labourAmount !== nt.labourAmount) {
    return 'contradictory';
  }

  // If one is labour_only (parts extra) and the other is total (parts included), they contradict on coverage
  if (
    c.price.basis.value !== 'unknown' &&
    t.price.basis.value !== 'unknown' &&
    c.price.basis.value !== t.price.basis.value
  ) {
    // Unless both normalized to equivalent labour-boundary claims and neither contradicts on parts
    const cParts = c.price.partsIncluded.value;
    const tParts = t.price.partsIncluded.value;
    if (cParts !== null && tParts !== null && cParts !== tParts) {
      return 'contradictory';
    }
    const cNoExtraLabour =
      /\bincluding\s+labour\b|\bno\s+(?:additional|extra)\s+labour\b/i.test(
        c.rawTranscript
      );
    const tNoExtraLabour =
      /\bincluding\s+labour\b|\bno\s+(?:additional|extra)\s+labour\b|\blabour\s+is\b/i.test(
        t.rawTranscript
      );
    if (
      cNoExtraLabour &&
      tNoExtraLabour &&
      nc.labourIncludedInBoundary === nt.labourIncludedInBoundary &&
      nc.additionalLabourChargeAllowed === nt.additionalLabourChargeAllowed
    ) {
      return 'equivalent';
    }
    return 'contradictory';
  }

  if (
    nc.labourIncludedInBoundary === true &&
    nt.labourIncludedInBoundary === true &&
    nc.additionalLabourChargeAllowed === false &&
    nt.additionalLabourChargeAllowed === false &&
    (c.price.basis.value !== 'unknown' ||
      /\bincluding\s+labour\b|\bno\s+(?:additional|extra)\s+labour\b/i.test(
        c.rawTranscript
      )) &&
    (t.price.basis.value !== 'unknown' ||
      /\bincluding\s+labour\b|\bno\s+(?:additional|extra)\s+labour\b/i.test(
        t.rawTranscript
      ))
  ) {
    return 'equivalent';
  }

  return 'compatible_incomplete';
}
