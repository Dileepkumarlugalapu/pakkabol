import { InterventionPrompt, TermId } from '../engine/schema';
import { SupportedVoiceLang } from './SpeechInputAdapter';

const TE_INTERVENTIONS: Record<TermId, string> = {
  price_boundary:
    'కస్టమర్ మరియు టెక్నీషియన్ చెప్పిన ధరలో తేడా ఉంది. మొత్తం ఖర్చు ఎంత, అందులో విడిభాగాలు కలిసి ఉన్నాయా లేదా లేబర్ మాత్రమేనా స్పష్టం చేయండి.',
  parts_coverage:
    'విడిభాగాల ఖర్చు గురించి ఇద్దరి మాటల్లో తేడా ఉంది. విడిభాగాలు ఈ ధరలో కలిసి ఉన్నాయా లేదా వేరేగా బిల్ చేస్తారా చెప్పండి.',
  exclusions:
    'పనిలో చేయకూడని మార్పులపై తేడా ఉంది. ప్రత్యేక అనుమతి లేకుండా ఏమీ కట్ చేయకూడదని ఇద్దరూ అంగీకరిస్తున్నారా?',
  extra_work_auth:
    'అదనపు పనికి ముందస్తు అనుమతి అవసరమా లేదా అనే దానిపై స్పష్టత లేదు. అదనపు పనికి ముందుగా కస్టమర్ అనుమతి తీసుకోవాలా?',
  repair_scope:
    'చేయాల్సిన పని పరిధిలో తేడా ఉంది. ఈ పనిలో సరిగ్గా ఏ రిపేర్ చేయాలో ఇద్దరూ నిర్ధారించండి.',
};

// PENDING_NATIVE_REVIEW
const KN_INTERVENTIONS: Record<TermId, string> = {
  price_boundary:
    'ಗ್ರಾಹಕರು ಮತ್ತು ತಂತ್ರಜ್ಞರು ಹೇಳಿದ ಬೆಲೆಯಲ್ಲಿ ವ್ಯತ್ಯಾಸವಿದೆ. ಒಟ್ಟು ವೆಚ್ಚ ಎಷ್ಟು ಮತ್ತು ಬಿಡಿಭಾಗಗಳು ಸೇರಿವೆಯೇ ಅಥವಾ ಲೇಬರ್ ಮಾತ್ರವೇ ಎಂದು ಸ್ಪಷ್ಟಪಡಿಸಿ.',
  parts_coverage:
    'ಬಿಡಿಭಾಗಗಳ ವೆಚ್ಚದ ಬಗ್ಗೆ ವ್ಯತ್ಯಾಸವಿದೆ. ಬಿಡಿಭಾಗಗಳು ಒಪ್ಪಿದ ಬೆಲೆಯಲ್ಲಿ ಸೇರಿವೆಯೇ ಅಥವಾ ಪ್ರತ್ಯೇಕವಾಗಿ ಬಿಲ್ ಆಗುತ್ತವೆಯೇ ತಿಳಿಸಿ.',
  exclusions:
    'ಕೆಲಸದಲ್ಲಿ ಕತ್ತರಿಸಬಾರದ ಅಥವಾ ಬದಲಾಯಿಸಬಾರದ ಭಾಗಗಳ ಬಗ್ಗೆ ವ್ಯತ್ಯಾಸವಿದೆ. ಪ್ರತ್ಯೇಕ ಅನುಮತಿ ಇಲ್ಲದೆ ಬದಲಾವಣೆ ಮಾಡುವುದಿಲ್ಲ ಎಂದು ಒಪ್ಪುತ್ತೀರಾ?',
  extra_work_auth:
    'ಹೆಚ್ಚುವರಿ ಕೆಲಸಕ್ಕೆ ಮುಂಚಿತ ಅನುಮತಿ ಬೇಕೇ ಎಂಬುದು ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ಯಾವುದೇ ಹೆಚ್ಚುವರಿ ಕೆಲಸಕ್ಕೆ ಮೊದಲು ಗ್ರಾಹಕರ ಅನುಮತಿ ಪಡೆಯಬೇಕೇ?',
  repair_scope:
    'ಮಾಡಬೇಕಾದ ಕೆಲಸದ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ವ್ಯತ್ಯಾಸವಿದೆ. ಈ ಸೇವೆಯಲ್ಲಿ ನಿಖರವಾಗಿ ಯಾವ ದುರಸ್ತಿ ಕೆಲಸಗಳು ಸೇರಿವೆ ಎಂದು ದೃಢಪಡಿಸಿ.',
};

const HI_INTERVENTIONS: Record<TermId, string> = {
  price_boundary:
    'ग्राहक और तकनीशियन द्वारा बताई गई कीमत में अंतर है। कृपया कुल राशि और यह स्पष्ट करें कि इसमें पुर्ज़े शामिल हैं या केवल लेबर चार्ज है।',
  parts_coverage:
    'पुर्ज़ों के खर्च को लेकर दोनों पक्षों में अंतर है। क्या पुर्ज़े तय कीमत में शामिल हैं या अलग से बिल किए जाएंगे?',
  exclusions:
    'काम के दौरान किन हिस्सों को नहीं काटना या बदलना है, इस पर अंतर है। क्या दोनों पक्ष बिना अनुमति बदलाव न करने पर सहमत हैं?',
  extra_work_auth:
    'अतिरिक्त काम के लिए पूर्व अनुमति की शर्त स्पष्ट नहीं है। क्या किसी भी अतिरिक्त काम से पहले ग्राहक की अनुमति आवश्यक होगी?',
  repair_scope:
    'मरम्मत के दायरे में अंतर है। कृपया स्पष्ट करें कि इस काम में ठीक-ठीक कौन-सी मरम्मत शामिल है।',
};

export function formatLocalizedIntervention(
  prompt: InterventionPrompt,
  lang: SupportedVoiceLang
): string {
  if (lang === 'te-IN') {
    return TE_INTERVENTIONS[prompt.termId];
  }
  if (lang === 'kn-IN') {
    return KN_INTERVENTIONS[prompt.termId];
  }
  if (lang === 'hi-IN') {
    return HI_INTERVENTIONS[prompt.termId];
  }
  return prompt.question;
}

export interface BilingualInterventionPair {
  english: string;
  customerPrompt: string;
  technicianPrompt: string;
}

export interface LocalizedInterventionEntry {
  termId: TermId;
  lang: SupportedVoiceLang;
  text: string;
}

/** Every localized intervention sentence, used to bind bundled audio clips to exact text. */
export function allLocalizedInterventions(): LocalizedInterventionEntry[] {
  const entries: LocalizedInterventionEntry[] = [];
  (Object.keys(TE_INTERVENTIONS) as TermId[]).forEach((termId) => {
    entries.push({ termId, lang: 'te-IN', text: TE_INTERVENTIONS[termId] });
    entries.push({ termId, lang: 'kn-IN', text: KN_INTERVENTIONS[termId] });
    entries.push({ termId, lang: 'hi-IN', text: HI_INTERVENTIONS[termId] });
  });
  return entries;
}

export function formatBilingualInterventionPair(
  prompt: InterventionPrompt,
  customerLang: SupportedVoiceLang,
  technicianLang: SupportedVoiceLang
): BilingualInterventionPair {
  return {
    english: prompt.question,
    customerPrompt: formatLocalizedIntervention(prompt, customerLang),
    technicianPrompt: formatLocalizedIntervention(prompt, technicianLang),
  };
}
