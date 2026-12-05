import { Party } from '../engine/schema';
import { mapSpeechError, SpeechLanguage } from './speech';

export type SupportedVoiceLang = SpeechLanguage | 'te-IN' | 'kn-IN';

export interface SpeechCaptureResult {
  transcript: string;
  confidence: number | null;
  sourceMode: 'live_mic' | 'recorded_audio' | 'manual_edit';
  lowConfidenceAmount: number | null;
  lowConfidencePrompt: string | null;
}

export interface SpeechInputAdapter {
  readonly mode: 'live_mic' | 'recorded_audio' | 'manual_edit';
  start(onResult: (res: SpeechCaptureResult) => void, onError: (msg: string) => void, onEnd?: () => void): void;
  stop(): void;
}

export function detectLowConfidenceNumeric(
  transcript: string,
  confidence: number | null | undefined
): { amount: number | null; prompt: string | null } {
  const numMatch = transcript.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})/i);
  if (!numMatch) {
    return { amount: null, prompt: null };
  }
  const amount = Number(numMatch[1].replace(/,/g, ''));
  if (Number.isNaN(amount) || amount <= 0) {
    return { amount: null, prompt: null };
  }
  if (confidence === null || confidence === undefined || confidence < 0.85) {
    return {
      amount,
      prompt: `I may have heard ₹${amount} incorrectly. Please say only the total amount again.`,
    };
  }
  return { amount: null, prompt: null };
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

  constructor(lang: SupportedVoiceLang, factory: SpeechRecognitionFactory = defaultRecognitionFactory) {
    // Language is strictly pinned per role — never auto-detect
    this.lang = lang;
    this.factory = factory;
  }

  start(
    onResult: (res: SpeechCaptureResult) => void,
    onError: (msg: string) => void,
    onEnd?: () => void
  ): void {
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
    rec.onresult = (event) => {
      let latestConfidence: number | null = null;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const item = event.results[i];
        const alt = item[0];
        const text = alt?.transcript ?? '';
        if (typeof alt?.confidence === 'number') {
          latestConfidence = alt.confidence;
        }
        if (item.isFinal) {
          accumulated = `${accumulated} ${text}`.trim();
        } else {
          interim = `${interim} ${text}`.trim();
        }
      }
      const combined = `${accumulated} ${interim}`.trim();
      const lowConf = detectLowConfidenceNumeric(combined, latestConfidence);
      onResult({
        transcript: combined,
        confidence: latestConfidence,
        sourceMode: 'live_mic',
        lowConfidenceAmount: lowConf.amount,
        lowConfidencePrompt: lowConf.prompt,
      });
    };

    rec.onerror = (ev) => {
      onError(mapSpeechError(ev.error));
    };

    rec.onend = () => {
      onEnd?.();
    };

    rec.start();
  }

  stop(): void {
    this.recognition?.stop();
  }
}

export interface RecordedAudioConfig {
  audioUrl: string | null;
  verifiedTranscript: string;
  lang: SupportedVoiceLang;
  speaker: Party;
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
    // Play clip for the audience if an audioUrl is provided, but NEVER route through microphone.
    if (this.config.audioUrl && typeof Audio !== 'undefined') {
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
      confidence: 1.0,
      sourceMode: 'recorded_audio',
      lowConfidenceAmount: null,
      lowConfidencePrompt: null,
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
      confidence: null,
      sourceMode: 'manual_edit',
      lowConfidenceAmount: null,
      lowConfidencePrompt: null,
    });
    onEnd?.();
  }

  stop(): void {
    // No-op
  }
}
