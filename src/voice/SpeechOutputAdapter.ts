import { SupportedVoiceLang } from './SpeechInputAdapter';

export interface SpeechOutputAdapter {
  speak(text: string, lang: SupportedVoiceLang): Promise<{ usedFallback: boolean }>;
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
  1800: 'వెయ్యి ఎనిమిది వందలు',
  2000: 'రెండు వేలు',
  2300: 'రెండు వేల మూడు వందలు',
  2500: 'రెండున్నర వేలు',
  3000: 'మూడు వేలు',
};

// PENDING_NATIVE_REVIEW
const NUMBER_WORDS_KN: Record<number, string> = {
  500: 'ಐದು ನೂರು',
  800: 'ಎಂಟು ನೂರು',
  1000: 'ಒಂದು ಸಾವಿರ',
  1500: 'ಒಂದು ಸಾವಿರದ ಐನೂರು',
  1800: 'ಒಂದು ಸಾವಿರದ ಎಂಟು ನೂರು',
  2000: 'ಎರಡು ಸಾವಿರ',
  2300: 'ಎರಡು ಸಾವಿರದ ಮುನ್ನೂರು',
  2500: 'ಎರಡೂವರೆ ಸಾವಿರ',
  3000: 'ಮೂರು ಸಾವಿರ',
};

export function expandNumbersForTTS(text: string, lang: SupportedVoiceLang): string {
  return text.replace(/₹\s*(\d{1,3}(?:,\d{3})+|\d{3,6})/g, (_full, numStr) => {
    const val = Number(String(numStr).replace(/,/g, ''));
    if (lang === 'te-IN' && NUMBER_WORDS_TE[val]) {
      return `${NUMBER_WORDS_TE[val]} రూపాయలు`;
    }
    if (lang === 'kn-IN' && NUMBER_WORDS_KN[val]) {
      return `${NUMBER_WORDS_KN[val]} ರೂಪಾಯಿ`;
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
  };
}

export class BundledAudioAdapter implements SpeechOutputAdapter {
  private readonly bundledAudioMap: Partial<Record<SupportedVoiceLang, string>>;
  private activeAudio: HTMLAudioElement | null = null;

  constructor(bundledAudioMap: Partial<Record<SupportedVoiceLang, string>> = {}) {
    this.bundledAudioMap = bundledAudioMap;
  }

  async speak(_text: string, lang: SupportedVoiceLang): Promise<{ usedFallback: boolean }> {
    const url = this.bundledAudioMap[lang];
    if (url && typeof Audio !== 'undefined') {
      try {
        this.activeAudio = new Audio(url);
        await this.activeAudio.play();
      } catch {
        // Ignore playback errors in restricted/headless environments
      }
    }
    return { usedFallback: true };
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

  constructor(
    catalog: VoiceCatalog | null = defaultVoiceCatalog(),
    fallback: BundledAudioAdapter = new BundledAudioAdapter()
  ) {
    this.catalog = catalog;
    this.fallback = fallback;
    if (this.catalog) {
      this.cachedVoices = this.catalog.getVoices();
      this.catalog.addVoicesChangedListener?.(() => {
        if (this.catalog) {
          this.cachedVoices = this.catalog.getVoices();
        }
      });
    }
  }

  getInstalledVoicesFor(lang: SupportedVoiceLang): SpeechSynthesisVoice[] {
    const prefix = lang.split('-')[0].toLowerCase();
    return this.cachedVoices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  }

  hasVoiceFor(lang: SupportedVoiceLang): boolean {
    return this.getInstalledVoicesFor(lang).length > 0;
  }

  async speak(text: string, lang: SupportedVoiceLang): Promise<{ usedFallback: boolean }> {
    const expanded = expandNumbersForTTS(text, lang);
    if (!this.catalog || !this.hasVoiceFor(lang) || typeof SpeechSynthesisUtterance === 'undefined') {
      return this.fallback.speak(expanded, lang);
    }
    this.catalog.cancel();
    const utterance = new SpeechSynthesisUtterance(expanded);
    utterance.lang = lang;
    const matching = this.getInstalledVoicesFor(lang);
    if (matching[0]) {
      utterance.voice = matching[0];
    }
    utterance.rate = 0.96;
    this.catalog.speak(utterance);
    return { usedFallback: false };
  }

  stop(): void {
    this.catalog?.cancel();
    this.fallback.stop();
  }
}
