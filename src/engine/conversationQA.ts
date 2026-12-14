import { computeLedgerSummary, LedgerEvent } from './ledger';
import { isResolutionValidForComparison } from './receiptGate';
import {
  GateStatus,
  Party,
  PartyCommitments,
  ResolutionRecord,
  TermComparison,
  TermId,
} from './schema';
import { ProofSegment } from '../voice/proofStore';

export interface ConversationContext {
  customer: PartyCommitments;
  technician: PartyCommitments;
  comparisons: TermComparison[];
  resolutions: Partial<Record<TermId, ResolutionRecord>>;
  gateStatus: GateStatus;
  proofSegments?: ProofSegment[];
  ledgerEvents?: LedgerEvent[];
}

const ITEM_KEYWORDS: Array<{ word: string; label: string; tags: string[] }> = [
  { word: 'basin', label: 'Basin / sink', tags: ['sink_repair'] },
  { word: 'sink', label: 'Basin / sink', tags: ['sink_repair'] },
  { word: 'tap', label: 'Tap', tags: ['tap_replacement'] },
  { word: 'pipe', label: 'Pipe', tags: ['pipe_replacement'] },
  { word: 'tile', label: 'Tiles', tags: ['tile_replacement'] },
  { word: 'granite', label: 'Granite cutting', tags: ['granite_cutting'] },
  { word: 'motor', label: 'Motor', tags: ['motor_repair'] },
  { word: 'gas', label: 'Gas refill', tags: ['gas_refill'] },
  { word: 'fan', label: 'Fan', tags: ['fan_repair'] },
  { word: 'ac', label: 'AC service', tags: ['ac_service'] },
];

function inr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function basisLabel(basis: string): string {
  switch (basis) {
    case 'total':
      return 'total including parts';
    case 'labour_only':
      return 'labour only';
    case 'estimate':
      return 'an estimate';
    default:
      return 'coverage not stated';
  }
}

function pendingTerms(ctx: ConversationContext): TermComparison[] {
  return ctx.comparisons.filter(
    (c) =>
      c.state !== 'AGREED' &&
      !isResolutionValidForComparison(c, ctx.resolutions[c.termId], ctx.resolutions)
  );
}

function amountAnswer(ctx: ConversationContext): string {
  const res = ctx.resolutions.price_boundary;
  const priceComp = ctx.comparisons.find((c) => c.termId === 'price_boundary');
  if (res && priceComp && isResolutionValidForComparison(priceComp, res, ctx.resolutions)) {
    return `Agreed price: ${res.resolvedSummary}.`;
  }
  const c = ctx.customer.price;
  const t = ctx.technician.price;
  if (c.amount.value !== null && t.amount.value !== null) {
    return `Customer said ${inr(c.amount.value)} (${basisLabel(c.basis.value)}). Technician said ${inr(t.amount.value)} (${basisLabel(t.basis.value)}).`;
  }
  if (c.amount.value !== null) {
    return `Customer said ${inr(c.amount.value)} (${basisLabel(c.basis.value)}). Technician has not stated a price yet.`;
  }
  if (t.amount.value !== null) {
    return `Technician said ${inr(t.amount.value)} (${basisLabel(t.basis.value)}). Customer has not stated a price yet.`;
  }
  return 'No price has been stated yet by either side.';
}

function itemAnswer(ctx: ConversationContext, item: (typeof ITEM_KEYWORDS)[number]): string {
  const parts: string[] = [`About ${item.label}:`];
  const cItems = ctx.customer.work.repairItems.value;
  const tItems = ctx.technician.work.repairItems.value;
  const cExcl = ctx.customer.work.exclusions.value;
  const tExcl = ctx.technician.work.exclusions.value;
  const cAllow = ctx.customer.work.allowedActions.value;
  const tAllow = ctx.technician.work.allowedActions.value;
  const inScope = (arr: string[]) => arr.some((v) => item.tags.includes(v));
  if (inScope(cItems)) parts.push('customer included it in the work');
  if (inScope(cExcl)) parts.push('customer excluded/restricted it');
  if (inScope(cAllow)) parts.push('customer allowed it');
  if (inScope(tItems)) parts.push('technician included it in the work');
  if (inScope(tExcl)) parts.push('technician excluded/restricted it');
  if (inScope(tAllow)) parts.push('technician said it may be needed');
  if (parts.length === 1) parts.push('neither side has mentioned it yet');
  const priceEntry =
    ctx.customer.price.itemPrices?.find((e) => e.targets.some((t) => item.tags.includes(t))) ??
    ctx.technician.price.itemPrices?.find((e) =>
      e.targets.some((t) => item.tags.includes(t))
    );
  if (priceEntry) {
    parts.push(
      `a price of ${inr(priceEntry.amount)} was mentioned for it ("${priceEntry.sourcePhrase}")`
    );
  }
  return parts.join('; ') + '.';
}

/**
 * Deterministic spoken-Q&A over the structured agreement state. No LLM: every answer is
 * assembled from extracted commitments, comparisons, resolutions and proof segments,
 * with source quotes — unsupported questions get an honest capability list, never a guess.
 */
export function answerQuestion(question: string, ctx: ConversationContext): string {
  const q = question.toLowerCase();
  const has = (...words: string[]) => words.some((w) => q.includes(w));

  // Ledger money questions are answered from derived ledger balances, never from transcript guesses.
  if (
    ctx.ledgerEvents &&
    ctx.ledgerEvents.length > 0 &&
    has('paid', 'pay', 'balance', 'amount', 'money', 'remaining', 'pending', 'owe', 'left')
  ) {
    const s = computeLedgerSummary(ctx.ledgerEvents);
    const parts: string[] = [];
    if (s.agreedTotal !== null) {
      parts.push(`Agreed ${inr(s.agreedTotal)}${s.agreedBasis ? ` (${s.agreedBasis})` : ''}`);
    }
    parts.push(`paid (confirmed) ${inr(s.paidConfirmed)}`);
    if (s.paidClaimedOnly > 0) parts.push(`claimed only ${inr(s.paidClaimedOnly)}`);
    if (s.disputedTotal > 0) parts.push(`disputed ${inr(s.disputedTotal)}`);
    if (s.refundedTotal > 0) parts.push(`refunded ${inr(s.refundedTotal)}`);
    if (s.remaining !== null) parts.push(`remaining ${inr(s.remaining)}`);
    return parts.join('; ') + '.';
  }

  if (has('pending', 'remaining', 'balance', 'left to', 'not decided', 'open')) {
    const pending = pendingTerms(ctx);
    if (pending.length === 0) {
      return 'Nothing is pending. All five terms are agreed or resolved.';
    }
    return `Still pending: ${pending.map((c) => c.label).join(', ')}.`;
  }

  if (has('who said', 'proof', 'record', 'what did the customer say', 'what did the technician say', 'show me')) {
    const segs = ctx.proofSegments ?? [];
    const wantParty: Party | null = has('technician')
      ? 'technician'
      : has('customer')
        ? 'customer'
        : null;
    const seg = wantParty
      ? [...segs].reverse().find((s) => s.party === wantParty)
      : segs[segs.length - 1];
    if (seg) {
      return `${seg.party === 'customer' ? 'Customer' : 'Technician'} said: "${seg.text}"`;
    }
    return 'No recorded segment is available for that yet — speak in Ambient Mode or the party panels first.';
  }

  const item = ITEM_KEYWORDS.find((it) => q.includes(it.word));
  if (item && has('about', 'what', ' basin', ' tap', ' pipe', ' tile', ' granite', ' motor', ' gas', ' fan', ' ac')) {
    return itemAnswer(ctx, item);
  }

  if (has('how much', 'amount', 'price', 'cost', 'pay', 'paid', 'charge', 'कितना', 'रकम', 'ఎంత', 'మొత్తం', 'ಎಷ್ಟು')) {
    let ans = amountAnswer(ctx);
    if (has('paid', 'balance', 'pending')) {
      const pending = pendingTerms(ctx);
      ans +=
        pending.length > 0
          ? ` Still to decide: ${pending.map((c) => c.label).join(', ')}.`
          : ' Nothing is pending.';
    }
    return ans;
  }

  if (has('agree', 'summary', 'status', 'settled', 'done')) {
    const agreed = ctx.comparisons.filter(
      (c) =>
        c.state === 'AGREED' ||
        isResolutionValidForComparison(c, ctx.resolutions[c.termId], ctx.resolutions)
    ).length;
    const gateText =
      ctx.gateStatus === 'VERIFIED'
        ? 'The job card is verified.'
        : ctx.gateStatus === 'BLOCKED'
          ? 'The gate is blocked until the conflicts are resolved.'
          : ctx.gateStatus === 'NEEDS_CLARIFICATION'
            ? 'The gate needs clearer statements before it can unlock.'
            : 'The gate is incomplete until every term is confirmed.';
    return `${agreed} of 5 terms are agreed or resolved. ${gateText}`;
  }

  return 'I can answer about the amount, a specific item like basin or tap, what is still pending, or who said what. Ask me one of those.';
}
