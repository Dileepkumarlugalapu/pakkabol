import { Party, PartyConfirmation } from './schema';

export interface ConsentPrompt {
  promptId: string;
  party: Party;
  summaryHash: string;
  displayedBoundary: string;
  questionText: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface BoundConsentRecord {
  promptId: string;
  party: Party;
  summaryHash: string;
  displayedBoundary: string;
  response: 'affirmative';
  rawResponse: string;
  timestamp: string;
}

export interface ConsentSubmissionResult {
  accepted: boolean;
  reason:
    | 'ACCEPTED'
    | 'NO_ACTIVE_PROMPT'
    | 'STALE_PROMPT_ID'
    | 'SUMMARY_HASH_MISMATCH'
    | 'PROMPT_EXPIRED'
    | 'REJECTED_BY_PARTY'
    | 'AMBIGUOUS_RESPONSE';
  record: BoundConsentRecord | null;
}

const AFFIRMATIVE_RE =
  /^(?:(?:yes|yeah|yep|correct|avunu|sare|sari|haan|ha|ok|okay)\b|ಹೌದು|ಸರಿ|అవును|సరే|हाँ|हां|ठीक\s+है|सही\s+है)/i;
const NEGATIVE_RE =
  /\b(?:no|nope|change|wrong|not\s+correct|kaadu|ledu|vaddu|beda|illa|nahi)\b|కాదు|లేదు|వద్దు|ಇಲ್ಲ|ಬೇಡ|ಅಲ್ಲ|नहीं|गलत/i;

export function createConsentPrompt(params: {
  promptId: string;
  party: Party;
  summaryHash: string;
  displayedBoundary: string;
  questionText: string;
  nowMs?: number;
  windowMs?: number;
}): ConsentPrompt {
  const now = params.nowMs ?? Date.now();
  const windowMs = params.windowMs ?? 15000;
  return {
    promptId: params.promptId,
    party: params.party,
    summaryHash: params.summaryHash,
    displayedBoundary: params.displayedBoundary,
    questionText: params.questionText,
    createdAtMs: now,
    expiresAtMs: now + windowMs,
  };
}

export function submitConsentResponse(params: {
  activePrompt: ConsentPrompt | null;
  responsePromptId: string;
  currentSummaryHash: string;
  rawResponse: string;
  nowMs?: number;
}): ConsentSubmissionResult {
  const { activePrompt, responsePromptId, currentSummaryHash, rawResponse } = params;
  const now = params.nowMs ?? Date.now();

  if (!activePrompt) {
    return { accepted: false, reason: 'NO_ACTIVE_PROMPT', record: null };
  }

  if (responsePromptId !== activePrompt.promptId) {
    return { accepted: false, reason: 'STALE_PROMPT_ID', record: null };
  }

  if (currentSummaryHash !== activePrompt.summaryHash) {
    return { accepted: false, reason: 'SUMMARY_HASH_MISMATCH', record: null };
  }

  if (now > activePrompt.expiresAtMs) {
    return { accepted: false, reason: 'PROMPT_EXPIRED', record: null };
  }

  const trimmed = rawResponse.trim();
  if (NEGATIVE_RE.test(trimmed)) {
    return { accepted: false, reason: 'REJECTED_BY_PARTY', record: null };
  }

  if (!AFFIRMATIVE_RE.test(trimmed)) {
    return { accepted: false, reason: 'AMBIGUOUS_RESPONSE', record: null };
  }

  return {
    accepted: true,
    reason: 'ACCEPTED',
    record: {
      promptId: activePrompt.promptId,
      party: activePrompt.party,
      summaryHash: activePrompt.summaryHash,
      displayedBoundary: activePrompt.displayedBoundary,
      response: 'affirmative',
      rawResponse: trimmed,
      timestamp: new Date(now).toISOString(),
    },
  };
}

export function invalidateStaleConsents(
  consents: Partial<Record<Party, BoundConsentRecord>>,
  currentSummaryHash: string
): Partial<Record<Party, BoundConsentRecord>> {
  const next: Partial<Record<Party, BoundConsentRecord>> = {};
  if (consents.customer && consents.customer.summaryHash === currentSummaryHash) {
    next.customer = consents.customer;
  }
  if (consents.technician && consents.technician.summaryHash === currentSummaryHash) {
    next.technician = consents.technician;
  }
  return next;
}

export function toPartyConfirmation(
  consents: Partial<Record<Party, BoundConsentRecord>>,
  currentSummaryHash: string
): PartyConfirmation {
  const valid = invalidateStaleConsents(consents, currentSummaryHash);
  return {
    customerConfirmed: Boolean(valid.customer),
    technicianConfirmed: Boolean(valid.technician),
    customerConfirmedAt: valid.customer?.timestamp ?? null,
    technicianConfirmedAt: valid.technician?.timestamp ?? null,
    transcriptHashAtConfirmation:
      valid.customer && valid.technician ? currentSummaryHash : null,
  };
}
