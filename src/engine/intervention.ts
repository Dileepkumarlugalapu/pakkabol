import { InterventionPrompt, ResolutionRecord, TermComparison, TermId } from './schema';

const PRIORITY_ORDER: TermId[] = [
  'price_boundary',
  'parts_coverage',
  'exclusions',
  'extra_work_auth',
  'repair_scope',
];

export function buildNeutralQuestion(comp: TermComparison): string {
  switch (comp.termId) {
    case 'price_boundary':
      return `The customer stated ${comp.customerPosition}, while the technician stated ${comp.technicianPosition}. What is the agreed amount and does it cover total cost or labour only?`;
    case 'parts_coverage':
      return `The customer expects ${comp.customerPosition.toLowerCase()}, while the technician stated ${comp.technicianPosition.toLowerCase()}. Are replacement parts included in the agreed price or billed separately?`;
    case 'exclusions':
      return `The customer noted ${comp.customerPosition.toLowerCase()}, while the technician noted ${comp.technicianPosition.toLowerCase()}. Do both parties agree not to cut or alter restricted surfaces without separate approval?`;
    case 'extra_work_auth':
      return `The customer expects prior approval for extra work, while the technician's statement leaves extra-work permission open. Should any extra work require customer approval before starting?`;
    case 'repair_scope':
      return `The customer requested ${comp.customerPosition}, while the technician described ${comp.technicianPosition}. Which exact repair items are agreed for this job?`;
  }
}

export function selectNextIntervention(
  comparisons: TermComparison[],
  resolutions: Partial<Record<TermId, ResolutionRecord>>,
  isResolutionValid?: (
    comp: TermComparison,
    res: ResolutionRecord | undefined
  ) => boolean
): InterventionPrompt | null {
  const unresolved = comparisons.filter((c) => {
    const res = resolutions[c.termId];
    // Round-3 fix: a resolution that fails gate validation (stale positions,
    // cross-term contradiction, session restore) must resurface as the next
    // intervention instead of silently trapping the user in BLOCKED.
    const resolved = isResolutionValid
      ? isResolutionValid(c, res)
      : Boolean(res && res.customerConfirmed && res.technicianConfirmed);
    return !resolved && c.state !== 'AGREED';
  });

  if (unresolved.length === 0) {
    return null;
  }

  // Prioritize CONFLICT -> AMBIGUOUS -> UNCONFIRMED, then PRIORITY_ORDER
  const stateRank = (s: TermComparison['state']) =>
    s === 'CONFLICT' ? 0 : s === 'AMBIGUOUS' ? 1 : 2;

  unresolved.sort((a, b) => {
    const sr = stateRank(a.state) - stateRank(b.state);
    if (sr !== 0) return sr;
    return PRIORITY_ORDER.indexOf(a.termId) - PRIORITY_ORDER.indexOf(b.termId);
  });

  const target = unresolved[0];
  return {
    termId: target.termId,
    customerSummary: target.customerPosition,
    technicianSummary: target.technicianPosition,
    question: buildNeutralQuestion(target),
  };
}
