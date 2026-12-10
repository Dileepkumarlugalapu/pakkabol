import { describe, expect, it, vi } from 'vitest';
import { extractCommitments } from '../src/engine/extractor';
import { runRevisionPass } from '../src/engine/revisionPass';
import {
  BrowserSpeechAdapter,
  EditableTranscriptAdapter,
  evaluateUtteranceConfidence,
  getRecordedModeBadge,
  RecordedAudioAdapter,
  SpeechCaptureResult,
} from '../src/voice/SpeechInputAdapter';
import {
  BrowserTTSAdapter,
  BundledAudioAdapter,
  expandNumbersForTTS,
  VoiceCatalog,
} from '../src/voice/SpeechOutputAdapter';

describe('Step 3: Pluggable Speech Adapters & Utterance Confidence Gate', () => {
  it('evaluates utterance confidence with block_below_threshold and readback_only policies', () => {
    const blocked = evaluateUtteranceConfidence(
      'Maximum ₹1,500 including parts',
      0.72,
      'block_below_threshold'
    );
    expect(blocked.amount).toBe(1500);
    expect(blocked.blockTranscript).toBe(true);
    expect(blocked.effectivePolicy).toBe('block_below_threshold');
    expect(blocked.prompt).toBe(
      'I may have heard ₹1500 incorrectly. Please say only the total amount again.'
    );

    const readback = evaluateUtteranceConfidence(
      'Maximum ₹1,500 including parts',
      0.72,
      'readback_only'
    );
    expect(readback.amount).toBe(1500);
    expect(readback.blockTranscript).toBe(false);
    expect(readback.requiresReadbackConsent).toBe(true);
    expect(readback.effectivePolicy).toBe('readback_only');

    // Confidence 0 or undefined defaults to readback_only even when configured as block_below_threshold
    const zeroConf = evaluateUtteranceConfidence('1800 total', 0, 'block_below_threshold');
    expect(zeroConf.effectivePolicy).toBe('readback_only');
    expect(zeroConf.blockTranscript).toBe(false);
    expect(zeroConf.requiresReadbackConsent).toBe(true);

    const missingConf = evaluateUtteranceConfidence(
      '1800 total',
      undefined,
      'block_below_threshold'
    );
    expect(missingConf.effectivePolicy).toBe('readback_only');
    expect(missingConf.blockTranscript).toBe(false);
    expect(missingConf.requiresReadbackConsent).toBe(true);

    const high = evaluateUtteranceConfidence('₹1,500', 0.91, 'block_below_threshold');
    expect(high.amount).toBeNull();
    expect(high.prompt).toBeNull();
    expect(high.blockTranscript).toBe(false);
  });

  it('BrowserSpeechAdapter pins lang per role (no auto-detect), tracks rawConfidences, and separates interim', () => {
    const capturedLangs: string[] = [];

    const makeFakeRec = () => {
      const rec = {
        lang: '',
        continuous: false,
        interimResults: false,
        onresult: null as ((ev: unknown) => void) | null,
        onerror: null as ((ev: { error: string }) => void) | null,
        onend: null as (() => void) | null,
        start: () => {
          capturedLangs.push(rec.lang);
        },
        stop: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(() => true),
      };
      return rec;
    };

    const customerRec = makeFakeRec();
    const techRec = makeFakeRec();
    const customerAdapter = new BrowserSpeechAdapter('te-IN', () => customerRec as never);
    const techAdapter = new BrowserSpeechAdapter('kn-IN', () => techRec as never);

    const results: SpeechCaptureResult[] = [];
    customerAdapter.start(
      (res) => results.push(res),
      () => {}
    );
    techAdapter.start(
      () => {},
      () => {}
    );

    expect(capturedLangs).toEqual(['te-IN', 'kn-IN']);

    // Interim result does not pollute finalized transcript
    customerRec.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: false,
          0: { transcript: '₹1,500', confidence: 0.6 },
        },
      },
    });
    expect(results[0].transcript).toBe('');
    expect(results[0].interimTranscript).toBe('₹1,500');
    expect(results[0].blockTranscript).toBe(true);

    // Final result with high confidence records rawConfidences
    customerRec.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          0: { transcript: '₹1,600', confidence: 0.93 },
        },
      },
    });
    expect(results[1].transcript).toBe('₹1,600');
    expect(results[1].rawConfidences).toEqual([0.93]);
    expect(results[1].blockTranscript).toBe(false);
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

  it('RecordedAudioAdapter never calls getUserMedia or SpeechRecognition and emits verifiedTranscript', () => {
    const getUserMediaSpy = vi.fn();
    const speechRecSpy = vi.fn();

    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: getUserMediaSpy },
    });
    vi.stubGlobal('window', {
      SpeechRecognition: speechRecSpy,
      webkitSpeechRecognition: speechRecSpy,
    });

    try {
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
      expect(getUserMediaSpy).not.toHaveBeenCalled();
      expect(speechRecSpy).not.toHaveBeenCalled();
      expect(results[0].sourceMode).toBe('recorded_audio');
      expect(results[0].confidence).toBeNull();
      expect(results[0].rawConfidences).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('getRecordedModeBadge distinguishes audioUrl present vs missing', () => {
    expect(getRecordedModeBadge(null)).toBe('Deterministic sample');
    expect(getRecordedModeBadge(undefined)).toBe('Deterministic sample');
    expect(getRecordedModeBadge('/clips/tech-kn.mp3')).toBe(
      'Recorded technician audio · live extraction and verification'
    );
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

  it('expandNumbersForTTS expands ₹ amounts to native script and never passes English words to te-IN/kn-IN', () => {
    expect(expandNumbersForTTS('Total ₹1,500?', 'en-IN')).toBe(
      'Total one thousand five hundred rupees?'
    );
    expect(expandNumbersForTTS(1500, 'te-IN')).toBe('వెయ్యి ఐదు వందలు రూపాయలు');
    expect(expandNumbersForTTS(1500, 'kn-IN')).toBe('ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ');

    // Unmapped amount in te-IN and kn-IN must NOT fall back to English words
    const unmappedTe = expandNumbersForTTS('₹1,250', 'te-IN');
    const unmappedKn = expandNumbersForTTS('₹1,250', 'kn-IN');
    expect(unmappedTe).not.toMatch(/rupees|thousand|hundred/i);
    expect(unmappedKn).not.toMatch(/rupees|thousand|hundred/i);
    expect(unmappedTe).toContain('రూపాయలు');
    expect(unmappedKn).toContain('ರೂಪಾಯಿ');
  });

  it('BrowserTTSAdapter surfaces voiceUnavailable=true when no voice and no bundled clip exist', async () => {
    let voices: SpeechSynthesisVoice[] = [];
    const listenerHolder: { cb: (() => void) | null } = { cb: null };
    const spoken: unknown[] = [];

    const catalog: VoiceCatalog = {
      getVoices: () => voices,
      speak: (u) => {
        spoken.push(u);
        // Simulate a real browser finishing the utterance so serialized speak() resolves.
        const utt = u as unknown as { onend?: (() => void) | null };
        queueMicrotask(() => utt.onend?.());
      },
      cancel: vi.fn(),
      addVoicesChangedListener: (cb) => {
        listenerHolder.cb = cb;
      },
    };

    const fallback = new BundledAudioAdapter();
    const tts = new BrowserTTSAdapter(catalog, fallback);

    expect(tts.hasVoiceFor('kn-IN')).toBe(false);
    const resFallback = await tts.speak('ಒಟ್ಟು ₹1,500', 'kn-IN');
    expect(resFallback.usedFallback).toBe(true);
    expect(resFallback.voiceUnavailable).toBe(true);
    expect(resFallback.spokenText).toContain('ಒಂದು ಸಾವಿರದ ಐನೂರು');

    // Simulate voiceschanged firing with a Telugu voice
    voices = [{ lang: 'te-IN', name: 'Telugu India' } as SpeechSynthesisVoice];
    listenerHolder.cb?.();
    expect(tts.hasVoiceFor('te-IN')).toBe(true);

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
      expect(resNative.voiceUnavailable).toBe(false);
      expect(spoken.length).toBe(1);
    } finally {
      (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = prevUtterance;
    }
  });

  it('revisionPass only adds ₹ prefix when revoked value had a price cue and keeps rawTranscript immutable', () => {
    const raw1 = '2 ACs, no, 3 ACs';
    const rev1 = runRevisionPass(raw1);
    expect(rev1.rawTranscript).toBe(raw1);
    expect(extractCommitments('customer', raw1).price.amount.value).toBeNull();

    const raw2 = 'Come at 5, no, 6';
    const rev2 = runRevisionPass(raw2);
    expect(rev2.rawTranscript).toBe(raw2);
    expect(extractCommitments('customer', raw2).price.amount.value).toBeNull();

    const raw3 = '200 ml, no, 300 ml';
    const rev3 = runRevisionPass(raw3);
    expect(rev3.rawTranscript).toBe(raw3);
    expect(rev3.activeTranscript).not.toContain('₹');
    expect(extractCommitments('customer', raw3).price.amount.value).toBeNull();

    const raw4 = '₹2,000, no, 1,500';
    const rev4 = runRevisionPass(raw4);
    expect(rev4.rawTranscript).toBe(raw4);
    expect(rev4.revokedAmounts).toEqual([2000]);
    expect(rev4.activeTranscript).toContain('₹1,500');
    expect(extractCommitments('customer', raw4).price.amount.value).toBe(1500);
  });
});
