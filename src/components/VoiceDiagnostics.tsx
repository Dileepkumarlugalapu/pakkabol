import { useEffect, useMemo, useState } from 'react';
import { BrowserSpeechAdapter, SupportedVoiceLang } from '../voice/SpeechInputAdapter';
import { BrowserTTSAdapter } from '../voice/SpeechOutputAdapter';

const QUALITY_STORAGE_KEY = 'pakkabol:voiceDiagnostics:qualityPassed';

function loadPersistedQuality(): Partial<Record<SupportedVoiceLang, boolean>> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<Record<SupportedVoiceLang, boolean>>) : {};
  } catch {
    return {};
  }
}

function savePersistedQuality(map: Partial<Record<SupportedVoiceLang, boolean>>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface LanguageDiagRow {
  lang: SupportedVoiceLang;
  label: string;
  apiDetected: boolean;
  testAttempted: boolean;
  transcriptReturned: string;
  rawConfidences: Array<number | null>;
  qualityPassed: boolean;
  ttsVoicesCount: number;
}

const TARGET_LANGS: Array<{ lang: SupportedVoiceLang; label: string }> = [
  { lang: 'en-IN', label: 'English (India · en-IN)' },
  { lang: 'te-IN', label: 'Telugu (te-IN)' },
  { lang: 'kn-IN', label: 'Kannada (kn-IN)' },
  { lang: 'hi-IN', label: 'Hindi (hi-IN)' },
];

export function VoiceDiagnostics() {
  const [open, setOpen] = useState(false);
  const [micPermission, setMicPermission] = useState<string>('unknown');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [testingLang, setTestingLang] = useState<SupportedVoiceLang | null>(null);

  const ttsAdapter = useMemo(() => new BrowserTTSAdapter(), []);
  useEffect(() => {
    return () => ttsAdapter.dispose();
  }, [ttsAdapter]);

  const apiPresent =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as Record<string, unknown>).SpeechRecognition ??
        (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    );

  const [rows, setRows] = useState<LanguageDiagRow[]>(() => {
    const persisted = loadPersistedQuality();
    return TARGET_LANGS.map((t) => ({
      lang: t.lang,
      label: t.label,
      apiDetected: apiPresent,
      testAttempted: false,
      transcriptReturned: '',
      rawConfidences: [],
      qualityPassed: Boolean(persisted[t.lang]),
      ttsVoicesCount: ttsAdapter.getInstalledVoicesFor(t.lang).length,
    }));
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((res) => setMicPermission(res.state))
        .catch(() => setMicPermission('unavailable'));
    }

    const refreshVoices = () => {
      setRows((prev) =>
        prev.map((r) => ({
          ...r,
          ttsVoicesCount: ttsAdapter.getInstalledVoicesFor(r.lang).length,
        }))
      );
    };

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
      }
    };
  }, [ttsAdapter]);

  function runFiveSecondTest(lang: SupportedVoiceLang) {
    setTestingLang(lang);
    const adapter = new BrowserSpeechAdapter(lang);
    const timer = window.setTimeout(() => {
      adapter.stop();
      setTestingLang(null);
    }, 5000);

    adapter.start(
      (res) => {
        setRows((prev) =>
          prev.map((r) =>
            r.lang === lang
              ? {
                  ...r,
                  testAttempted: true,
                  transcriptReturned: res.transcript || res.interimTranscript,
                  rawConfidences: res.rawConfidences,
                }
              : r
          )
        );
      },
      (err) => {
        window.clearTimeout(timer);
        setRows((prev) =>
          prev.map((r) =>
            r.lang === lang
              ? { ...r, testAttempted: true, transcriptReturned: `Error: ${err}` }
              : r
          )
        );
        setTestingLang(null);
      },
      () => {
        window.clearTimeout(timer);
        setTestingLang(null);
      }
    );
  }

  function toggleQualityPassed(lang: SupportedVoiceLang) {
    setRows((prev) => {
      const next = prev.map((r) =>
        r.lang === lang ? { ...r, qualityPassed: !r.qualityPassed } : r
      );
      const persisted: Partial<Record<SupportedVoiceLang, boolean>> = {};
      for (const r of next) {
        persisted[r.lang] = r.qualityPassed;
      }
      savePersistedQuality(persisted);
      return next;
    });
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="party-header">
        <strong>Voice Diagnostics &amp; Capability Preflight</strong>
        <button type="button" className="btn" onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide Diagnostics' : 'Open Voice Diagnostics'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: 10, fontSize: '0.88rem' }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
            <span className="tag">Network: {isOnline ? 'Online' : 'Offline'}</span>
            <span className="tag">Mic Permission: {micPermission}</span>
            <span className="tag">Web Speech API: {apiPresent ? 'Detected' : 'Unavailable'}</span>
            <span className="tag">
              Platform: {typeof navigator !== 'undefined' ? navigator.platform : 'unknown'}
            </span>
          </div>

          <div className="term-list">
            {rows.map((row) => {
              const badge =
                row.lang === 'en-IN'
                  ? 'Primary'
                  : row.qualityPassed
                    ? 'Verified Locally'
                    : 'Experimental';
              return (
                <div key={row.lang} className="term-row">
                  <div className="term-top">
                    <strong>{row.label}</strong>
                    <span
                      className={`state-badge ${
                        badge === 'Experimental' ? 'state-UNCONFIRMED' : 'state-AGREED'
                      }`}
                    >
                      {badge}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span>API: {row.apiDetected ? 'Yes' : 'No'}</span>
                    <span>Tested: {row.testAttempted ? 'Yes' : 'No'}</span>
                    <span>TTS Voices: {row.ttsVoicesCount}</span>
                    <button
                      type="button"
                      className="btn"
                      disabled={!row.apiDetected || testingLang !== null}
                      onClick={() => runFiveSecondTest(row.lang)}
                    >
                      {testingLang === row.lang ? 'Listening (5s)...' : 'Run 5s Mic Test'}
                    </button>
                    <label>
                      <input
                        type="checkbox"
                        checked={row.qualityPassed}
                        onChange={() => toggleQualityPassed(row.lang)}
                      />{' '}
                      Quality Passed
                    </label>
                  </div>
                  {row.transcriptReturned && (
                    <div className="source-quote">Returned: “{row.transcriptReturned}”</div>
                  )}
                  {row.testAttempted && (
                    <div className="source-quote">
                      Raw utterance confidence:{' '}
                      {row.rawConfidences.length > 0
                        ? row.rawConfidences.map((c) => (c === null ? 'undefined' : String(c))).join(', ')
                        : 'none returned'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
