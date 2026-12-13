import { SupportedVoiceLang } from './SpeechInputAdapter';

export interface SpeechSpeakResult {
  usedFallback: boolean;
  voiceUnavailable: boolean;
  spokenText: string;
}

export interface SpeechOutputAdapter {
  speak(text: string, lang: SupportedVoiceLang): Promise<SpeechSpeakResult>;
  stop(): void;
}

const NUMBER_WORDS_EN: Record<number, string> = {
  500: 'five hundred',
  800: 'eight hundred',
  1000: 'one thousand',
  1500: 'one thousand five hundred',
  1600: 'one thousand six hundred',
  1800: 'one thousand eight hundred',
  2000: 'two thousand',
  2300: 'two thousand three hundred',
  2400: 'two thousand four hundred',
  2500: 'two thousand five hundred',
  3000: 'three thousand',
};

const NUMBER_WORDS_TE: Record<number, string> = {
  500: 'ఐదు వందలు',
  800: 'ఎనిమిది వందలు',
  1000: 'ఒక వెయ్యి',
  1500: 'వెయ్యి ఐదు వందలు',
  1600: 'వెయ్యి ఆరు వందలు',
  1800: 'వెయ్యి ఎనిమిది వందలు',
  2000: 'రెండు వేలు',
  2300: 'రెండు వేల మూడు వందలు',
  2400: 'రెండు వేల నాలుగు వందలు',
  2500: 'రెండున్నర వేలు',
  3000: 'మూడు వేలు',
};

// PENDING_NATIVE_REVIEW
const NUMBER_WORDS_KN: Record<number, string> = {
  500: 'ಐದು ನೂರು',
  800: 'ಎಂಟು ನೂರು',
  1000: 'ಒಂದು ಸಾವಿರ',
  1500: 'ಒಂದು ಸಾವಿರದ ಐನೂರು',
  1600: 'ಒಂದು ಸಾವಿರದ ಆರು ನೂರು',
  1800: 'ಒಂದು ಸಾವಿರದ ಎಂಟು ನೂರು',
  2000: 'ಎರಡು ಸಾವಿರ',
  2300: 'ಎರಡು ಸಾವಿರದ ಮುನ್ನೂರು',
  2400: 'ಎರಡು ಸಾವಿರದ ನಾಲ್ಕು ನೂರು',
  2500: 'ಎರಡೂವರೆ ಸಾವಿರ',
  3000: 'ಮೂರು ಸಾವಿರ',
};

const NUMBER_WORDS_HI: Record<number, string> = {
  500: 'पाँच सौ',
  800: 'आठ सौ',
  1000: 'एक हज़ार',
  1500: 'पंद्रह सौ',
  1600: 'सोलह सौ',
  1800: 'अठारह सौ',
  2000: 'दो हज़ार',
  2300: 'तेईस सौ',
  2400: 'चौबीस सौ',
  2500: 'ढाई हज़ार',
  3000: 'तीन हज़ार',
};

export function expandNumbersForTTS(
  input: string | number,
  lang: SupportedVoiceLang
): string {
  const text = typeof input === 'number' ? `₹${input}` : input;
  return text.replace(/₹\s*(\d{1,3}(?:,\d{2,3})+|\d{3,7})/g, (_full, numStr) => {
    const val = Number(String(numStr).replace(/,/g, ''));
    if (lang === 'te-IN') {
      return NUMBER_WORDS_TE[val]
        ? `${NUMBER_WORDS_TE[val]} రూపాయలు`
        : `${val} రూపాయలు`;
    }
    if (lang === 'kn-IN') {
      return NUMBER_WORDS_KN[val]
        ? `${NUMBER_WORDS_KN[val]} ರೂಪಾಯಿ`
        : `${val} ರೂಪಾಯಿ`;
    }
    if (lang === 'hi-IN') {
      return NUMBER_WORDS_HI[val] ? `${NUMBER_WORDS_HI[val]} रुपये` : `${val} रुपये`;
    }
    if (NUMBER_WORDS_EN[val]) {
      return `${NUMBER_WORDS_EN[val]} rupees`;
    }
    return `${val} rupees`;
  });
}

export interface VoiceCatalog {
  getVoices(): SpeechSynthesisVoice[];
  speak(utterance: SpeechSynthesisUtterance): void;
  cancel(): void;
  addVoicesChangedListener?(cb: () => void): void;
  removeVoicesChangedListener?(cb: () => void): void;
}

function defaultVoiceCatalog(): VoiceCatalog | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  return {
    getVoices: () => window.speechSynthesis.getVoices(),
    speak: (u) => window.speechSynthesis.speak(u),
    cancel: () => window.speechSynthesis.cancel(),
    addVoicesChangedListener: (cb) => {
      window.speechSynthesis.addEventListener('voiceschanged', cb);
    },
    removeVoicesChangedListener: (cb) => {
      window.speechSynthesis.removeEventListener('voiceschanged', cb);
    },
  };
}

export type ClipSizeVerifier = (url: string) => Promise<number | null>;

async function defaultClipSizeVerifier(url: string): Promise<number | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const buf = await resp.arrayBuffer();
    return buf.byteLength;
  } catch {
    return null;
  }
}

/** Resolves when a media element ends/errors, or after a duration-based safety timeout. */
function waitForMediaEnd(audio: HTMLAudioElement): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    const estimatedMs =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration * 1000 + 3000
        : 20000;
    setTimeout(finish, Math.min(estimatedMs, 45000));
  });
}

export class BundledAudioAdapter implements SpeechOutputAdapter {
  private readonly bundledAudioMap: Partial<Record<SupportedVoiceLang, string>>;
  private readonly verifyClipSize: ClipSizeVerifier;
  /**
   * Exact-text clips: spoken text -> audio URL. Checked before the generic
   * per-language map so a bundled clip only ever plays when it contains
   * exactly the words being spoken (never a fixed line for dynamic text).
   */
  private readonly textClipMap: Record<string, string>;
  private activeAudio: HTMLAudioElement | null = null;

  constructor(
    bundledAudioMap: Partial<Record<SupportedVoiceLang, string>> = {},
    verifyClipSize: ClipSizeVerifier = defaultClipSizeVerifier,
    textClipMap: Record<string, string> = {}
  ) {
    this.bundledAudioMap = bundledAudioMap;
    this.verifyClipSize = verifyClipSize;
    this.textClipMap = textClipMap;
  }

  async speak(text: string, lang: SupportedVoiceLang): Promise<SpeechSpeakResult> {
    const url = this.textClipMap[text] ?? this.bundledAudioMap[lang];
    if (url && typeof Audio !== 'undefined') {
      const size = await this.verifyClipSize(url);
      if (size !== null && size >= 1024) {
        // Stop any still-playing clip first so sequential spoken segments never overlap.
        if (this.activeAudio) {
          try {
            this.activeAudio.pause();
          } catch {
            // Ignore pause failures on exotic media elements
          }
          this.activeAudio = null;
        }
        let audio: HTMLAudioElement | null = null;
        try {
          audio = new Audio(url);
          this.activeAudio = audio;
          // Attach end handlers BEFORE play() so a fast-ending clip cannot be missed.
          const endedPromise = waitForMediaEnd(audio);
          await audio.play();
          await endedPromise;
          if (this.activeAudio === audio) this.activeAudio = null;
          return { usedFallback: true, voiceUnavailable: false, spokenText: text };
        } catch {
          if (audio && this.activeAudio === audio) this.activeAudio = null;
          // Playback failed — surface visible screen fallback
        }
      }
    }
    return { usedFallback: true, voiceUnavailable: true, spokenText: text };
  }

  stop(): void {
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio = null;
    }
  }
}

export class BrowserTTSAdapter implements SpeechOutputAdapter {
  private readonly catalog: VoiceCatalog | null;
  private readonly fallback: BundledAudioAdapter;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private readonly voicesChangedHandler: () => void;

  constructor(
    catalog: VoiceCatalog | null = defaultVoiceCatalog(),
    fallback: BundledAudioAdapter = new BundledAudioAdapter()
  ) {
    this.catalog = catalog;
    this.fallback = fallback;
    this.voicesChangedHandler = () => {
      if (this.catalog) {
        this.cachedVoices = this.catalog.getVoices();
      }
    };
    if (this.catalog) {
      this.cachedVoices = this.catalog.getVoices();
      this.catalog.addVoicesChangedListener?.(this.voicesChangedHandler);
    }
  }

  dispose(): void {
    this.catalog?.removeVoicesChangedListener?.(this.voicesChangedHandler);
  }

  getInstalledVoicesFor(lang: SupportedVoiceLang): SpeechSynthesisVoice[] {
    const prefix = lang.split('-')[0].toLowerCase();
    return this.cachedVoices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  }

  hasVoiceFor(lang: SupportedVoiceLang): boolean {
    return this.getInstalledVoicesFor(lang).length > 0;
  }

  async speak(text: string, lang: SupportedVoiceLang): Promise<SpeechSpeakResult> {
    const expanded = expandNumbersForTTS(text, lang);
    if (!this.catalog || !this.hasVoiceFor(lang) || typeof SpeechSynthesisUtterance === 'undefined') {
      // Bundled clips are keyed by exact original text; fall back to screen text if none matches.
      const clipRes = await this.fallback.speak(text, lang);
      return { ...clipRes, spokenText: expanded };
    }
    const catalog = this.catalog;
    catalog.cancel();
    const utterance = new SpeechSynthesisUtterance(expanded);
    utterance.lang = lang;
    const matching = this.getInstalledVoicesFor(lang);
    if (matching[0]) {
      utterance.voice = matching[0];
    }
    utterance.rate = 0.96;
    // Serialize playback: resolve only when this utterance ends (or a length-based
    // safety timeout elapses), so sequential segments are never cancelled by the next call.
    return new Promise<SpeechSpeakResult>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve({ usedFallback: false, voiceUnavailable: !ok, spokenText: expanded });
      };
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      const timeoutMs = Math.min(15000, Math.max(3500, expanded.length * 130));
      setTimeout(() => finish(true), timeoutMs);
      catalog.speak(utterance);
    });
  }

  stop(): void {
    this.catalog?.cancel();
    this.fallback.stop();
  }
}
