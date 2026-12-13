import { normalizeIndicNumbers } from '../engine/indicParser';
import { Party } from '../engine/schema';
import { mapSpeechError, SpeechLanguage } from './speech';

export type SupportedVoiceLang = SpeechLanguage | 'te-IN' | 'kn-IN';

export type ConfidencePolicy = 'block_below_threshold' | 'readback_only';

export interface SpeechCaptureResult {
  transcript: string;
  interimTranscript: string;
  confidence: number | null;
  rawConfidences: Array<number | null>;
  sourceMode: 'live_mic' | 'recorded_audio' | 'manual_edit';
  lowConfidenceAmount: number | null;
  lowConfidencePrompt: string | null;
  blockTranscript: boolean;
  requiresReadbackConsent: boolean;
  effectivePolicy: ConfidencePolicy;
}

export interface SpeechInputAdapter {
  readonly mode: 'live_mic' | 'recorded_audio' | 'manual_edit';
  start(onResult: (res: SpeechCaptureResult) => void, onError: (msg: string) => void, onEnd?: () => void): void;
  stop(): void;
}

export function resolveEffectiveConfidencePolicy(
  confidence: number | null | undefined,
  configuredPolicy: ConfidencePolicy = 'block_below_threshold'
): ConfidencePolicy {
  if (confidence === null || confidence === undefined || confidence === 0) {
    return 'readback_only';
  }
  return configuredPolicy;
}

export function evaluateUtteranceConfidence(
  transcript: string,
  confidence: number | null | undefined,
  configuredPolicy: ConfidencePolicy = 'block_below_threshold'
): {
  amount: number | null;
  prompt: string | null;
  blockTranscript: boolean;
  requiresReadbackConsent: boolean;
  effectivePolicy: ConfidencePolicy;
} {
  const effectivePolicy = resolveEffectiveConfidencePolicy(confidence, configuredPolicy);
  const normalized = normalizeIndicNumbers(transcript);
  const numMatch = normalized.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d{3,7})/i);
  if (!numMatch) {
    return {
      amount: null,
      prompt: null,
      blockTranscript: false,
      requiresReadbackConsent: false,
      effectivePolicy,
    };
  }
  const amount = Number(numMatch[1].replace(/,/g, ''));
  if (Number.isNaN(amount) || amount <= 0) {
    return {
      amount: null,
      prompt: null,
      blockTranscript: false,
      requiresReadbackConsent: false,
      effectivePolicy,
    };
  }
  const isLowOrMissing =
    confidence === null || confidence === undefined || confidence === 0 || confidence < 0.85;
  if (!isLowOrMissing) {
    return {
      amount: null,
      prompt: null,
      blockTranscript: false,
      requiresReadbackConsent: false,
      effectivePolicy,
    };
  }
  if (effectivePolicy === 'block_below_threshold') {
    return {
      amount,
      prompt: `I may have heard ₹${amount} incorrectly. Please say only the total amount again.`,
      blockTranscript: true,
      requiresReadbackConsent: true,
      effectivePolicy,
    };
  }
  return {
    amount,
    prompt: `Utterance confidence (${confidence ?? 'unavailable'}) is low — ₹${amount} is proposed for forced-choice readback only and cannot auto-confirm.`,
    blockTranscript: false,
    requiresReadbackConsent: true,
    effectivePolicy,
  };
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((ev: {
    resultIndex: number;
    results: { length: number; [i: number]: { isFinal: boolean; [j: number]: { transcript: string; confidence?: number } } };
  }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export type SpeechRecognitionFactory = () => SpeechRecognitionLike | null;

function defaultRecognitionFactory(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, unknown>;
  const Ctor = (win.SpeechRecognition ?? win.webkitSpeechRecognition) as (new () => SpeechRecognitionLike) | undefined;
  return typeof Ctor === 'function' ? new Ctor() : null;
}

export class BrowserSpeechAdapter implements SpeechInputAdapter {
  readonly mode = 'live_mic' as const;
  private recognition: SpeechRecognitionLike | null = null;
  private readonly lang: SupportedVoiceLang;
  private readonly factory: SpeechRecognitionFactory;
  private readonly confidencePolicy: ConfidencePolicy;
  private stopped = false;

  constructor(
    lang: SupportedVoiceLang,
    factory: SpeechRecognitionFactory = defaultRecognitionFactory,
    confidencePolicy: ConfidencePolicy = 'block_below_threshold'
  ) {
    // Language is strictly pinned per role — never auto-detect
    this.lang = lang;
    this.factory = factory;
    this.confidencePolicy = confidencePolicy;
  }

  start(
    onResult: (res: SpeechCaptureResult) => void,
    onError: (msg: string) => void,
    onEnd?: () => void
  ): void {
    this.stopped = false;
    const rec = this.factory();
    if (!rec) {
      onError('Browser speech recognition is unavailable in this browser.');
      return;
    }
    this.recognition = rec;
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;

    let accumulated = '';
    const rawConfidences: Array<number | null> = [];
    rec.onresult = (event) => {
      if (this.stopped) return;
      let latestConfidence: number | null = null;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const item = event.results[i];
        const alt = item[0];
        const text = alt?.transcript ?? '';
        const conf = typeof alt?.confidence === 'number' ? alt.confidence : null;
        if (conf !== null) {
          latestConfidence = conf;
        }
        if (item.isFinal) {
          rawConfidences.push(conf);
          accumulated = `${accumulated} ${text}`.trim();
        } else {
          interim = `${interim} ${text}`.trim();
        }
      }
      const evalTarget = accumulated || interim;
      const confEval = evaluateUtteranceConfidence(
        evalTarget,
        latestConfidence,
        this.confidencePolicy
      );
      onResult({
        transcript: accumulated,
        interimTranscript: interim,
        confidence: latestConfidence,
        rawConfidences: [...rawConfidences],
        sourceMode: 'live_mic',
        lowConfidenceAmount: confEval.amount,
        lowConfidencePrompt: confEval.prompt,
        blockTranscript: confEval.blockTranscript,
        requiresReadbackConsent: confEval.requiresReadbackConsent,
        effectivePolicy: confEval.effectivePolicy,
      });
    };

    rec.onerror = (ev) => {
      if (this.stopped) return;
      onError(mapSpeechError(ev.error));
    };

    rec.onend = () => {
      if (this.stopped) return;
      onEnd?.();
    };

    rec.start();
  }

  stop(): void {
    this.stopped = true;
    if (this.recognition) {
      this.recognition.onresult = null;
      this.recognition.onerror = null;
      this.recognition.onend = null;
      this.recognition.stop();
    }
  }
}

export interface RecordedAudioConfig {
  audioUrl: string | null;
  verifiedTranscript: string;
  lang: SupportedVoiceLang;
  speaker: Party;
  isSynthesised?: boolean;
  audioByteSize?: number | null;
}

export const MIN_VALID_CLIP_BYTES = 1024;

export function getRecordedModeBadge(
  audioUrl: string | null | undefined,
  isSynthesised = false,
  audioByteSize?: number | null,
  party: Party = 'technician'
): string {
  if (!audioUrl || (typeof audioByteSize === 'number' && audioByteSize < MIN_VALID_CLIP_BYTES)) {
    return 'Deterministic sample';
  }
  const who = party === 'customer' ? 'customer' : 'technician';
  return isSynthesised
    ? `Synthesised ${who} voice · live extraction and verification`
    : `Recorded ${who} audio · live extraction and verification`;
}

export class RecordedAudioAdapter implements SpeechInputAdapter {
  readonly mode = 'recorded_audio' as const;
  private readonly config: RecordedAudioConfig;
  private audioEl: HTMLAudioElement | null = null;

  constructor(config: RecordedAudioConfig) {
    this.config = config;
  }

  start(
    onResult: (res: SpeechCaptureResult) => void,
    _onError: (msg: string) => void,
    onEnd?: () => void
  ): void {
    const hasValidClip =
      Boolean(this.config.audioUrl) &&
      (this.config.audioByteSize === undefined ||
        this.config.audioByteSize === null ||
        this.config.audioByteSize >= MIN_VALID_CLIP_BYTES);
    // Play clip for the audience if a real (>=1KB) audioUrl is provided, but NEVER route through microphone.
    if (hasValidClip && this.config.audioUrl && typeof Audio !== 'undefined') {
      try {
        this.audioEl = new Audio(this.config.audioUrl);
        void this.audioEl.play().catch(() => {
          // Audio playback may be blocked in headless environments; transcript still feeds engine.
        });
      } catch {
        // Ignore Audio construction issues in non-DOM test runners
      }
    }

    onResult({
      transcript: this.config.verifiedTranscript,
      interimTranscript: '',
      // A canned/synthesised transcript has no recognizer confidence — never fabricate 1.0.
      confidence: null,
      rawConfidences: [],
      sourceMode: 'recorded_audio',
      lowConfidenceAmount: null,
      lowConfidencePrompt: null,
      blockTranscript: false,
      requiresReadbackConsent: false,
      effectivePolicy: 'readback_only',
    });
    onEnd?.();
  }

  stop(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl = null;
    }
  }
}

export class EditableTranscriptAdapter implements SpeechInputAdapter {
  readonly mode = 'manual_edit' as const;
  private readonly text: string;

  constructor(text: string) {
    this.text = text;
  }

  start(
    onResult: (res: SpeechCaptureResult) => void,
    _onError: (msg: string) => void,
    onEnd?: () => void
  ): void {
    onResult({
      transcript: this.text,
      interimTranscript: '',
      confidence: null,
      rawConfidences: [],
      sourceMode: 'manual_edit',
      lowConfidenceAmount: null,
      lowConfidencePrompt: null,
      blockTranscript: false,
      requiresReadbackConsent: false,
      effectivePolicy: 'readback_only',
    });
    onEnd?.();
  }

  stop(): void {
    // No-op
  }
}
