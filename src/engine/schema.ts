import { AuditTrailEntry } from './revisionPass';

export type Party = 'customer' | 'technician';

export type ComparisonState = 'AGREED' | 'CONFLICT' | 'UNCONFIRMED' | 'AMBIGUOUS';

export type GateStatus =
  | 'VERIFIED'
  | 'BLOCKED'
  | 'INCOMPLETE'
  | 'NEEDS_CLARIFICATION';

export type FieldConfidence = 'explicit' | 'conditional' | 'ambiguous' | 'missing';

export interface ExtractedField<T> {
  value: T;
  confidence: FieldConfidence;
  sourcePhrase: string | null;
}

export type PriceBasis = 'total' | 'labour_only' | 'estimate' | 'unknown';

export interface PartyCommitments {
  party: Party;
  rawTranscript: string;
  work: {
    repairItems: ExtractedField<string[]>;
    exclusions: ExtractedField<string[]>;
    allowedActions: ExtractedField<string[]>;
  };
  price: {
    amount: ExtractedField<number | null>;
    basis: ExtractedField<PriceBasis>;
    partsIncluded: ExtractedField<boolean | null>;
    partsEstimate?: ExtractedField<number | null>;
    /** Per-item amounts mentioned in clauses naming specific repair targets (joint clauses group targets). */
    itemPrices?: Array<{
      targets: string[];
      amount: number;
      basis: PriceBasis;
      sourcePhrase: string;
    }>;
    isCap: ExtractedField<boolean>;
  };
  extraWork: {
    priorApprovalRequired: ExtractedField<boolean | null>;
    unilateralExtraWork: ExtractedField<boolean | null>;
  };
  revokedAmounts?: number[];
  auditTrail?: AuditTrailEntry[];
}

export type TermId =
  | 'repair_scope'
  | 'exclusions'
  | 'price_boundary'
  | 'parts_coverage'
  | 'extra_work_auth';

export interface TermComparison {
  termId: TermId;
  label: string;
  critical: boolean;
  state: ComparisonState;
  customerPosition: string;
  technicianPosition: string;
  customerSource: string | null;
  technicianSource: string | null;
  reason: string;
}

export interface PartyConfirmation {
  customerConfirmed: boolean;
  technicianConfirmed: boolean;
  customerConfirmedAt?: string | null;
  technicianConfirmedAt?: string | null;
  transcriptHashAtConfirmation: string | null;
}

export interface ResolutionRecord {
  termId: TermId;
  resolvedSummary: string;
  originalCustomerPosition: string;
  originalTechnicianPosition: string;
  resolvedByTranscript: string;
  customerConfirmed: boolean;
  technicianConfirmed: boolean;
  summaryHash?: string;
}

export interface GateResult {
  status: GateStatus;
  canIssueVerifiedCard: boolean;
  reasons: string[];
  blockingTerms: TermId[];
  incompleteTerms: TermId[];
  ambiguousTerms: TermId[];
}

export interface InterventionPrompt {
  termId: TermId;
  customerSummary: string;
  technicianSummary: string;
  question: string;
}
