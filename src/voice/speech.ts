export type SpeechLanguage = 'en-IN' | 'hi-IN' | 'en-US';

export interface SpeechCapabilities {
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  browserHint: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((ev: Event) => void) | null;
  onerror: ((ev: Event) => void) | null;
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
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg\//i.test(ua);
  const browserHint = recognitionSupported
    ? isSafari
      ? 'Safari speech recognition supports en-IN and hi-IN only (te-IN/kn-IN are denied). Use Chrome or Edge for Telugu/Kannada live voice, or use clips/dictation.'
      : 'Browser speech recognition API detected. Requires microphone permission and internet access to browser speech service.'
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

