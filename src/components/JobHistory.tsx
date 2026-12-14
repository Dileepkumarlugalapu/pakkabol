import type { BoundConsentRecord } from '../engine/consentBinder';
import { Party, ResolutionRecord, TermId } from '../engine/schema';
import { SupportedVoiceLang } from '../voice/SpeechInputAdapter';

export interface HistoryEntry {
  id: string;
  sessionHash: string;
  savedAtIso: string;
  customerLang: SupportedVoiceLang;
  technicianLang: SupportedVoiceLang;
  customerTranscript: string;
  technicianTranscript: string;
  resolutions: Partial<Record<TermId, ResolutionRecord>>;
  /** Hash-bound consents at verification time, so "Re-run this job" can re-verify. */
  consents?: Partial<Record<Party, BoundConsentRecord>>;
  /** Preserves the scripted-demo watermark on re-run for demo-origin cards. */
  isDemoSampleMode?: boolean;
  /** Owning job (job isolation). Undefined only for pre-jobs legacy entries (migrated on load). */
  jobId?: string;
  cardText: string;
}

interface JobHistoryProps {
  entries: HistoryEntry[];
  onLoad: (entry: HistoryEntry) => void;
  onClear: () => void;
}

export function JobHistory({ entries, onLoad, onClear }: JobHistoryProps) {
  if (entries.length === 0) return null;
  return (
    <section aria-label="Verified job history" className="card history-card">
      <div className="party-header">
        <h2 style={{ margin: 0 }}>Verified Job History ({entries.length})</h2>
        <button type="button" className="btn" onClick={onClear}>
          Clear history
        </button>
      </div>
      <p className="history-note">
        Saved on this device only. Load any card to re-run its agreement.
      </p>
      <div className="history-list">
        {entries.map((entry) => (
          <div key={entry.id} className="history-row">
            <div>
              <strong>{new Date(entry.savedAtIso).toLocaleString()}</strong>
              <span className="history-sub">
                {entry.customerLang} ↔ {entry.technicianLang} ·{' '}
                {entry.cardText.split('\n')[1] ?? 'Verified card'}
              </span>
            </div>
            <button
              type="button"
              className="btn"
              aria-label={`Reload verified job from ${entry.savedAtIso}`}
              onClick={() => onLoad(entry)}
            >
              Re-run this job
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
