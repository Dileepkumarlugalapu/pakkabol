export type SpeechLanguage = 'en-IN' | 'hi-IN' | 'en-US';

export interface SpeechCapabilities {
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  browserHint: string;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, unknown>;
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionCtor) : null;
}

export function getSpeechCapabilities(): SpeechCapabilities {
  const recognitionSupported = getSpeechCtor() !== null;
  const synthesisSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isFirefox = /Firefox/i.test(ua);
  const browserHint = recognitionSupported
    ? 'Browser speech recognition API detected. Requires microphone permission and internet access to browser speech service.'
    : isFirefox
      ? 'Firefox does not support Web Speech API recognition. Use Chrome or Edge for live voice capture, or edit/use labeled demo samples.'
      : 'Web Speech API is unavailable in this browser. Use Chrome or Edge for live voice capture, or edit/use labeled demo samples.';

  return {
    recognitionSupported,
    synthesisSupported,
    browserHint,
  };
}

export function mapSpeechError(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone or speech service permission was denied. Allow mic access in browser settings or correct the transcript manually.';
    case 'no-speech':
      return 'No speech was detected (silence). Please speak closer to the mic and try again.';
    case 'audio-capture':
      return 'No working microphone was found. Check your audio input device.';
    case 'network':
      return 'Browser speech service could not be reached (network/offline). You can still edit the transcript manually or use a labeled demo sample.';
    case 'aborted':
      return 'Recording stopped.';
    default:
      return `Speech recognition error (${errorCode}). You can re-record or edit the transcript manually.`;
  }
}

export interface VoiceSessionController {
  start: () => void;
  stop: () => void;
}

export function createVoiceSession(opts: {
  lang: SpeechLanguage;
  onTranscript: (finalText: string, interimText: string) => void;
  onError: (friendlyMessage: string) => void;
  onEnd: () => void;
}): VoiceSessionController | null {
  const Ctor = getSpeechCtor();
  if (!Ctor) {
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = opts.lang;
  recognition.continuous = true;
  recognition.interimResults = true;

  let accumulatedFinal = '';

  recognition.onresult = (event: SpeechRecognitionEventLike) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const text = result[0]?.transcript ?? '';
      if (result.isFinal) {
        accumulatedFinal = `${accumulatedFinal} ${text}`.trim();
      } else {
        interim = `${interim} ${text}`.trim();
      }
    }
    opts.onTranscript(accumulatedFinal, interim);
  };

  recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
    opts.onError(mapSpeechError(event.error));
  };

  recognition.onend = () => {
    opts.onEnd();
  };

  return {
    start: () => {
      accumulatedFinal = '';
      recognition.start();
    },
    stop: () => {
      recognition.stop();
    },
  };
}

export function speakNeutralIntervention(text: string, lang: SpeechLanguage): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = 0.96;
  utterance.pitch = 1.0;
  window.speechSynthesis.speak(utterance);
  return true;
}
