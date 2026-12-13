import { Party } from './schema';
import { SupportedVoiceLang } from '../voice/SpeechInputAdapter';

export interface AmbientPartyConfig {
  party: Party;
  lang: SupportedVoiceLang;
}

export interface AmbientTurnState {
  /** Party expected to speak next when script detection is ambiguous. */
  nextParty: Party;
  counts: Record<Party, number>;
}

export interface AmbientAssignment {
  party: Party;
  by: 'script' | 'alternation';
  detectedLang: SupportedVoiceLang | null;
  nextState: AmbientTurnState;
}

/**
 * Detects the script family of a transcribed segment from Unicode ranges.
 * Telugu (U+0C00–0C7F), Kannada (U+0C80–U+0CFF), Devanagari (U+0900–U+097F),
 * Latin (A–Z). Mixed segments resolve to the first Indic script present.
 */
export function detectSegmentLang(text: string): SupportedVoiceLang | null {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te-IN';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[A-Za-z]/.test(text)) return 'en-IN';
  return null;
}

function otherParty(party: Party): Party {
  return party === 'customer' ? 'technician' : 'customer';
}

/**
 * Assigns one continuous-recording segment to a party.
 * Precedence: unambiguous script match (unique party for that script family)
 * wins over alternation; otherwise strict turn alternation from `nextParty`.
 * This is a suggestion mechanism only — the spoken readback + voice consent
 * downstream remain the authority before any agreement can unlock.
 */
export function assignSegment(
  text: string,
  parties: [AmbientPartyConfig, AmbientPartyConfig],
  state: AmbientTurnState
): AmbientAssignment {
  const detectedLang = detectSegmentLang(text);
  let party: Party | undefined;
  let by: AmbientAssignment['by'] = 'alternation';

  if (detectedLang) {
    const candidates = parties.filter((p) =>
      detectedLang === 'en-IN' || detectedLang === 'en-US'
        ? p.lang === 'en-IN' || p.lang === 'en-US'
        : p.lang === detectedLang
    );
    if (candidates.length === 1) {
      party = candidates[0].party;
      by = 'script';
    }
  }

  if (!party) {
    party = state.nextParty;
    by = 'alternation';
  }

  const counts = { ...state.counts, [party]: (state.counts[party] ?? 0) + 1 };
  return {
    party,
    by,
    detectedLang,
    nextState: { nextParty: otherParty(party), counts },
  };
}
