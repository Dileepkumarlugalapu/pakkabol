import { allLocalizedInterventions } from './bilingualIntervention';
import { SupportedVoiceLang } from './SpeechInputAdapter';

export type StageInputLayer = 'live_mic' | 'recorded_clip' | 'offline_typed';

export interface StageBackupScenario {
  id: 'stage_conflict_1500' | 'stage_liveness_1600';
  label: string;
  customerLang: SupportedVoiceLang;
  technicianLang: SupportedVoiceLang;
  customerTranscript: string;
  technicianTranscript: string;
}

export const STAGE_CONFLICT_BACKUP: StageBackupScenario = {
  id: 'stage_conflict_1500',
  label: 'Backup 1: Stage Conflict (₹1,500 TE ↔ KN)',
  customerLang: 'te-IN',
  technicianLang: 'kn-IN',
  customerTranscript: 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.',
  technicianTranscript:
    'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.', // PENDING_NATIVE_REVIEW
};

export const STAGE_LIVENESS_1600_BACKUP: StageBackupScenario = {
  id: 'stage_liveness_1600',
  label: 'Backup 2: Liveness Proof (₹1,600 TE ↔ ₹1,500 KN)',
  customerLang: 'te-IN',
  technicianLang: 'kn-IN',
  customerTranscript: 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఆరు వందలు, అన్ని కలిపి.',
  technicianTranscript:
    'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.', // PENDING_NATIVE_REVIEW
};

export const STAGE_RESOLUTION_2300_TEXT =
  'సరే, మొత్తం రెండు వేల మూడు వందలు, అన్ని కలిపి.';

/** Real synthesised doorstep clips (system voices), played instead of routing audio through the mic. */
export const TECHNICIAN_KN_CLIP_URL = '/audio/technician_kn.m4a';
export const CUSTOMER_TE_CLIP_URL = '/audio/customer_te.m4a';

/**
 * Generic per-language bundled clips kept for the BundledAudioAdapter unit contract.
 * The app itself speaks only via exact-text clips below (never a fixed line for dynamic text).
 */
export const DEFAULT_BUNDLED_TTS_CLIPS: Partial<Record<SupportedVoiceLang, string>> = {
  'te-IN': '/audio/intervention_te_price_boundary.m4a',
  'kn-IN': '/audio/intervention_kn_price_boundary.m4a',
};

function langPrefix(lang: SupportedVoiceLang): string {
  if (lang === 'te-IN') return 'te';
  if (lang === 'kn-IN') return 'kn';
  if (lang === 'hi-IN') return 'hi';
  return 'en';
}

/** Exact localized intervention text -> real bundled clip (offline stage safety net). */
export const BUNDLED_INTERVENTION_TEXT_CLIPS: Record<string, string> =
  Object.fromEntries(
    allLocalizedInterventions().map((entry) => [
      entry.text,
      `/audio/intervention_${langPrefix(entry.lang)}_${entry.termId}.m4a`,
    ])
  );
