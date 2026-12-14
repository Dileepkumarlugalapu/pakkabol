import { SupportedVoiceLang } from './SpeechInputAdapter';

export type NoReadPromptKey =
  | 'agreed'
  | 'conflict'
  | 'unconfirmed'
  | 'ambiguous'
  | 'gateBlocked'
  | 'gateIncomplete'
  | 'gateClarification'
  | 'gateVerified'
  | 'confirmAsk'
  | 'listenTerms'
  | 'yourTurn'
  | 'recordConsent'
  | 'intentHelp'
  | 'intentAmbiguous'
  | 'recordingStarted'
  | 'jobOpened';

/**
 * Short, simple spoken sentences for users who cannot read the screen.
 * Every line is designed to be heard, not read — one idea per sentence.
 * Kannada lines are PENDING_NATIVE_REVIEW, like the rest of the KN lexicon.
 */
const PROMPTS: Record<string, Record<NoReadPromptKey, string>> = {
  en: {
    agreed: 'Agreed. Both people said the same thing.',
    conflict: 'Problem. Both people said different things.',
    unconfirmed: 'Not confirmed yet. One person has not said clearly.',
    ambiguous: 'Not clear. Please say clearly.',
    gateBlocked: 'Stop. The agreement does not match. Do not start work yet.',
    gateIncomplete: 'Some details are still missing.',
    gateClarification: 'Please say the details clearly.',
    gateVerified: 'Done. Both people confirmed. You may start the work.',
    confirmAsk: 'Please confirm the agreement. Say yes or no.',
    listenTerms: 'Listen carefully to both sides.',
    yourTurn: 'Your turn. Please speak now.',
    recordConsent: 'This conversation will be recorded on this phone only, as proof. Please say yes if you agree.',
    intentHelp: 'Say a question, or say: start a new recording, or say a job name to open it.',
    intentAmbiguous: 'Did you mean {names}? Say the name.',
    recordingStarted: 'Recording started for {title}.',
    jobOpened: '{title} opened.',
  },
  hi: {
    agreed: 'सहमत। दोनों ने एक ही बात कही।',
    conflict: 'समस्या है। दोनों ने अलग-अलग बात कही।',
    unconfirmed: 'अभी तय नहीं। एक व्यक्ति ने स्पष्ट नहीं कहा।',
    ambiguous: 'स्पष्ट नहीं है। कृपया स्पष्ट कहें।',
    gateBlocked: 'रुकिए। समझौता मेल नहीं खाता। अभी काम शुरू न करें।',
    gateIncomplete: 'कुछ विवरण अभी बाकी हैं।',
    gateClarification: 'कृपया विवरण स्पष्ट कहें।',
    gateVerified: 'हो गया। दोनों ने पुष्टि की। आप काम शुरू कर सकते हैं।',
    confirmAsk: 'कृपया समझौते की पुष्टि करें। हाँ या नहीं कहें।',
    listenTerms: 'दोनों पक्षों को ध्यान से सुनें।',
    yourTurn: 'आपकी बारी। अब बोलिए।',
    recordConsent: 'यह बातचीत केवल इस फोन में, सबूत के लिए रिकॉर्ड होगी। यदि सहमत हैं तो हाँ कहें।',
    intentHelp: 'प्रश्न पूछें, या कहें: नई रिकॉर्डिंग शुरू करें, या किसी जॉब का नाम कहें।',
    intentAmbiguous: 'क्या आपका मतलब {names} है? नाम कहें।',
    recordingStarted: '{title} के लिए रिकॉर्डिंग शुरू।',
    jobOpened: '{title} खोला गया।',
  },
  te: {
    agreed: 'అంగీకారం. ఇద్దరూ ఒకే మాట చెప్పారు.',
    conflict: 'సమస్య ఉంది. ఇద్దరూ వేరు వేరు మాటలు చెప్పారు.',
    unconfirmed: 'ఇంకా ధృవీకరించలేదు. ఒకరు స్పష్టంగా చెప్పలేదు.',
    ambiguous: 'స్పష్టంగా లేదు. దయచేసి స్పష్టంగా చెప్పండి.',
    gateBlocked: 'ఆగండి. ఒప్పందం సరిపోలడం లేదు. ఇంకా పని ప్రారంభించవద్దు.',
    gateIncomplete: 'కొన్ని వివరాలు ఇంకా మిగిలి ఉన్నాయి.',
    gateClarification: 'దయచేసి వివరాలు స్పష్టంగా చెప్పండి.',
    gateVerified: 'అయిపోయింది. ఇద్దరూ ధృవీకరించారు. ఇప్పుడు పని ప్రారంభించవచ్చు.',
    confirmAsk: 'దయచేసి ఒప్పందాన్ని ధృవీకరించండి. అవును లేదా కాదు అని చెప్పండి.',
    listenTerms: 'ఇద్దరి మాటలు జాగ్రత్తగా వినండి.',
    yourTurn: 'మీ వంతు. ఇప్పుడు మాట్లాడండి.',
    recordConsent: 'ఈ సంభాషణ ఈ ఫోన్‌లోనే, సాక్ష్యం కోసం రికార్డ్ అవుతుంది. అంగీకరిస్తే అవును అని చెప్పండి.',
    intentHelp: 'ప్రశ్న అడగండి, లేదా: కొత్త రికార్డింగ్ ప్రారంభించండి, లేదా జాబ్ పేరు చెప్పండి.',
    intentAmbiguous: 'మీరు అంటున్నది {names} నా? పేరు చెప్పండి.',
    recordingStarted: '{title} కోసం రికార్డింగ్ ప్రారంభించబడింది.',
    jobOpened: '{title} తెరవబడింది.',
  },
  kn: {
    // PENDING_NATIVE_REVIEW
    agreed: 'ಒಪ್ಪಿಗೆ. ಇಬ್ಬರೂ ಒಂದೇ ಮಾತು ಹೇಳಿದರು.',
    conflict: 'ಸಮಸ್ಯೆ ಇದೆ. ಇಬ್ಬರೂ ಬೇರೆ ಬೇರೆ ಮಾತು ಹೇಳಿದರು.',
    unconfirmed: 'ಇನ್ನೂ ದೃಢವಾಗಿಲ್ಲ. ಒಬ್ಬರು ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಲಿಲ್ಲ.',
    ambiguous: 'ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ.',
    gateBlocked: 'ನಿಲ್ಲಿಸಿ. ಒಪ್ಪಂದ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ. ಇನ್ನೂ ಕೆಲಸ ಪ್ರಾರಂಭಿಸಬೇಡಿ.',
    gateIncomplete: 'ಕೆಲವು ವಿವರಗಳು ಇನ್ನೂ ಬಾಕಿ ಇವೆ.',
    gateClarification: 'ದಯವಿಟ್ಟು ವಿವರಗಳನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ.',
    gateVerified: 'ಆಯಿತು. ಇಬ್ಬರೂ ದೃಢಪಡಿಸಿದರು. ಈಗ ಕೆಲಸ ಪ್ರಾರಂಭಿಸಬಹುದು.',
    confirmAsk: 'ದಯವಿಟ್ಟು ಒಪ್ಪಂದವನ್ನು ದೃಢಪಡಿಸಿ. ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
    listenTerms: 'ಇಬ್ಬರ ಮಾತುಗಳನ್ನು ಜಾಗ್ರತೆಯಿಂದ ಕೇಳಿ.',
    yourTurn: 'ನಿಮ್ಮ ಸರದಿ. ಈಗ ಮಾತನಾಡಿ.',
    recordConsent: 'ಈ ಸಂಭಾಷಣೆ ಈ ಫೋನ್‌ನಲ್ಲಿ ಮಾತ್ರ, ಪುರಾವೆಗಾಗಿ ರೆಕಾರ್ಡ್ ಆಗುತ್ತದೆ. ಒಪ್ಪಿದರೆ ಹೌದು ಎಂದು ಹೇಳಿ.',
    intentHelp: 'ಪ್ರಶ್ನೆ ಕೇಳಿ, ಅಥವಾ: ಹೊಸ ರೆಕಾರ್ಡಿಂಗ್ ಪ್ರಾರಂಭಿಸಿ, ಅಥವಾ ಕೆಲಸದ ಹೆಸರು ಹೇಳಿ.',
    intentAmbiguous: 'ನೀವು ಹೇಳುತ್ತಿರುವುದು {names} ನಾ? ಹೆಸರು ಹೇಳಿ.',
    recordingStarted: '{title} ಗಾಗಿ ರೆಕಾರ್ಡಿಂಗ್ ಪ್ರಾರಂಭವಾಯಿತು.',
    jobOpened: '{title} ತೆರೆಯಲಾಯಿತು.',
  },
};

function langKey(lang: SupportedVoiceLang): string {
  if (lang === 'hi-IN') return 'hi';
  if (lang === 'te-IN') return 'te';
  if (lang === 'kn-IN') return 'kn';
  return 'en';
}

export function getNoReadText(lang: SupportedVoiceLang, key: NoReadPromptKey): string {
  return PROMPTS[langKey(lang)][key];
}

export function noReadStateKey(
  state: 'AGREED' | 'CONFLICT' | 'UNCONFIRMED' | 'AMBIGUOUS'
): NoReadPromptKey {
  switch (state) {
    case 'AGREED':
      return 'agreed';
    case 'CONFLICT':
      return 'conflict';
    case 'UNCONFIRMED':
      return 'unconfirmed';
    case 'AMBIGUOUS':
      return 'ambiguous';
  }
}

export function noReadGateKey(
  status: 'VERIFIED' | 'BLOCKED' | 'INCOMPLETE' | 'NEEDS_CLARIFICATION'
): NoReadPromptKey {
  switch (status) {
    case 'VERIFIED':
      return 'gateVerified';
    case 'BLOCKED':
      return 'gateBlocked';
    case 'INCOMPLETE':
      return 'gateIncomplete';
    case 'NEEDS_CLARIFICATION':
      return 'gateClarification';
  }
}
