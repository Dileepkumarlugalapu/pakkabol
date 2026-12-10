import { compareNormalizedLabourClaims } from './claimNormalizer';
import { PartyCommitments, TermComparison } from './schema';

function formatList(items: string[]): string {
  return items.map((s) => s.replace(/_/g, ' ')).join(', ');
}

function compareRepairScope(c: PartyCommitments, t: PartyCommitments): TermComparison {
  const cItems = c.work.repairItems.value;
  const tItems = t.work.repairItems.value;

  if (c.work.repairItems.confidence === 'ambiguous' || t.work.repairItems.confidence === 'ambiguous') {
    return {
      termId: 'repair_scope',
      label: 'Repair Work Scope',
      critical: true,
      state: 'AMBIGUOUS',
      customerPosition: cItems.length ? formatList(cItems) : 'Unclear / vague scope',
      technicianPosition: tItems.length ? formatList(tItems) : 'Unclear / vague scope',
      customerSource: c.work.repairItems.sourcePhrase,
      technicianSource: t.work.repairItems.sourcePhrase,
      reason: 'Work scope contains vague language and cannot be treated as agreed.',
    };
  }

  // Conditional statements must not become unconditional commitments
  if (c.work.repairItems.confidence === 'conditional' || t.work.repairItems.confidence === 'conditional') {
    return {
      termId: 'repair_scope',
      label: 'Repair Work Scope',
      critical: true,
      state: 'UNCONFIRMED',
      customerPosition: cItems.length ? `${formatList(cItems)} (${c.work.repairItems.confidence})` : 'Not specified',
      technicianPosition: tItems.length ? `${formatList(tItems)} (${t.work.repairItems.confidence})` : 'Not specified',
      customerSource: c.work.repairItems.sourcePhrase,
      technicianSource: t.work.repairItems.sourcePhrase,
      reason: 'One party stated the repair scope conditionally; explicit confirmation is required.',
    };
  }

  const excludedOverlap = tItems.filter((item) => c.work.exclusions.value.includes(item));
  if (excludedOverlap.length > 0) {
    return {
      termId: 'repair_scope',
      label: 'Repair Work Scope',
      critical: true,
      state: 'CONFLICT',
      customerPosition: `Excludes ${formatList(excludedOverlap)}`,
      technicianPosition: `Proposes ${formatList(tItems)}`,
      customerSource: c.work.exclusions.sourcePhrase,
      technicianSource: t.work.repairItems.sourcePhrase,
      reason: `Technician proposed ${formatList(excludedOverlap)}, which customer excluded.`,
    };
  }

  if (cItems.length === 0 || tItems.length === 0) {
    return {
      termId: 'repair_scope',
      label: 'Repair Work Scope',
      critical: true,
      state: 'UNCONFIRMED',
      customerPosition: cItems.length ? formatList(cItems) : 'Not specified',
      technicianPosition: tItems.length ? formatList(tItems) : 'Not specified',
      customerSource: c.work.repairItems.sourcePhrase,
      technicianSource: t.work.repairItems.sourcePhrase,
      reason: 'One or both parties did not clearly specify the repair item.',
    };
  }

  const extraTechItems = tItems.filter((item) => !cItems.includes(item));
  const missingTechItems = cItems.filter((item) => !tItems.includes(item));

  if (extraTechItems.length > 0 || missingTechItems.length > 0) {
    return {
      termId: 'repair_scope',
      label: 'Repair Work Scope',
      critical: true,
      state: 'CONFLICT',
      customerPosition: formatList(cItems),
      technicianPosition: formatList(tItems),
      customerSource: c.work.repairItems.sourcePhrase,
      technicianSource: t.work.repairItems.sourcePhrase,
      reason: 'Customer and technician specified different repair items.',
    };
  }

  return {
    termId: 'repair_scope',
    label: 'Repair Work Scope',
    critical: true,
    state: 'AGREED',
    customerPosition: formatList(cItems),
    technicianPosition: formatList(tItems),
    customerSource: c.work.repairItems.sourcePhrase,
    technicianSource: t.work.repairItems.sourcePhrase,
    reason: 'Both parties named the same repair item(s).',
  };
}

function compareExclusions(c: PartyCommitments, t: PartyCommitments): TermComparison {
  if (c.work.exclusions.confidence === 'ambiguous' || t.work.exclusions.confidence === 'ambiguous') {
    return {
      termId: 'exclusions',
      label: 'Exclusions & Damage Restrictions',
      critical: true,
      state: 'AMBIGUOUS',
      customerPosition: c.work.exclusions.sourcePhrase ?? 'Unclear restriction',
      technicianPosition: t.work.exclusions.sourcePhrase ?? 'Unclear restriction',
      customerSource: c.work.exclusions.sourcePhrase,
      technicianSource: t.work.exclusions.sourcePhrase,
      reason: 'Exclusion or cutting restriction contains ambiguous language.',
    };
  }

  const cExcl = c.work.exclusions.value;
  const cAllowed = c.work.allowedActions.value;
  const tAllowed = t.work.allowedActions.value;
  const tExcl = t.work.exclusions.value;

  const conflicts = cExcl.filter(
    (item) =>
      tAllowed.includes(item) ||
      (item === 'general_cutting' && tAllowed.some((a) => a.includes('cutting'))) ||
      (item.includes('cutting') && tAllowed.includes('general_cutting'))
  );
  if (conflicts.length > 0) {
    return {
      termId: 'exclusions',
      label: 'Exclusions & Damage Restrictions',
      critical: true,
      state: 'CONFLICT',
      customerPosition: `Prohibited: ${formatList(cExcl)}`,
      technicianPosition: `May perform: ${formatList(conflicts)}`,
      customerSource: c.work.exclusions.sourcePhrase,
      technicianSource: t.work.allowedActions.sourcePhrase,
      reason: `Customer prohibited ${formatList(conflicts)}, but technician indicated it may be needed.`,
    };
  }

  if (cExcl.length > 0) {
    const allConfirmedByTech = cExcl.every((item) => tExcl.includes(item));
    if (allConfirmedByTech) {
      return {
        termId: 'exclusions',
        label: 'Exclusions & Damage Restrictions',
        critical: true,
        state: 'AGREED',
        customerPosition: `Prohibited: ${formatList(cExcl)}`,
        technicianPosition: `Confirmed no ${formatList(tExcl)}`,
        customerSource: c.work.exclusions.sourcePhrase,
        technicianSource: t.work.exclusions.sourcePhrase,
        reason: 'Technician explicitly confirmed the customer exclusions.',
      };
    }
    return {
      termId: 'exclusions',
      label: 'Exclusions & Damage Restrictions',
      critical: true,
      state: 'UNCONFIRMED',
      customerPosition: `Prohibited: ${formatList(cExcl)}`,
      technicianPosition: 'Did not address exclusion',
      customerSource: c.work.exclusions.sourcePhrase,
      technicianSource: null,
      reason: 'Customer stated an exclusion that technician has not yet confirmed.',
    };
  }

  if (tAllowed.length > 0 || cAllowed.length > 0) {
    return {
      termId: 'exclusions',
      label: 'Exclusions & Damage Restrictions',
      critical: true,
      state: 'UNCONFIRMED',
      customerPosition: cAllowed.length > 0 ? `May allow: ${formatList(cAllowed)}` : 'No restriction stated',
      technicianPosition: tAllowed.length > 0 ? `May perform: ${formatList(tAllowed)}` : 'Did not address invasive action',
      customerSource: c.work.allowedActions.sourcePhrase,
      technicianSource: t.work.allowedActions.sourcePhrase,
      reason: 'Invasive action mentioned conditionally and requires explicit confirmation by both sides.',
    };
  }

  return {
    termId: 'exclusions',
    label: 'Exclusions & Damage Restrictions',
    critical: true,
    state: 'UNCONFIRMED',
    customerPosition: 'No exclusions stated',
    technicianPosition: 'No invasive actions stated',
    customerSource: null,
    technicianSource: null,
    reason: 'Neither party explicitly confirmed exclusions or cutting boundaries; explicit confirmation is required.',
  };
}

function comparePriceBoundary(c: PartyCommitments, t: PartyCommitments): TermComparison {
  const cAmt = c.price.amount.value;
  const tAmt = t.price.amount.value;
  const cBasis = c.price.basis.value;
  const tBasis = t.price.basis.value;

  const cLabel = cAmt !== null ? `₹${cAmt}${c.price.isCap.value ? ' max' : ''} (${cBasis})` : 'Not specified';
  const tLabel = tAmt !== null ? `₹${tAmt}${t.price.isCap.value ? ' max' : ''} (${tBasis})` : 'Not specified';

  if (
    c.price.amount.confidence === 'ambiguous' ||
    t.price.amount.confidence === 'ambiguous' ||
    c.price.basis.confidence === 'ambiguous' ||
    t.price.basis.confidence === 'ambiguous'
  ) {
    return {
      termId: 'price_boundary',
      label: 'Price & Coverage Boundary',
      critical: true,
      state: 'AMBIGUOUS',
      customerPosition: cLabel,
      technicianPosition: tLabel,
      customerSource: c.price.amount.sourcePhrase,
      technicianSource: t.price.amount.sourcePhrase,
      reason: 'Price statement is vague or ambiguous.',
    };
  }

  if (cAmt === null || tAmt === null) {
    return {
      termId: 'price_boundary',
      label: 'Price & Coverage Boundary',
      critical: true,
      state: 'UNCONFIRMED',
      customerPosition: cLabel,
      technicianPosition: tLabel,
      customerSource: c.price.amount.sourcePhrase,
      technicianSource: t.price.amount.sourcePhrase,
      reason: 'One or both parties did not state a numeric price.',
    };
  }

  if (cAmt !== tAmt) {
    return {
      termId: 'price_boundary',
      label: 'Price & Coverage Boundary',
      critical: true,
      state: 'CONFLICT',
      customerPosition: cLabel,
      technicianPosition: tLabel,
      customerSource: c.price.amount.sourcePhrase,
      technicianSource: t.price.amount.sourcePhrase,
      reason: `Amounts differ: customer stated ₹${cAmt}, technician stated ₹${tAmt}.`,
    };
  }

  // Approximate/estimate prices must never silently become AGREED
  if (
    c.price.amount.confidence === 'conditional' ||
    t.price.amount.confidence === 'conditional' ||
    cBasis === 'estimate' ||
    tBasis === 'estimate'
  ) {
    const capVsEstimate = c.price.isCap.value !== t.price.isCap.value;
    return {
      termId: 'price_boundary',
      label: 'Price & Coverage Boundary',
      critical: true,
      state: capVsEstimate ? 'CONFLICT' : 'AMBIGUOUS',
      customerPosition: cLabel,
      technicianPosition: tLabel,
      customerSource: c.price.amount.sourcePhrase,
      technicianSource: t.price.amount.sourcePhrase,
      reason: capVsEstimate
        ? 'A strict price cap conflicts with an approximate/conditional estimate.'
        : 'Approximate or conditional price estimate requires a fixed agreed amount.',
    };
  }

  if (cBasis !== 'unknown' && tBasis !== 'unknown' && cBasis !== tBasis) {
    return {
      termId: 'price_boundary',
      label: 'Price & Coverage Boundary',
      critical: true,
      state: 'CONFLICT',
      customerPosition: cLabel,
      technicianPosition: tLabel,
      customerSource: c.price.basis.sourcePhrase ?? c.price.amount.sourcePhrase,
      technicianSource: t.price.basis.sourcePhrase ?? t.price.amount.sourcePhrase,
      reason: `Matching amount ₹${cAmt} has conflicting coverage (${cBasis} vs ${tBasis}).`,
    };
  }

  // A maximum cap vs a fixed price conflicts even when the coverage basis is unstated —
  // this check must run before the unknown-basis labour equivalence shortcut below.
  if (c.price.isCap.value !== t.price.isCap.value) {
    return {
      termId: 'price_boundary',
      label: 'Price & Coverage Boundary',
      critical: true,
      state: 'CONFLICT',
      customerPosition: cLabel,
      technicianPosition: tLabel,
      customerSource: c.price.isCap.sourcePhrase ?? c.price.amount.sourcePhrase,
      technicianSource: t.price.isCap.sourcePhrase ?? t.price.amount.sourcePhrase,
      reason: `One party stated a maximum cap while the other stated a fixed total for ₹${cAmt}.`,
    };
  }

  if (cBasis === 'unknown' || tBasis === 'unknown') {
    if (compareNormalizedLabourClaims(c, t) === 'equivalent') {
      return {
        termId: 'price_boundary',
        label: 'Price & Coverage Boundary',
        critical: true,
        state: 'AGREED',
        customerPosition: cLabel,
        technicianPosition: tLabel,
        customerSource: c.price.amount.sourcePhrase,
        technicianSource: t.price.amount.sourcePhrase,
        reason: `Both parties expressed equivalent labour-boundary commitments for ₹${cAmt}.`,
      };
    }
    return {
      termId: 'price_boundary',
      label: 'Price & Coverage Boundary',
      critical: true,
      state: 'UNCONFIRMED',
      customerPosition: cLabel,
      technicianPosition: tLabel,
      customerSource: c.price.amount.sourcePhrase,
      technicianSource: t.price.amount.sourcePhrase,
      reason: 'Amount matches, but coverage basis (total vs labour only) is not explicit on both sides.',
    };
  }

  return {
    termId: 'price_boundary',
    label: 'Price & Coverage Boundary',
    critical: true,
    state: 'AGREED',
    customerPosition: cLabel,
    technicianPosition: tLabel,
    customerSource: c.price.amount.sourcePhrase,
    technicianSource: t.price.amount.sourcePhrase,
    reason: `Both parties aligned on ₹${cAmt} (${cBasis}).`,
  };
}

function comparePartsCoverage(c: PartyCommitments, t: PartyCommitments): TermComparison {
  const cParts = c.price.partsIncluded.value;
  const tParts = t.price.partsIncluded.value;

  const fmt = (v: boolean | null) =>
    v === true ? 'Parts included' : v === false ? 'Parts extra / excluded' : 'Not stated';

  if (
    c.price.partsIncluded.confidence === 'ambiguous' ||
    t.price.partsIncluded.confidence === 'ambiguous'
  ) {
    return {
      termId: 'parts_coverage',
      label: 'Parts Inclusion',
      critical: true,
      state: 'AMBIGUOUS',
      customerPosition: fmt(cParts),
      technicianPosition: fmt(tParts),
      customerSource: c.price.partsIncluded.sourcePhrase,
      technicianSource: t.price.partsIncluded.sourcePhrase,
      reason: 'Parts coverage statement is ambiguous and must be clarified.',
    };
  }

  if (cParts !== null && tParts !== null) {
    if (cParts !== tParts) {
      return {
        termId: 'parts_coverage',
        label: 'Parts Inclusion',
        critical: true,
        state: 'CONFLICT',
        customerPosition: fmt(cParts),
        technicianPosition: fmt(tParts),
        customerSource: c.price.partsIncluded.sourcePhrase,
        technicianSource: t.price.partsIncluded.sourcePhrase,
        reason: 'Customer and technician disagree on whether parts are included in the quoted price.',
      };
    }
    const cEst = c.price.partsEstimate?.value ?? null;
    const tEst = t.price.partsEstimate?.value ?? null;
    // An estimate heard by only one side (e.g. "gas extra, about ₹1,500" against a plain
    // total) has not been mutually confirmed — never count it as agreement.
    if ((cEst !== null) !== (tEst !== null)) {
      return {
        termId: 'parts_coverage',
        label: 'Parts Inclusion',
        critical: true,
        state: 'UNCONFIRMED',
        customerPosition: cEst !== null ? `${fmt(cParts)} (est. ₹${cEst})` : fmt(cParts),
        technicianPosition: tEst !== null ? `${fmt(tParts)} (est. ₹${tEst})` : fmt(tParts),
        customerSource: c.price.partsEstimate?.sourcePhrase ?? c.price.partsIncluded.sourcePhrase,
        technicianSource: t.price.partsEstimate?.sourcePhrase ?? t.price.partsIncluded.sourcePhrase,
        reason: 'A parts estimate was stated by only one party and is not confirmed by both.',
      };
    }
    if (
      cEst !== null &&
      tEst !== null &&
      (c.price.partsEstimate?.confidence === 'ambiguous' ||
        t.price.partsEstimate?.confidence === 'ambiguous')
    ) {
      return {
        termId: 'parts_coverage',
        label: 'Parts Inclusion',
        critical: true,
        state: 'AMBIGUOUS',
        customerPosition: `${fmt(cParts)} (est. ₹${cEst})`,
        technicianPosition: `${fmt(tParts)} (est. ₹${tEst})`,
        customerSource: c.price.partsEstimate?.sourcePhrase ?? c.price.partsIncluded.sourcePhrase,
        technicianSource: t.price.partsEstimate?.sourcePhrase ?? t.price.partsIncluded.sourcePhrase,
        reason: 'Parts estimate is vague or ambiguous.',
      };
    }
    if (cEst !== null && tEst !== null && cEst !== tEst) {
      return {
        termId: 'parts_coverage',
        label: 'Parts Inclusion',
        critical: true,
        state: 'CONFLICT',
        customerPosition: `${fmt(cParts)} (est. ₹${cEst})`,
        technicianPosition: `${fmt(tParts)} (est. ₹${tEst})`,
        customerSource: c.price.partsEstimate?.sourcePhrase ?? c.price.partsIncluded.sourcePhrase,
        technicianSource: t.price.partsEstimate?.sourcePhrase ?? t.price.partsIncluded.sourcePhrase,
        reason: `Parts estimates differ: customer ₹${cEst}, technician ₹${tEst}.`,
      };
    }
    return {
      termId: 'parts_coverage',
      label: 'Parts Inclusion',
      critical: true,
      state: 'AGREED',
      customerPosition: fmt(cParts),
      technicianPosition: fmt(tParts),
      customerSource: c.price.partsIncluded.sourcePhrase,
      technicianSource: t.price.partsIncluded.sourcePhrase,
      reason: 'Both parties agree on parts coverage.',
    };
  }

  return {
    termId: 'parts_coverage',
    label: 'Parts Inclusion',
    critical: true,
    state: 'UNCONFIRMED',
    customerPosition: fmt(cParts),
    technicianPosition: fmt(tParts),
    customerSource: c.price.partsIncluded.sourcePhrase,
    technicianSource: t.price.partsIncluded.sourcePhrase,
    reason: 'Parts inclusion is not explicitly confirmed by both parties.',
  };
}

function compareExtraWork(c: PartyCommitments, t: PartyCommitments): TermComparison {
  const cPrior = c.extraWork.priorApprovalRequired.value;
  const tUnilateral = t.extraWork.unilateralExtraWork.value;
  const tPrior = t.extraWork.priorApprovalRequired.value;

  if (
    c.extraWork.priorApprovalRequired.confidence === 'ambiguous' ||
    t.extraWork.priorApprovalRequired.confidence === 'ambiguous' ||
    t.extraWork.unilateralExtraWork.confidence === 'ambiguous'
  ) {
    return {
      termId: 'extra_work_auth',
      label: 'Extra-Work Authorization',
      critical: true,
      state: 'AMBIGUOUS',
      customerPosition: cPrior === true ? 'Prior approval required' : 'Not stated',
      technicianPosition:
        tPrior === true
          ? 'Will ask prior approval'
          : tUnilateral === true
            ? 'May do extra work if needed'
            : 'Not stated',
      customerSource: c.extraWork.priorApprovalRequired.sourcePhrase,
      technicianSource:
        t.extraWork.unilateralExtraWork.sourcePhrase ?? t.extraWork.priorApprovalRequired.sourcePhrase,
      reason: 'Extra-work authorization statement is ambiguous.',
    };
  }

  const cPos = cPrior === true ? 'Prior approval required' : 'Not stated';
  const tPos =
    tPrior === true
      ? 'Will ask prior approval'
      : tUnilateral === true
        ? 'May do extra work if needed'
        : 'Not stated';

  if (cPrior === true && tUnilateral === true) {
    return {
      termId: 'extra_work_auth',
      label: 'Extra-Work Authorization',
      critical: true,
      state: 'CONFLICT',
      customerPosition: cPos,
      technicianPosition: tPos,
      customerSource: c.extraWork.priorApprovalRequired.sourcePhrase,
      technicianSource: t.extraWork.unilateralExtraWork.sourcePhrase,
      reason: 'Customer requires prior approval for extra work, while technician plans to proceed without it.',
    };
  }

  if (cPrior === true && tPrior === true) {
    return {
      termId: 'extra_work_auth',
      label: 'Extra-Work Authorization',
      critical: true,
      state: 'AGREED',
      customerPosition: cPos,
      technicianPosition: tPos,
      customerSource: c.extraWork.priorApprovalRequired.sourcePhrase,
      technicianSource: t.extraWork.priorApprovalRequired.sourcePhrase,
      reason: 'Both parties agree extra work requires prior customer approval.',
    };
  }

  if (cPrior === true || tUnilateral === true || tPrior === true) {
    return {
      termId: 'extra_work_auth',
      label: 'Extra-Work Authorization',
      critical: true,
      state: 'UNCONFIRMED',
      customerPosition: cPos,
      technicianPosition: tPos,
      customerSource: c.extraWork.priorApprovalRequired.sourcePhrase,
      technicianSource: t.extraWork.unilateralExtraWork.sourcePhrase ?? t.extraWork.priorApprovalRequired.sourcePhrase,
      reason: 'Extra-work authorization rule is only stated by one side.',
    };
  }

  return {
    termId: 'extra_work_auth',
    label: 'Extra-Work Authorization',
    critical: true,
    state: 'UNCONFIRMED',
    customerPosition: cPos,
    technicianPosition: tPos,
    customerSource: null,
    technicianSource: null,
    reason: 'Neither party has confirmed the rule for extra work.',
  };
}

export function compareCommitments(
  customer: PartyCommitments,
  technician: PartyCommitments
): TermComparison[] {
  return [
    compareRepairScope(customer, technician),
    compareExclusions(customer, technician),
    comparePriceBoundary(customer, technician),
    comparePartsCoverage(customer, technician),
    compareExtraWork(customer, technician),
  ];
}
