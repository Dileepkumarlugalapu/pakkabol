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
// Deferral / uncertainty anywhere in the response means "not decided" — never a confirmation.
// Checked BEFORE the affirmative prefix so "yes, not now" / "yes maybe" / "haan, ruko" are rejected.
const UNCERTAIN_RE =
  /\b(?:not\s+now|not\s+yet|maybe|perhaps|later|wait|hold\s+on|ruko|ruk\s+jao|baad\s+mein|abhi\s+nahi|abhi\s+nahin|kal|tomorrow|unsure|not\s+sure|think\s+about|let\s+me\s+(?:see|think)|hmm)\b|रुको|ठहरो|बाद\s+में|अभी\s+नहीं|తర్వాత|ఆగు|ಕಾಯಿ|ಈಗ\s+ಬೇಡ/i;

/**
 * True only for a clear spoken affirmative ("yes", "हाँ", "అవును", "ಹೌದು", …) with no
 * deferral/uncertainty or negative tokens. Used for recording-consent capture in Ambient Mode.
 */
export function isSpokenAffirmative(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (UNCERTAIN_RE.test(trimmed)) return false;
  if (NEGATIVE_RE.test(trimmed)) return false;
  return AFFIRMATIVE_RE.test(trimmed);
}

export type SpokenConsentClass = 'yes' | 'no' | 'unclear';

/**
 * Classifies a spoken consent response. Clear affirmatives -> 'yes', clear negatives -> 'no',
 * deferrals/uncertainty/gibberish -> 'unclear'. Used for immediate ambient-consent decisions
 * (including interim results, before speech recognition finalizes).
 */
export function classifySpokenConsent(text: string): SpokenConsentClass {
  const trimmed = text.trim();
  if (!trimmed) return 'unclear';
  if (UNCERTAIN_RE.test(trimmed)) return 'unclear';
  if (AFFIRMATIVE_RE.test(trimmed) && !NEGATIVE_RE.test(trimmed)) return 'yes';
  if (NEGATIVE_RE.test(trimmed)) return 'no';
  return 'unclear';
}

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
  if (UNCERTAIN_RE.test(trimmed)) {
    return { accepted: false, reason: 'AMBIGUOUS_RESPONSE', record: null };
  }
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
