import { Party } from './schema';

export type LedgerEventKind =
  | 'agreed'
  | 'payment-claimed'
  | 'payment-acknowledged'
  | 'payment-verified'
  | 'payment-disputed'
  | 'refund'
  | 'reversal';

export type PaymentPurpose = 'advance' | 'partial' | 'additional' | 'final';

export interface LedgerEvent {
  /** Immutable event identity (uuid). Status events reference the payment root via refId. */
  id: string;
  jobId: string;
  atIso: string;
  kind: LedgerEventKind;
  /** Always > 0; direction is determined by kind (refund/reversal subtract). */
  amount: number;
  /** For payment roots: advance / partial / additional / final. */
  purpose?: PaymentPurpose;
  /** Set on status events (acknowledged/verified/disputed/reversal): the payment root id. */
  refId?: string;
  /** Agreed events only: what the amount covers. */
  basis?: 'total' | 'labour_only' | 'estimate';
  /** Who reported this event (claimant for payments, actor otherwise). */
  recordedBy: Party;
  /** Scope item tag this amount applies to (optional; job-level when absent). */
  scopeItem?: string;
  note?: string;
  /** Independent proof reference for verified payments (e.g. UPI txn id, receipt segment). */
  proofRef?: string;
}

export type PaymentStatus = 'claimed' | 'acknowledged' | 'verified' | 'disputed' | 'reversed';

export interface DerivedPayment {
  root: LedgerEvent;
  status: PaymentStatus;
  /** Signed contribution to paid-confirmed totals (+amount, −amount for refunds). */
  countedAmount: number;
}

export interface LedgerSummary {
  /** Latest agreed event amount (amendments append; history preserved). */
  agreedTotal: number | null;
  agreedBasis: string | null;
  paidConfirmed: number;
  paidClaimedOnly: number;
  disputedTotal: number;
  refundedTotal: number;
  remaining: number | null;
  payments: DerivedPayment[];
}

export type LedgerValidation =
  | { ok: true }
  | { ok: false; reason: string };

function isPaymentRoot(e: LedgerEvent): boolean {
  return e.kind === 'payment-claimed' || e.kind === 'refund';
}

/** Derives the effective status of every payment root from the append-only event stream. */
export function derivePayments(events: LedgerEvent[]): DerivedPayment[] {
  const roots = events.filter(isPaymentRoot);
  return roots.map((root) => {
    let status: PaymentStatus = 'claimed';
    for (const e of events) {
      if (e.refId !== root.id) continue;
      if (e.kind === 'payment-acknowledged') status = 'acknowledged';
      else if (e.kind === 'payment-verified') status = 'verified';
      else if (e.kind === 'payment-disputed') status = 'disputed';
      else if (e.kind === 'reversal') status = 'reversed';
    }
    const direction = root.kind === 'refund' ? -1 : 1;
    const counted =
      status === 'acknowledged' || status === 'verified' ? direction * root.amount : 0;
    return { root, status, countedAmount: counted };
  });
}

/**
 * Computes balances purely from events. Claimed-but-unacknowledged money is never
 * counted as paid; disputed money is counted in neither paid nor remaining forgiven —
 * it stays visible as disputed until a later status event resolves it.
 */
export function computeLedgerSummary(events: LedgerEvent[]): LedgerSummary {
  const agreedEvents = events.filter((e) => e.kind === 'agreed');
  const latestAgreed = agreedEvents[agreedEvents.length - 1] ?? null;
  const payments = derivePayments(events);
  const paidConfirmed = payments.reduce((sum, p) => sum + p.countedAmount, 0);
  const paidClaimedOnly = payments
    .filter((p) => p.status === 'claimed')
    .reduce((sum, p) => sum + p.root.amount, 0);
  const disputedTotal = payments
    .filter((p) => p.status === 'disputed')
    .reduce((sum, p) => sum + p.root.amount, 0);
  const refundedTotal = payments
    .filter((p) => p.root.kind === 'refund' && (p.status === 'acknowledged' || p.status === 'verified'))
    .reduce((sum, p) => sum + p.root.amount, 0);
  const agreedTotal = latestAgreed ? latestAgreed.amount : null;
  return {
    agreedTotal,
    agreedBasis: latestAgreed?.basis ?? latestAgreed?.note ?? null,
    paidConfirmed,
    paidClaimedOnly,
    disputedTotal,
    refundedTotal,
    remaining: agreedTotal !== null ? agreedTotal - paidConfirmed : null,
    payments,
  };
}

/**
 * Validates a candidate event against the existing stream. Append-only invariants:
 * amounts positive, status transitions legal, references resolvable, no duplicates.
 */
export function validateLedgerEvent(
  existing: LedgerEvent[],
  candidate: LedgerEvent
): LedgerValidation {
  if (!Number.isFinite(candidate.amount) || candidate.amount <= 0) {
    return { ok: false, reason: 'Amount must be a positive number.' };
  }
  if (existing.some((e) => e.id === candidate.id)) {
    return { ok: false, reason: 'Duplicate event id.' };
  }
  const isStatusEvent =
    candidate.kind === 'payment-acknowledged' ||
    candidate.kind === 'payment-verified' ||
    candidate.kind === 'payment-disputed' ||
    candidate.kind === 'reversal';
  if (isStatusEvent) {
    if (!candidate.refId) return { ok: false, reason: 'Status event needs a payment reference.' };
    const root = existing.find((e) => e.id === candidate.refId);
    if (!root || !isPaymentRoot(root)) {
      return { ok: false, reason: 'Referenced payment does not exist in this ledger.' };
    }
    const current = derivePayments(existing).find((p) => p.root.id === root.id)?.status;
    if (candidate.kind === 'payment-acknowledged') {
      if (current !== 'claimed' && current !== 'disputed') {
        return { ok: false, reason: `Cannot acknowledge a payment that is ${current}.` };
      }
    } else if (candidate.kind === 'payment-verified') {
      if (current !== 'acknowledged' && current !== 'disputed') {
        return { ok: false, reason: `Cannot verify a payment that is ${current}.` };
      }
      if (!candidate.proofRef?.trim()) {
        return { ok: false, reason: 'Verified payments need an independent proof reference.' };
      }
    } else if (candidate.kind === 'payment-disputed') {
      if (current === 'reversed') {
        return { ok: false, reason: 'Cannot dispute a reversed payment.' };
      }
      if (current === 'disputed') {
        return { ok: false, reason: 'Payment is already disputed.' };
      }
    } else if (candidate.kind === 'reversal') {
      if (current === 'reversed') {
        return { ok: false, reason: 'Payment is already reversed.' };
      }
    }
  }
  return { ok: true };
}
