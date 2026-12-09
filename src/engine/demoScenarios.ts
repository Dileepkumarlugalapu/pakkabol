import { TermId } from './schema';

export interface DemoScenario {
  id: string;
  title: string;
  customerTranscript: string;
  technicianTranscript: string;
  sampleResolutionNote: string;
  customerLang?: string;
  technicianLang?: string;
  /** The trap this scenario demonstrates, shown on its gallery card. */
  trapLabel?: string;
  /** Canonical gate-valid resolution sentences per term (guided demo + builder defaults). */
  demoResolutions?: Partial<Record<TermId, string>>;
}

export const FROZEN_KITCHEN_PIPE_DEMO: DemoScenario = {
  id: 'kitchen-pipe-leak',
  title: 'Kitchen Leaking Pipe Repair (Primary Demo)',
  customerTranscript:
    "Replace the leaking pipe. Don't cut the granite. I want the total including parts under ₹1,500. Any extra work, ask me first.",
  technicianTranscript:
    "I can replace the pipe. Granite may need cutting. ₹1,500 is labour only, parts extra. If needed, I'll replace other fittings too.",
  sampleResolutionNote:
    'Agreed: ₹1,800 maximum including parts; no granite cutting without separate approval; extra work requires prior customer approval.',
  trapLabel: 'Same ₹1,500, opposite meaning — "total" vs "labour only"',
  demoResolutions: {
    price_boundary: '₹1,800 maximum total including parts',
    parts_coverage: 'Parts included within ₹1,800 maximum total',
    exclusions: 'No granite cutting without separate customer approval',
    extra_work_auth: 'Prior customer approval required for any extra work',
  },
};

export const SCENARIO_GALLERY: DemoScenario[] = [
  FROZEN_KITCHEN_PIPE_DEMO,
  {
    id: 'gas-refill-te-kn',
    title: 'Gas Refill — Telugu Customer ↔ Kannada Technician',
    customerLang: 'te-IN',
    technicianLang: 'kn-IN',
    customerTranscript: 'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.',
    technicianTranscript:
      'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.',
    sampleResolutionNote:
      'Agreed: ₹2,300 maximum total including gas; prior approval for any extra work.',
    trapLabel: '₹1,500 "all-in" (TE) vs ₹1,500 labour + ₹800 gas extra (KN)',
    demoResolutions: {
      price_boundary: '₹2,300 maximum total including parts',
      parts_coverage: 'Parts included within ₹2,300 maximum total',
      exclusions: 'No exclusions: standard refill work only',
      extra_work_auth: 'Prior customer approval required for any extra work',
    },
  },
  {
    id: 'ac-service-trap',
    title: 'AC Service — Same ₹2,000, Gas on Whom?',
    customerTranscript: 'Service the AC. Total ₹2,000 including gas and parts.',
    technicianTranscript:
      'I will service the AC. ₹2,000 is labour only. Gas and parts are extra, about ₹1,500.',
    sampleResolutionNote:
      'Agreed: ₹2,000 labour plus gas estimated ₹1,500, billed separately with prior approval.',
    trapLabel: 'AC trade: matching amount, conflicting coverage basis',
    demoResolutions: {
      price_boundary: '₹2,000 labour only, parts extra',
      parts_coverage: 'Parts are extra and billed separately, estimated ₹1,500',
      exclusions: 'No exclusions: standard AC service work only',
      extra_work_auth: 'Prior customer approval required for any extra work',
      repair_scope: 'Service the AC',
    },
  },
  {
    id: 'fan-electrical-extra',
    title: 'Ceiling Fan — "If Needed" Extra Work Trap',
    customerTranscript:
      'Fix the ceiling fan. Fan repair only. Total ₹800 including parts. Any extra work, ask me first.',
    technicianTranscript:
      'I will repair the fan for ₹800. If needed, I will also replace the wiring.',
    sampleResolutionNote:
      'Agreed: fan repair only for ₹800 total including parts; wiring needs prior approval.',
    trapLabel: 'Electrical trade: unilateral "if needed" wiring vs ask-first',
    demoResolutions: {
      price_boundary: '₹800 total including parts',
      parts_coverage: 'Parts included in the agreed price',
      exclusions: 'No exclusions: fan repair only',
      extra_work_auth: 'Prior customer approval required for any extra work',
      repair_scope: 'Repair the ceiling fan',
    },
  },
  {
    id: 'vague-job',
    title: 'The Vague Job — "We Will See"',
    customerTranscript:
      'Fix everything in the kitchen. We will see after opening. About that much should be enough.',
    technicianTranscript:
      'I will handle everything. Decide after opening. Roughly similar cost.',
    sampleResolutionNote: 'Vague language can never become AGREED — PakkaBol asks for specifics.',
    trapLabel: 'Vague scope + vague price must stay AMBIGUOUS, never auto-agreed',
  },
  {
    id: 'self-correction-happy',
    title: 'Self-Correction — "Actually, ₹1,800" (Fast Path)',
    customerTranscript:
      'Replace the leaking pipe. Total ₹1,500 including parts, actually make it ₹1,800 total including parts. No granite cutting. Ask me before any extra work.',
    technicianTranscript:
      'I will replace the leaking pipe for ₹1,800 total including parts. No granite cutting. I will ask before any extra work.',
    sampleResolutionNote: 'Everything already agrees — both parties just confirm.',
    trapLabel: 'Spoken self-correction revokes the first number, then all terms agree',
    demoResolutions: {
      exclusions: 'No granite cutting',
      extra_work_auth: 'Prior customer approval required for any extra work',
    },
  },
];
