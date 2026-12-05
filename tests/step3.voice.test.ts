import { describe, expect, it, vi } from 'vitest';
import {
  BrowserSpeechAdapter,
  detectLowConfidenceNumeric,
  EditableTranscriptAdapter,
  RecordedAudioAdapter,
  SpeechCaptureResult,
} from '../src/voice/SpeechInputAdapter';
import {
  BrowserTTSAdapter,
  BundledAudioAdapter,
  expandNumbersForTTS,
  VoiceCatalog,
} from '../src/voice/SpeechOutputAdapter';

describe('Step 3: Pluggable Speech Adapters & Numeric Confidence Gate', () => {
  it('flags numeric tokens when confidence < 0.85 or missing', () => {
    const low = detectLowConfidenceNumeric('Maximum ₹1,500 including parts', 0.72);
    expect(low.amount).toBe(1500);
    expect(low.prompt).toBe(
      'I may have heard ₹1500 incorrectly. Please say only the total amount again.'
    );

    const missing = detectLowConfidenceNumeric('1800 total', undefined);
    expect(missing.amount).toBe(1800);
    expect(missing.prompt).toBe(
      'I may have heard ₹1800 incorrectly. Please say only the total amount again.'
    );

    const high = detectLowConfidenceNumeric('₹1,500', 0.91);
    expect(high.amount).toBeNull();
    expect(high.prompt).toBeNull();

    const noNumber = detectLowConfidenceNumeric('Replace the leaking pipe', 0.5);
    expect(noNumber.amount).toBeNull();
    expect(noNumber.prompt).toBeNull();
  });

  it('BrowserSpeechAdapter pins lang per role and flags low-confidence numeric results', () => {
    let capturedLang = '';

    const fakeRec = {
      lang: '',
      continuous: false,
      interimResults: false,
      onresult: null as ((ev: unknown) => void) | null,
      onerror: null as ((ev: { error: string }) => void) | null,
      onend: null as (() => void) | null,
      start: () => {
        capturedLang = fakeRec.lang;
      },
      stop: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    };

    const adapter = new BrowserSpeechAdapter('te-IN', () => fakeRec as never);
    const results: SpeechCaptureResult[] = [];
    const errors: string[] = [];

    adapter.start(
      (res) => results.push(res),
      (err) => errors.push(err)
    );

    expect(capturedLang).toBe('te-IN');
    expect(errors).toEqual([]);

    // Low confidence numeric result
    fakeRec.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          0: { transcript: '₹1,500', confidence: 0.6 },
        },
      },
    });
    expect(results[0].lowConfidenceAmount).toBe(1500);
    expect(results[0].lowConfidencePrompt).toContain('I may have heard ₹1500 incorrectly');

    // High confidence numeric result
    fakeRec.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          0: { transcript: '₹1,600', confidence: 0.93 },
        },
      },
    });
    expect(results[1].lowConfidencePrompt).toBeNull();
    expect(results[1].sourceMode).toBe('live_mic');
  });

  it('BrowserSpeechAdapter reports unavailable when factory returns null', () => {
    const adapter = new BrowserSpeechAdapter('kn-IN', () => null);
    const errors: string[] = [];
    adapter.start(
      () => {},
      (err) => errors.push(err)
    );
    expect(errors[0]).toContain('unavailable');
  });

  it('RecordedAudioAdapter emits verifiedTranscript directly without mic', () => {
    const adapter = new RecordedAudioAdapter({
      audioUrl: null,
      verifiedTranscript: 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಮಾತ್ರ, ಪಾರ್ಟ್ಸ್ ಬೇರೆ.',
      lang: 'kn-IN',
      speaker: 'technician',
    });

    const results: SpeechCaptureResult[] = [];
    let ended = false;
    adapter.start(
      (res) => results.push(res),
      () => {},
      () => {
        ended = true;
      }
    );

    expect(ended).toBe(true);
    expect(results[0]).toEqual({
      transcript: 'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಮಾತ್ರ, ಪಾರ್ಟ್ಸ್ ಬೇರೆ.',
      confidence: 1.0,
      sourceMode: 'recorded_audio',
      lowConfidenceAmount: null,
      lowConfidencePrompt: null,
    });
  });

  it('EditableTranscriptAdapter emits manual_edit transcript', () => {
    const adapter = new EditableTranscriptAdapter('Maximum ₹1,600 all inclusive.');
    const results: SpeechCaptureResult[] = [];
    adapter.start(
      (res) => results.push(res),
      () => {}
    );
    expect(results[0].sourceMode).toBe('manual_edit');
    expect(results[0].transcript).toBe('Maximum ₹1,600 all inclusive.');
  });

  it('expandNumbersForTTS expands ₹ amounts to words in en-IN, te-IN, and kn-IN', () => {
    expect(expandNumbersForTTS('Total ₹1,500?', 'en-IN')).toBe(
      'Total one thousand five hundred rupees?'
    );
    expect(expandNumbersForTTS('మొత్తం ₹1,500', 'te-IN')).toBe(
      'మొత్తం వెయ్యి ఐదు వందలు రూపాయలు'
    );
    expect(expandNumbersForTTS('ಒಟ್ಟು ₹1,500', 'kn-IN')).toBe(
      'ಒಟ್ಟು ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ'
    );
  });

  it('BrowserTTSAdapter listens to voiceschanged and falls back to BundledAudioAdapter when missing', async () => {
    let voices: SpeechSynthesisVoice[] = [];
    const listenerHolder: { cb: (() => void) | null } = { cb: null };
    const spoken: unknown[] = [];

    const catalog: VoiceCatalog = {
      getVoices: () => voices,
      speak: (u) => spoken.push(u),
      cancel: vi.fn(),
      addVoicesChangedListener: (cb) => {
        listenerHolder.cb = cb;
      },
    };

    const fallback = new BundledAudioAdapter();
    const tts = new BrowserTTSAdapter(catalog, fallback);

    expect(tts.hasVoiceFor('te-IN')).toBe(false);
    const resFallback = await tts.speak('Total ₹1,500', 'te-IN');
    expect(resFallback.usedFallback).toBe(true);

    // Simulate voiceschanged firing with a Telugu voice
    voices = [{ lang: 'te-IN', name: 'Telugu India' } as SpeechSynthesisVoice];
    listenerHolder.cb?.();
    expect(tts.hasVoiceFor('te-IN')).toBe(true);

    // Stub global SpeechSynthesisUtterance if running in Node
    const prevUtterance = (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = class {
      text: string;
      lang = '';
      voice: unknown = null;
      rate = 1;
      constructor(t: string) {
        this.text = t;
      }
    };

    try {
      const resNative = await tts.speak('మొత్తం ₹1,500', 'te-IN');
      expect(resNative.usedFallback).toBe(false);
      expect(spoken.length).toBe(1);
    } finally {
      (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = prevUtterance;
    }
  });
});
