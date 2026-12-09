import {
  computeResolutionHash,
  isResolutionValidForComparison,
} from './receiptGate';
import { ResolutionRecord, TermComparison, TermId } from './schema';

export interface ResolutionBuilderInput {
  amount?: number | null;
  basis?: 'total' | 'labour_only';
  isCap?: boolean;
  partsIncluded?: boolean | null;
  partsEstimate?: number | null;
  priorApproval?: boolean;
  freeText?: string;
}

function inr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

/**
 * Builds one canonical, gate-parseable resolution sentence per term from
 * structured doorstep inputs — so a spoken/tapped agreement can never be
 * rejected merely because of free-text phrasing.
 */
export function buildResolutionSentence(
  termId: TermId,
  input: ResolutionBuilderInput
): string {
  switch (termId) {
    case 'price_boundary': {
      const amt = input.amount ?? null;
      if (amt === null) return input.freeText?.trim() ?? '';
      const cap = input.isCap ? ' maximum' : '';
      return input.basis === 'labour_only'
        ? `${inr(amt)}${cap} labour only, parts extra`
        : `${inr(amt)}${cap} total including parts`;
    }
    case 'parts_coverage': {
      if (input.partsIncluded === false) {
        return input.partsEstimate
          ? `Parts are extra and billed separately, estimated ${inr(input.partsEstimate)}`
          : 'Parts are extra and billed separately';
      }
      if (input.amount) {
        return `Parts included within ${inr(input.amount)}${input.isCap ? ' maximum' : ''} total`;
      }
      return 'Parts included in the agreed price';
    }
    case 'extra_work_auth':
      return input.priorApproval === false
        ? 'No prior approval needed for extra work'
        : 'Prior customer approval required for any extra work';
    case 'exclusions':
    case 'repair_scope':
      return input.freeText?.trim() ?? '';
  }
}

/** Simulates gate validation for a candidate sentence without mutating session state. */
export function previewResolutionValidity(
  comp: TermComparison,
  sentence: string,
  allResolutions: Partial<Record<TermId, ResolutionRecord>> = {}
): boolean {
  const summary = sentence.trim();
  if (!summary) return false;
  const record: ResolutionRecord = {
    termId: comp.termId,
    resolvedSummary: summary,
    originalCustomerPosition: comp.customerPosition,
    originalTechnicianPosition: comp.technicianPosition,
    resolvedByTranscript: summary,
    customerConfirmed: true,
    technicianConfirmed: true,
    summaryHash: computeResolutionHash({
      termId: comp.termId,
      resolvedSummary: summary,
      originalCustomerPosition: comp.customerPosition,
      originalTechnicianPosition: comp.technicianPosition,
    }),
  };
  return isResolutionValidForComparison(comp, record, allResolutions);
}
