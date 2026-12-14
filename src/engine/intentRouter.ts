import { JobDomain } from './jobs';

export interface JobSummary {
  id: string;
  title: string;
  domain: JobDomain;
  counterparty: string;
}

export type VoiceIntent =
  | { kind: 'question'; question: string; targetJobId?: string }
  | {
      kind: 'start-recording';
      jobId?: string;
      createTitle?: string;
      domain: JobDomain;
      counterparty?: string;
    }
  | { kind: 'continue-recording'; jobId: string }
  | { kind: 'switch-job'; jobId: string }
  | { kind: 'ambiguous'; routedKind: 'start-recording' | 'continue-recording' | 'switch-job' | 'question'; candidates: JobSummary[] }
  | { kind: 'unknown' };

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'new', 'start', 'started', 'starting', 'begin', 'record', 'recording',
  'continue', 'resume', 'open', 'switch', 'show', 'please', 'let', 'us', 'go', 'back', 'to',
  'with', 'for', 'my', 'this', 'that', 'job', 'work', 'get', 'take', 'me',
]);

const DOMAIN_SYNONYMS: Record<JobDomain, string[]> = {
  repair: ['repair', 'fix', 'plumber', 'plumbing', 'electrician', 'tap', 'pipe', 'ac', 'fan', 'motor'],
  loan: ['loan', 'borrow', 'lender', 'interest', 'repay', 'emi'],
  construction: ['construction', 'build', 'building', 'contractor', 'site', 'house'],
  transport: ['auto', 'rickshaw', 'fare', 'ride', 'travel'],
  general: [],
};

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1);
}

function detectDomain(text: string): JobDomain {
  const t = text.toLowerCase();
  if (/\b(loan|borrow|lender|interest|repay|emi)\b/.test(t)) return 'loan';
  if (/\b(construction|build|building|contractor|site)\b/.test(t)) return 'construction';
  if (/\b(rickshaw|auto\s*fare|fare)\b/.test(t)) return 'transport';
  if (/\b(repair|fix|plumber|plumbing|electrician)\b/.test(t)) return 'repair';
  return 'general';
}

function scoreJob(tokens: string[], job: JobSummary): number {
  const tokenSet = new Set(tokens);
  let score = 0;
  for (const w of tokenize(job.title)) {
    if (!STOP_WORDS.has(w) && tokenSet.has(w)) score += 3;
  }
  for (const w of tokenize(job.counterparty)) {
    if (!STOP_WORDS.has(w) && tokenSet.has(w)) score += 2;
  }
  const domainWords = DOMAIN_SYNONYMS[job.domain] ?? [];
  if (domainWords.some((w) => tokenSet.has(w))) score += 1;
  return score;
}

export interface JobMatch {
  jobId: string | null;
  candidates: JobSummary[];
}

/** Unique best-scoring job for free text, or top scorers when tied (ambiguous). */
export function matchJobText(text: string, jobs: JobSummary[]): JobMatch {
  if (jobs.length === 0) return { jobId: null, candidates: [] };
  const tokens = tokenize(text).filter((w) => !STOP_WORDS.has(w));
  const scored = jobs
    .map((job) => ({ job, score: scoreJob(tokens, job) }))
    .sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (!top || top.score <= 0) return { jobId: null, candidates: [] };
  const tied = scored.filter((s) => s.score === top.score).map((s) => s.job);
  if (tied.length === 1) return { jobId: top.job.id, candidates: [] };
  return { jobId: null, candidates: tied };
}

function extractTitleHint(text: string): { title: string; counterparty?: string } {
  const patterns = [
    /new\s+(.+?)\s+recording(?:\s+with\s+(.+))?$/i,
    /(?:start|begin)(?:\s+a|\s+the|\s+new)?\s+(?:a\s+|the\s+|new\s+)?(.+?)(?:\s+recording)?(?:\s+with\s+(.+))?$/i,
    /record(?:ing)?\s+(?:a\s+|the\s+|new\s+)?(.+?)(?:\s+with\s+(.+))?$/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const title = m[1].trim().replace(/\s+recording$/i, '').trim().slice(0, 60);
      const counterparty = m[2]?.trim().slice(0, 40) || undefined;
      if (title) return { title, counterparty };
    }
  }
  return { title: 'New job' };
}

const QUESTION_START =
  /^(how|what|who|when|where|why|did|do|does|is|are|can|could|show me)\b/i;

/**
 * Deterministic intent routing for the single universal mic button.
 * Question mode never starts a persistent recording; recording mode is explicit;
 * ambiguous job identity always asks — never guesses.
 */
export function routeIntent(
  rawText: string,
  jobs: JobSummary[],
  activeJobId: string | null
): VoiceIntent {
  const text = rawText.trim();
  if (!text) return { kind: 'unknown' };
  const t = text.toLowerCase();
  const isNew = /\bnew\b/.test(t);
  const recordCue = /\b(record|recording)\b/.test(t);
  const continueCue = /\b(continue|resume|go\s+back|switch|open|show)\b/.test(t);
  const whQuestion = QUESTION_START.test(t.trim()) || /\?\s*$/.test(text);
  const questionCue =
    whQuestion ||
    /\b(how much|how many|pending|remaining|balance|paid|pay|owe|said|decided|agreed|owe)\b/.test(t);

  // Explicit recording phrases win over question reading ("start recording...", "record the ...").
  const explicitRecordPhrase =
    /\b(start|begin)\b.*\brecord/.test(t) || /\brecord\s+(a|the|new)\b/.test(t);
  // Recording intent must be IMPERATIVE. Merely mentioning recording/starting (e.g. "I need
  // to discuss starting a kitchen repair recording") must never activate capture.
  const imperativeRecord =
    explicitRecordPhrase ||
    /^\s*(start|begin|record)\b/.test(t) ||
    (continueCue && recordCue);

  if (!explicitRecordPhrase && questionCue && !recordCue) {
    const match = matchJobText(text, jobs);
    return {
      kind: 'question',
      question: text,
      targetJobId: match.jobId && match.jobId !== activeJobId ? match.jobId : undefined,
    };
  }

  if (imperativeRecord) {
    const domain = detectDomain(text);
    if (!isNew) {
      const match = matchJobText(text, jobs);
      if (match.jobId) {
        return match.jobId === activeJobId
          ? { kind: 'continue-recording', jobId: match.jobId }
          : { kind: 'start-recording', jobId: match.jobId, domain };
      }
      if (match.candidates.length > 1) {
        return { kind: 'ambiguous', routedKind: 'start-recording', candidates: match.candidates };
      }
    }
    const hint = extractTitleHint(text);
    return {
      kind: 'start-recording',
      createTitle: hint.title,
      domain,
      counterparty: hint.counterparty,
    };
  }

  if (continueCue) {
    const match = matchJobText(text, jobs);
    if (match.jobId) {
      return /\b(continue|resume)\b/.test(t)
        ? { kind: 'continue-recording', jobId: match.jobId }
        : { kind: 'switch-job', jobId: match.jobId };
    }
    if (match.candidates.length > 1) {
      return {
        kind: 'ambiguous',
        routedKind: /\b(continue|resume)\b/.test(t) ? 'continue-recording' : 'switch-job',
        candidates: match.candidates,
      };
    }
    return { kind: 'unknown' };
  }

  if (questionCue) {
    const match = matchJobText(text, jobs);
    return {
      kind: 'question',
      question: text,
      targetJobId: match.jobId && match.jobId !== activeJobId ? match.jobId : undefined,
    };
  }

  // Bare job mention ("bathroom repair") behaves like open/continue for that job —
  // only for SHORT utterances, so merely discussing a job never switches anything.
  const contentTokenCount = tokenize(text).filter((w) => !STOP_WORDS.has(w)).length;
  const bareMatch = contentTokenCount <= 3 ? matchJobText(text, jobs) : { jobId: null, candidates: [] };
  if (bareMatch.jobId && bareMatch.jobId !== activeJobId) {
    return { kind: 'switch-job', jobId: bareMatch.jobId };
  }
  if (bareMatch.candidates.length > 1) {
    return { kind: 'ambiguous', routedKind: 'switch-job', candidates: bareMatch.candidates };
  }

  return { kind: 'unknown' };
}
