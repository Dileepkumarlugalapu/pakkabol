import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { VoiceDiagnostics } from './components/VoiceDiagnostics';
import { ScenarioGallery } from './components/ScenarioGallery';
import { JobHistory, HistoryEntry } from './components/JobHistory';
import { compareCommitments } from './engine/comparator';
import {
  BoundConsentRecord,
  ConsentPrompt,
  createConsentPrompt,
  invalidateStaleConsents,
  classifySpokenConsent,
  isSpokenAffirmative,
  submitConsentResponse,
  toPartyConfirmation,
} from './engine/consentBinder';
import {
  computeKeyFingerprint,
  computeProofSessionHash,
  deleteProofSession,
  getProofSessionStatus,
  hashBlobSha256,
  listProofSessions,
  ProofSegment,
  ProofSession,
  resolveProofSessionStatus,
  saveProofSession,
  signProofManifest,
  verifyProofSignature,
  verifySegmentIntegrity,
} from './voice/proofStore';
import {
  createJobRecord,
  emptySnapshot,
  JobDomain,
  JobRecord,
  JobSnapshot,
  loadActiveJobId,
  loadJobs,
  moveProofSessionToJob,
  saveActiveJobId,
  withAuditEntry,
  saveJobs,
  tagLegacyJobOwnership,
} from './engine/jobs';
import { DemoScenario, FROZEN_KITCHEN_PIPE_DEMO, SCENARIO_GALLERY } from './engine/demoScenarios';
import { extractCommitments } from './engine/extractor';
import { buildNeutralQuestion, selectNextIntervention } from './engine/intervention';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
  isResolutionValidForComparison,
} from './engine/receiptGate';
import {
  buildResolutionSentence,
  previewResolutionValidity,
  ResolutionBuilderInput,
} from './engine/resolutionBuilder';
import { assignSegment, AmbientTurnState } from './engine/ambientTurns';
import { answerQuestion } from './engine/conversationQA';
import {
  computeLedgerSummary,
  LedgerEvent,
  LedgerEventKind,
  PaymentPurpose,
  validateLedgerEvent,
} from './engine/ledger';
import { matchJobText, routeIntent, VoiceIntent } from './engine/intentRouter';
import { Party, ResolutionRecord, TermComparison, TermId } from './engine/schema';
import { formatBilingualInterventionPair } from './voice/bilingualIntervention';
import {
  getNoReadText,
  noReadGateKey,
  noReadStateKey,
} from './voice/noReadPrompts';
import { buildBilingualJobCard, getAgreementHeading } from './voice/bilingualJobCard';
import {
  clearSessionState,
  loadSessionState,
  PersistedSessionState,
  restoreSessionConsents,
  saveSessionState,
} from './voice/sessionRecovery';
import { getSpeechCapabilities } from './voice/speech';
import {
  BrowserSpeechAdapter,
  ConfidencePolicy,
  getRecordedModeBadge,
  RecordedAudioAdapter,
  SpeechInputAdapter,
  SupportedVoiceLang,
} from './voice/SpeechInputAdapter';
import { BrowserTTSAdapter, BundledAudioAdapter } from './voice/SpeechOutputAdapter';
import {
  BUNDLED_INTERVENTION_TEXT_CLIPS,
  CUSTOMER_TE_CLIP_URL,
  STAGE_CONFLICT_BACKUP,
  STAGE_LIVENESS_1600_BACKUP,
  STAGE_RESOLUTION_2300_TEXT,
  StageBackupScenario,
  TECHNICIAN_KN_CLIP_URL,
} from './voice/stageBackups';

const HISTORY_STORAGE_KEY = 'pakkabol:history:v1';
const LANG_OPTIONS: Array<{ value: SupportedVoiceLang; label: string }> = [
  { value: 'en-IN', label: 'en-IN' },
  { value: 'te-IN', label: 'te-IN (Telugu)' },
  { value: 'kn-IN', label: 'kn-IN (Kannada)' },
  { value: 'hi-IN', label: 'hi-IN (Hindi)' },
  { value: 'en-US', label: 'en-US' },
];

const LEDGER_KIND_LABELS: Record<LedgerEventKind, string> = {
  agreed: 'Agreed price',
  'payment-claimed': 'Payment claimed',
  'payment-acknowledged': 'Acknowledged',
  'payment-verified': 'Verified',
  'payment-disputed': 'Disputed',
  refund: 'Refund',
  reversal: 'Reversal',
};

const TERM_RESOLUTION_HINTS: Record<TermId, string> = {
  price_boundary:
    'State the exact amount and whether it is total including parts or labour only — e.g. "₹1,800 maximum total including parts".',
  parts_coverage:
    'Say "parts included" or "parts extra" (add the estimate amount if any).',
  exclusions:
    'Say what must not be cut or damaged — e.g. "No granite cutting without separate customer approval", or "No exclusions: standard work only".',
  extra_work_auth:
    'Say "Prior customer approval required for any extra work" or "No prior approval needed for extra work".',
  repair_scope:
    'Name the exact repair items agreed — e.g. "Replace the leaking pipe and the tap".',
};

const KN_TECHNICIAN_LINE =
  'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.';
const TE_CUSTOMER_LINE =
  'గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.';

function loadHistory(): HistoryEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
    return Array.isArray(parsed) ? parsed.filter((e) => e && e.cardText) : [];
  } catch {
    return [];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface PartyPanelProps {
  heading: string;
  accentClass: string;
  lang: SupportedVoiceLang;
  onLangChange: (lang: SupportedVoiceLang) => void;
  langAriaLabel: string;
  transcript: string;
  onTranscriptChange: (value: string) => void;
  transcriptAriaLabel: string;
  textareaId: string;
  placeholder: string;
  isRecording: boolean;
  recognitionSupported: boolean;
  speakLabel: string;
  onSpeak: () => void;
  interimText: string;
  tags: string[];
  extraButtons?: ReactNode;
}

function PartyPanel(props: PartyPanelProps) {
  return (
    <div
      className={`card ${props.accentClass}`}
      onClick={(e) => {
        // Clicking anywhere on the card focuses its transcript box (ready for dictation),
        // except when the click lands on an interactive control.
        if ((e.target as HTMLElement).closest('button, select, a')) return;
        document.getElementById(props.textareaId)?.focus();
      }}
    >
      <div className="party-header">
        <h2>{props.heading}</h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <select
            aria-label={props.langAriaLabel}
            className="lang-select"
            value={props.lang}
            onChange={(e) => props.onLangChange(e.target.value as SupportedVoiceLang)}
          >
            {LANG_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`btn ${props.isRecording ? 'btn-record' : props.accentClass === 'card-customer' ? 'btn-customer' : 'btn-tech'}`}
            onClick={props.onSpeak}
            disabled={!props.recognitionSupported && !props.isRecording}
          >
            <span aria-hidden="true">{props.isRecording ? '■' : '🎙'}</span>
            {props.isRecording ? 'Stop Recording' : props.speakLabel}
          </button>
          {props.extraButtons}
        </div>
      </div>
      <textarea
        id={props.textareaId}
        aria-label={props.transcriptAriaLabel}
        className="textarea"
        placeholder={props.placeholder}
        value={props.transcript}
        onChange={(e) => props.onTranscriptChange(e.target.value)}
      />
      {props.isRecording && props.interimText && <div className="interim">Listening: {props.interimText}</div>}
      <div className="extracted-tags">
        {props.tags.map((tag, i) => (
          <span className="tag" key={i}>
            {tag}
          </span>
        ))}
      </div>
      <p className="mic-hint">
        Mic captures in <strong>{props.lang}</strong> only. No mic? Use Wispr Flow dictation into this box, a clip, or type — then edit freely.
      </p>
    </div>
  );
}

export default function App() {
  const capabilities = useMemo(() => getSpeechCapabilities(), []);

  const [customerLang, setCustomerLang] = useState<SupportedVoiceLang>('en-IN');
  const [technicianLang, setTechnicianLang] = useState<SupportedVoiceLang>('en-IN');
  const [customerTranscript, setCustomerTranscript] = useState('');
  const [technicianTranscript, setTechnicianTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [recordingParty, setRecordingParty] = useState<Party | 'resolution' | 'consent' | 'ask' | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [lowConfidencePrompt, setLowConfidencePrompt] = useState<string | null>(null);
  const [pendingReadbackConsent, setPendingReadbackConsent] = useState<{
    amount: number;
    prompt: string;
  } | null>(null);
  const [confidencePolicy] = useState<ConfidencePolicy>('readback_only');
  const [ttsFallbackNotice, setTtsFallbackNotice] = useState<string | null>(null);
  const [isDemoSampleMode, setIsDemoSampleMode] = useState(false);
  const [isRecordedAudioMode, setIsRecordedAudioMode] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isSynthesisedClip, setIsSynthesisedClip] = useState(false);
  const [recordedParty, setRecordedParty] = useState<Party | null>(null);
  const [isProjectorView, setIsProjectorView] = useState(false);
  const [noReadMode, setNoReadMode] = useState(false);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [pendingRecovery, setPendingRecovery] = useState<PersistedSessionState | null>(() =>
    loadSessionState()
  );

  const [resolutions, setResolutions] = useState<Partial<Record<TermId, ResolutionRecord>>>({});
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [resolutionMode, setResolutionMode] = useState<'builder' | 'free'>('builder');
  const [resolutionTarget, setResolutionTarget] = useState<TermId | null>(null);
  const [resCustomerAck, setResCustomerAck] = useState(false);
  const [resTechAck, setResTechAck] = useState(false);
  const [resolutionError, setResolutionError] = useState<string | null>(null);

  const [bAmount, setBAmount] = useState('');
  const [bBasis, setBBasis] = useState<'total' | 'labour_only'>('total');
  const [bCap, setBCap] = useState(false);
  const [bPartsIncluded, setBPartsIncluded] = useState(true);
  const [bPartsEstimate, setBPartsEstimate] = useState('');
  const [bPriorApproval, setBPriorApproval] = useState(true);
  const [bFreeText, setBFreeText] = useState('');

  const [consents, setConsents] = useState<Partial<Record<Party, BoundConsentRecord>>>({});
  const [activeConsentPrompt, setActiveConsentPrompt] = useState<ConsentPrompt | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);

  const [guidedRunning, setGuidedRunning] = useState(false);
  const [guidedCaption, setGuidedCaption] = useState<string | null>(null);
  const [guidedStepLabel, setGuidedStepLabel] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [ambientActive, setAmbientActive] = useState(false);
  const [ambientExpected, setAmbientExpected] = useState<Party>('customer');
  const [ambientLiveText, setAmbientLiveText] = useState('');
  const [ambientLog, setAmbientLog] = useState<
    Array<{ party: Party; text: string; by: 'script' | 'alternation' }>
  >([]);
  const [askText, setAskText] = useState('');
  const [askAnswer, setAskAnswer] = useState<string | null>(null);
  const [ledgerAmount, setLedgerAmount] = useState('');
  const [ledgerKind, setLedgerKind] = useState<'agreed' | 'payment-claimed' | 'refund'>('payment-claimed');
  const [ledgerPurpose, setLedgerPurpose] = useState<PaymentPurpose>('partial');
  const [ledgerBasis, setLedgerBasis] = useState<'total' | 'labour_only' | 'estimate'>('total');
  const [ledgerScopeItem, setLedgerScopeItem] = useState('');
  const [ledgerNote, setLedgerNote] = useState('');
  const [jobs, setJobs] = useState<JobRecord[]>(() => loadJobs());
  const [activeJobId, setActiveJobId] = useState<string>(() => loadActiveJobId(loadJobs()) ?? '');
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobDomain, setNewJobDomain] = useState<JobDomain>('repair');
  const [newJobCounterparty, setNewJobCounterparty] = useState('');
  const [universalBusy, setUniversalBusy] = useState(false);
  const [universalLiveText, setUniversalLiveText] = useState('');

  const voiceRef = useRef<SpeechInputAdapter | null>(null);
  const customerTranscriptRef = useRef(customerTranscript);
  const technicianTranscriptRef = useRef(technicianTranscript);
  const resolutionDraftRef = useRef(resolutionDraft);
  const resolutionsRef = useRef(resolutions);
  const consentsRef = useRef(consents);
  const activeConsentPromptRef = useRef(activeConsentPrompt);
  const guidedTokenRef = useRef(0);
  const guidedAutoStartedRef = useRef(false);
  const noReadTermSpokenRef = useRef('');
  const noReadGateSpokenRef = useRef('');
  const noReadConsentSpokenRef = useRef<string | null>(null);
  const ambientActiveRef = useRef(false);
  const ambientExpectedRef = useRef<Party>('customer');
  const ambientTurnStateRef = useRef<AmbientTurnState>({
    nextParty: 'customer',
    counts: { customer: 0, technician: 0 },
  });
  const ambientSegmentRef = useRef('');
  const ambientRestartCountRef = useRef(0);
  const ambientAdvanceScheduledRef = useRef(false);
  const universalTokenRef = useRef(0);
  const jobsRef = useRef<JobRecord[]>(jobs);
  const activeJobIdRef = useRef<string>(activeJobId);
  const resolutionDraftsRef = useRef<Partial<Record<TermId, string>>>({});
  const [lastTermSeen, setLastTermSeen] = useState<TermId | null>(null);
  const ambientLastActivityRef = useRef(0);
  const ambientAdvanceRef = useRef<() => Promise<void>>(async () => undefined);
  const ambientConsentStepRef = useRef<Party | null>(null);
  const ambientSegmentsRef = useRef<ProofSegment[]>([]);
  const ambientStreamRef = useRef<MediaStream | null>(null);
  const ambientTurnRecorderRef = useRef<{
    recorder: MediaRecorder;
    chunks: BlobPart[];
  } | null>(null);
  const ambientSessionStartPerfRef = useRef(0);
  const ambientSessionIdRef = useRef<string | null>(null);
  const ambientTurnStartPerfRef = useRef(0);
  const ambientSegmentStartMsRef = useRef(0);
  const proofPlayEndSecRef = useRef<number | null>(null);
  const proofAudioRef = useRef<HTMLAudioElement | null>(null);
  const [proofSession, setProofSession] = useState<ProofSession | null>(null);
  const [savedProofSessions, setSavedProofSessions] = useState<ProofSession[]>([]);
  const [proofAudioUrl, setProofAudioUrl] = useState<string | null>(null);
  customerTranscriptRef.current = customerTranscript;
  technicianTranscriptRef.current = technicianTranscript;
  resolutionDraftRef.current = resolutionDraft;
  resolutionsRef.current = resolutions;
  consentsRef.current = consents;
  activeConsentPromptRef.current = activeConsentPrompt;
  jobsRef.current = jobs;
  activeJobIdRef.current = activeJobId;
  ambientAdvanceRef.current = advanceAmbientTurn;

  const ttsRef = useRef<BrowserTTSAdapter | null>(null);
  if (!ttsRef.current && typeof window !== 'undefined') {
    ttsRef.current = new BrowserTTSAdapter(
      undefined,
      new BundledAudioAdapter({}, undefined, BUNDLED_INTERVENTION_TEXT_CLIPS)
    );
  }

  const customerCommitments = useMemo(
    () => extractCommitments('customer', customerTranscript),
    [customerTranscript]
  );
  const technicianCommitments = useMemo(
    () => extractCommitments('technician', technicianTranscript),
    [technicianTranscript]
  );
  const comparisons: TermComparison[] = useMemo(
    () => compareCommitments(customerCommitments, technicianCommitments),
    [customerCommitments, technicianCommitments]
  );
  const comparisonsRef = useRef(comparisons);
  comparisonsRef.current = comparisons;

  const activeIntervention = useMemo(
    () =>
      selectNextIntervention(comparisons, resolutions, (c, r) =>
        isResolutionValidForComparison(c, r, resolutions)
      ),
    [comparisons, resolutions]
  );

  const currentHash = useMemo(
    () =>
      computeSessionHash(
        customerTranscript,
        technicianTranscript,
        resolutions as Record<string, ResolutionRecord>
      ),
    [customerTranscript, technicianTranscript, resolutions]
  );
  const currentHashRef = useRef(currentHash);
  currentHashRef.current = currentHash;

  const validConsents = useMemo(
    () => invalidateStaleConsents(consents, currentHash),
    [consents, currentHash]
  );
  const confirmation = useMemo(
    () => toPartyConfirmation(validConsents, currentHash),
    [validConsents, currentHash]
  );
  const gateResult = useMemo(
    () =>
      evaluateReceiptGate({
        customerTranscript,
        technicianTranscript,
        comparisons,
        resolutions,
        confirmation,
      }),
    [customerTranscript, technicianTranscript, comparisons, resolutions, confirmation]
  );

  const verifiedCardText = useMemo(() => {
    if (!gateResult.canIssueVerifiedCard) return null;
    const base = buildBilingualJobCard({ comparisons, resolutions, customerLang, technicianLang });
    // Scripted/demo-origin cards are watermarked so a shared card can never masquerade as a real agreement.
    return isDemoSampleMode ? `${base}\n[Scripted demo — not a real customer agreement]` : base;
  }, [gateResult.canIssueVerifiedCard, comparisons, resolutions, customerLang, technicianLang, isDemoSampleMode]);

  function isValidResolution(comp: TermComparison): boolean {
    return isResolutionValidForComparison(comp, resolutions[comp.termId], resolutions);
  }

  const agreedCount = comparisons.filter(
    (c) => c.state === 'AGREED' || isValidResolution(c)
  ).length;
  const hasCustomer = customerTranscript.trim().length > 0;
  const hasTechnician = technicianTranscript.trim().length > 0;
  const hasBothStatements = hasCustomer && hasTechnician;

  const cAmt = customerCommitments.price.amount.value;
  const tAmt = technicianCommitments.price.amount.value;
  let riskText: string | null = null;
  if (cAmt !== null && tAmt !== null) {
    if (cAmt !== tAmt) {
      riskText = `₹${Math.abs(cAmt - tAmt).toLocaleString('en-IN')} price gap`;
    } else if (
      comparisons.some(
        (c) => (c.termId === 'price_boundary' || c.termId === 'parts_coverage') && c.state !== 'AGREED' && !isValidResolution(c)
      )
    ) {
      riskText = `₹${cAmt.toLocaleString('en-IN')} at stake`;
    }
  } else if ((cAmt ?? tAmt) !== null && comparisons.some((c) => c.state === 'CONFLICT')) {
    riskText = `₹${(cAmt ?? tAmt)!.toLocaleString('en-IN')} at stake`;
  }

  const targetComp: TermComparison | undefined = (() => {
    const wanted = resolutionTarget ?? activeIntervention?.termId ?? null;
    if (!wanted) return undefined;
    const comp = comparisons.find((c) => c.termId === wanted);
    if (!comp) return undefined;
    if (comp.state === 'AGREED' || isValidResolution(comp)) {
      return activeIntervention
        ? comparisons.find((c) => c.termId === activeIntervention.termId)
        : undefined;
    }
    return comp;
  })();

  // Per-term free-text drafts (adjust-state-during-render): switching terms stores the
  // outgoing draft and loads the incoming term's draft, so a sentence can never carry
  // into the wrong term's resolution box. Runs synchronously during render — no effect races.
  const currentTermId = targetComp?.termId ?? null;
  if (currentTermId !== lastTermSeen) {
    if (lastTermSeen && currentTermId) {
      resolutionDraftsRef.current[lastTermSeen] = resolutionDraftRef.current;
      const nextDraft = resolutionDraftsRef.current[currentTermId] ?? '';
      if (resolutionDraft !== nextDraft) setResolutionDraft(nextDraft);
      if (resCustomerAck) setResCustomerAck(false);
      if (resTechAck) setResTechAck(false);
      if (resolutionError) setResolutionError(null);
    }
    setLastTermSeen(currentTermId);
  }

  const targetBilingual = useMemo(
    () =>
      targetComp
        ? formatBilingualInterventionPair(
            {
              termId: targetComp.termId,
              customerSummary: targetComp.customerPosition,
              technicianSummary: targetComp.technicianPosition,
              question: buildNeutralQuestion(targetComp),
            },
            customerLang,
            technicianLang
          )
        : null,
    [targetComp, customerLang, technicianLang]
  );

  const builderInput: ResolutionBuilderInput = {
    amount: bAmount ? Number(bAmount) : null,
    basis: bBasis,
    isCap: bCap,
    partsIncluded: bPartsIncluded,
    partsEstimate: bPartsEstimate ? Number(bPartsEstimate) : null,
    priorApproval: bPriorApproval,
    freeText: bFreeText || resolutionDraft,
  };
  const builderSentence = targetComp
    ? buildResolutionSentence(targetComp.termId, builderInput)
    : '';
  const effectiveSentence =
    resolutionMode === 'builder' ? builderSentence.trim() : resolutionDraft.trim();
  const previewValid = targetComp
    ? previewResolutionValidity(targetComp, effectiveSentence, resolutions)
    : false;

  // Sync builder defaults whenever the targeted term changes.
  // Seed from already-saved resolutions first (e.g. parts builder inherits the agreed
  // ₹1,800 price), so the builder can never resurrect a superseded source amount.
  useEffect(() => {
    if (!targetComp) return;
    // Per-term free-text drafts: switching terms must never carry one term's sentence
    // into another term's resolution box (a price sentence in Exclusions is invalid).
    // Per-term draft swap is handled during render (see lastTermSeen below), not here.
    const cust = customerCommitments;
    const tech = technicianCommitments;
    const savedOwn = resolutions[targetComp.termId]
      ? extractCommitments('customer', resolutions[targetComp.termId]!.resolvedSummary)
      : null;
    const savedPrice = resolutions.price_boundary
      ? extractCommitments('customer', resolutions.price_boundary.resolvedSummary)
      : null;
    setBAmount(
      String(
        savedOwn?.price.amount.value ??
          savedPrice?.price.amount.value ??
          tech.price.amount.value ??
          cust.price.amount.value ??
          ''
      )
    );
    const savedBasis = savedOwn?.price.basis.value;
    const basis =
      savedBasis === 'total' || savedBasis === 'labour_only'
        ? savedBasis
        : tech.price.basis.value !== 'unknown' && tech.price.basis.value !== 'estimate'
          ? tech.price.basis.value
          : cust.price.basis.value !== 'unknown' && cust.price.basis.value !== 'estimate'
            ? cust.price.basis.value
            : 'total';
    setBBasis(basis === 'labour_only' ? 'labour_only' : 'total');
    setBCap(Boolean(savedOwn?.price.isCap.value ?? (cust.price.isCap.value || tech.price.isCap.value)));
    setBPartsIncluded(
      savedOwn?.price.partsIncluded.value ??
        savedPrice?.price.partsIncluded.value ??
        tech.price.partsIncluded.value ??
        cust.price.partsIncluded.value ??
        true
    );
    setBPartsEstimate(
      String(
        savedOwn?.price.partsEstimate?.value ??
          tech.price.partsEstimate?.value ??
          cust.price.partsEstimate?.value ??
          ''
      )
    );
    setBPriorApproval(savedOwn?.extraWork.priorApprovalRequired.value ?? true);
    const scenario = SCENARIO_GALLERY.find((s) => s.id === activeScenarioId);
    if (targetComp.termId === 'exclusions') {
      setBFreeText(
        savedOwn?.rawTranscript ??
          scenario?.demoResolutions?.exclusions ??
          (targetComp.customerPosition.toLowerCase().includes('granite')
            ? 'No granite cutting without separate customer approval'
            : 'No exclusions: standard work only')
      );
    } else if (targetComp.termId === 'repair_scope') {
      setBFreeText(
        savedOwn?.rawTranscript ??
          scenario?.demoResolutions?.repair_scope ??
          (cust.work.repairItems.value.length
            ? `Repair: ${cust.work.repairItems.value.map((s) => s.replace(/_/g, ' ')).join(', ')}`
            : '')
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetComp?.termId]);

  // Auto-save verified cards to on-device history.
  useEffect(() => {
    if (!gateResult.canIssueVerifiedCard || !verifiedCardText) return;
    setHistory((prev) => {
      const existingIdx = prev.findIndex(
        (e) =>
          e.sessionHash === currentHash &&
          (e.jobId ?? '') === (activeJobIdRef.current ?? '')
      );
      if (existingIdx >= 0) {
        // Already saved: only upgrade the demo flag if it changed (older entries may lack it).
        if (prev[existingIdx].isDemoSampleMode === isDemoSampleMode) return prev;
        const next = prev.map((e, i) =>
          i === existingIdx ? { ...e, isDemoSampleMode } : e
        );
        try {
          window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      }
      const entry: HistoryEntry = {
        id: `${currentHash}-${Date.now()}`,
        sessionHash: currentHash,
        savedAtIso: new Date().toISOString(),
        customerLang,
        technicianLang,
        customerTranscript,
        technicianTranscript,
        resolutions,
        consents: invalidateStaleConsents(consentsRef.current, currentHash),
        isDemoSampleMode,
        jobId: activeJobIdRef.current || undefined,
        cardText: verifiedCardText,
      };
      const next = [entry, ...prev].slice(0, 10);
      try {
        window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors; history is a convenience, not the gate.
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateResult.canIssueVerifiedCard, currentHash, isDemoSampleMode]);

  // Stop all speech/recording when the app unmounts.
  useEffect(() => {
    return () => {
      guidedTokenRef.current += 1;
      voiceRef.current?.stop();
      ttsRef.current?.stop();
    };
  }, []);

  function currentSnapshot(): JobSnapshot {
    return {
      customerLang,
      technicianLang,
      customerTranscript: customerTranscriptRef.current,
      technicianTranscript: technicianTranscriptRef.current,
      resolutions: resolutionsRef.current,
      consents: consentsRef.current,
      proofSessionId: proofSession?.id ?? null,
    };
  }

  function applySnapshot(snapshot: JobSnapshot, proofs: ProofSession[] = savedProofSessions) {
    setCustomerLang(snapshot.customerLang);
    setTechnicianLang(snapshot.technicianLang);
    setCustomerTranscript(snapshot.customerTranscript);
    customerTranscriptRef.current = snapshot.customerTranscript;
    setTechnicianTranscript(snapshot.technicianTranscript);
    technicianTranscriptRef.current = snapshot.technicianTranscript;
    setResolutions(snapshot.resolutions);
    resolutionsRef.current = snapshot.resolutions;
    setConsents(snapshot.consents);
    consentsRef.current = snapshot.consents;
    setActiveConsentPrompt(null);
    activeConsentPromptRef.current = null;
    const sp = snapshot.proofSessionId
      ? proofs.find((s) => s.id === snapshot.proofSessionId) ?? null
      : null;
    setProofSession(sp);
    setProofAudioUrl(sp?.blob ? URL.createObjectURL(sp.blob) : null);
    setResolutionTarget(null);
    setResolutionDraft('');
    resolutionDraftRef.current = '';
    resolutionDraftsRef.current = {};
    setLastTermSeen(null);
    setResCustomerAck(false);
    setResTechAck(false);
    setResolutionError(null);
  }

  function persistJobsWithCurrentSnapshot(): JobRecord[] {
    const nowIso = new Date().toISOString();
    const next = jobsRef.current.map((j) =>
      j.id === activeJobIdRef.current
        ? { ...j, snapshot: currentSnapshot(), updatedAtIso: nowIso }
        : j
    );
    saveJobs(next);
    setJobs(next);
    return next;
  }

  function switchJob(nextId: string) {
    const target = jobsRef.current.find((j) => j.id === nextId);
    if (!target || nextId === activeJobIdRef.current) return;
    stopGuided();
    stopAmbient(false, 'interrupted');
    stopActiveVoice();
    persistJobsWithCurrentSnapshot();
    applySnapshot(target.snapshot);
    setActiveJobId(nextId);
    activeJobIdRef.current = nextId;
    saveActiveJobId(nextId);
    try {
      window.scrollTo({ top: 0 });
    } catch {
      // Ignore scroll failures in exotic environments
    }
  }

  function createJobWith(title: string, domain: JobDomain, counterparty: string): JobRecord {
    stopGuided();
    stopAmbient(false, 'interrupted');
    stopActiveVoice();
    const withCurrent = persistJobsWithCurrentSnapshot();
    const rec = createJobRecord({ title, domain, counterparty });
    const next = [...withCurrent, rec];
    saveJobs(next);
    setJobs(next);
    applySnapshot(rec.snapshot);
    setActiveJobId(rec.id);
    activeJobIdRef.current = rec.id;
    saveActiveJobId(rec.id);
    return rec;
  }

  function createJob() {
    const title = newJobTitle.trim();
    if (!title) return;
    createJobWith(title, newJobDomain, newJobCounterparty);
    setNewJobTitle('');
    setNewJobCounterparty('');
    setNewJobDomain('repair');
  }

  function toggleArchiveJob(job: JobRecord) {
    const nowIso = new Date().toISOString();
    const next = jobsRef.current.map((j) =>
      j.id === job.id
        ? {
            ...j,
            status: j.status === 'archived' ? ('active' as const) : ('archived' as const),
            updatedAtIso: nowIso,
            auditTrail: [
              ...j.auditTrail,
              {
                atIso: nowIso,
                action: j.status === 'archived' ? 'restored' : 'archived',
                detail: j.title,
              },
            ],
          }
        : j
    );
    saveJobs(next);
    setJobs(next);
  }

  async function moveProofToJob(session: ProofSession, toJobId: string) {
    const result = moveProofSessionToJob(jobsRef.current, session, toJobId);
    if (!result) return;
    saveJobs(result.jobs);
    setJobs(result.jobs);
    try {
      await saveProofSession(result.session);
    } catch {
      // In-memory move below still applies for this visit.
    }
    setSavedProofSessions((prev) =>
      prev.map((s) => (s.id === result.session.id ? result.session : s))
    );
    if (proofSession?.id === session.id) setProofSession(result.session);
  }

  // Mount: migrate legacy data into a default job, load proof sessions, and (when no
  // session-recovery prompt is pending) restore the active job's snapshot. Nothing
  // legacy disappears: untagged history/proof items are assigned to the legacy job.
  useEffect(() => {
    let alive = true;
    void (async () => {
      let jobsList = loadJobs();
      if (jobsList.length === 0) {
        const legacySession = loadSessionState();
        const legacyJob = createJobRecord({
          title: legacySession ? 'Migrated agreement' : 'My first job',
          domain: 'repair',
          counterparty: '',
          snapshot: legacySession
            ? {
                customerLang: legacySession.customerLang,
                technicianLang: legacySession.technicianLang,
                customerTranscript: legacySession.customerTranscript,
                technicianTranscript: legacySession.technicianTranscript,
                resolutions: legacySession.resolutions ?? {},
                consents: legacySession.consents ?? {},
                proofSessionId: null,
              }
            : emptySnapshot(),
        });
        jobsList = [legacyJob];
        saveJobs(jobsList);
      }
      const actId = loadActiveJobId(jobsList) ?? jobsList[0].id;
      setHistory((prev) => {
        if (!prev.some((h) => !h.jobId)) return prev;
        const tagged = tagLegacyJobOwnership(prev, [], actId).history;
        try {
          window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(tagged));
        } catch {
          // Ignore storage errors
        }
        return tagged;
      });
      const proofsRaw = await listProofSessions();
      const taggedProofs = tagLegacyJobOwnership([], proofsRaw, actId).proof;
      for (let i = 0; i < proofsRaw.length; i++) {
        if (!proofsRaw[i].jobId) {
          try {
            await saveProofSession(taggedProofs[i]);
          } catch {
            // Ignore per-session save failures; in-memory tagging still applies.
          }
        }
      }
      if (!alive) return;
      setJobs(jobsList);
      setActiveJobId(actId);
      activeJobIdRef.current = actId;
      saveActiveJobId(actId);
      setSavedProofSessions(taggedProofs);
      if (!pendingRecovery) {
        const activeJob = jobsList.find((j) => j.id === actId);
        if (activeJob) applySnapshot(activeJob.snapshot, taggedProofs);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (pendingRecovery) return;
    saveSessionState({
      customerLang,
      technicianLang,
      customerTranscript,
      technicianTranscript,
      resolutions,
      consents,
      isDemoSampleMode,
      isRecordedAudioMode,
      recordedAudioUrl,
      isSynthesisedClip,
      savedAtIso: new Date().toISOString(),
    });
  }, [
    pendingRecovery, customerLang, technicianLang, customerTranscript, technicianTranscript,
    resolutions, consents, isDemoSampleMode, isRecordedAudioMode, recordedAudioUrl, isSynthesisedClip,
  ]);

  function invalidateConfirmations() {
    setConsents({});
    consentsRef.current = {};
    setActiveConsentPrompt(null);
    activeConsentPromptRef.current = null;
    setConsentError(null);
  }

  function updateCustomerTranscript(next: string, fromDemo = false) {
    setCustomerTranscript(next);
    if (!fromDemo) setIsDemoSampleMode(false);
    // Any manual edit invalidates guided-demo narration (it may no longer match the gate).
    setGuidedCaption(null);
    setGuidedStepLabel(null);
    invalidateConfirmations();
  }

  function updateTechnicianTranscript(next: string, fromDemo = false, fromRecorded = false) {
    setTechnicianTranscript(next);
    if (!fromDemo) setIsDemoSampleMode(false);
    if (!fromRecorded) setIsRecordedAudioMode(false);
    setGuidedCaption(null);
    setGuidedStepLabel(null);
    invalidateConfirmations();
  }

  function stopActiveVoice() {
    if (voiceRef.current) {
      voiceRef.current.stop();
      voiceRef.current = null;
    }
    setRecordingParty(null);
    setInterimText('');
  }

  function submitBoundaryConsentText(rawResponse: string) {
    const prompt = activeConsentPromptRef.current;
    if (!prompt) return;
    const res = submitConsentResponse({
      activePrompt: prompt,
      responsePromptId: prompt.promptId,
      currentSummaryHash: currentHashRef.current,
      rawResponse,
    });
    if (!res.accepted || !res.record) {
      setConsentError(`Consent not recorded (${res.reason}).`);
      if (res.reason === 'REJECTED_BY_PARTY' || res.reason === 'PROMPT_EXPIRED' || res.reason === 'SUMMARY_HASH_MISMATCH') {
        setActiveConsentPrompt(null);
        activeConsentPromptRef.current = null;
      }
      return;
    }
    setConsentError(null);
    setConsents((prev) => {
      const next = { ...invalidateStaleConsents(prev, currentHashRef.current), [prompt.party]: res.record! };
      consentsRef.current = next;
      return next;
    });
    setActiveConsentPrompt(null);
    activeConsentPromptRef.current = null;
  }

  function appendLedgerEvent(
    input: Omit<LedgerEvent, 'id' | 'jobId' | 'atIso'>
  ): boolean {
    const jobId = activeJobIdRef.current;
    if (!jobId) return false;
    const event: LedgerEvent = {
      ...input,
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `evt-${Date.now()}`,
      jobId,
      atIso: new Date().toISOString(),
    };
    const current = jobsRef.current.find((j) => j.id === jobId)?.ledgerEvents ?? [];
    const validation = validateLedgerEvent(current, event);
    if (!validation.ok) {
      setSpeechError(validation.reason);
      return false;
    }
    setSpeechError(null);
    const nextJobs = jobsRef.current.map((j) =>
      j.id === jobId
        ? { ...j, ledgerEvents: [...(j.ledgerEvents ?? []), event], updatedAtIso: event.atIso }
        : j
    );
    saveJobs(nextJobs);
    setJobs(nextJobs);
    return true;
  }

  function recordLedgerEntry() {
    const amt = Number(ledgerAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setSpeechError('Enter a positive amount for the ledger entry.');
      return;
    }
    const common = {
      amount: amt,
      recordedBy: 'customer' as Party,
      scopeItem: ledgerScopeItem.trim() || undefined,
      note: ledgerNote.trim() || undefined,
    };
    const ok =
      ledgerKind === 'agreed'
        ? appendLedgerEvent({ ...common, kind: 'agreed', basis: ledgerBasis })
        : appendLedgerEvent({ ...common, kind: ledgerKind, purpose: ledgerPurpose });
    if (ok) {
      setLedgerAmount('');
      setLedgerNote('');
    }
  }

  function ledgerStatusAction(
    rootId: string,
    kind: 'payment-acknowledged' | 'payment-verified' | 'payment-disputed' | 'reversal'
  ) {
    const root = (jobsRef.current.find((j) => j.id === activeJobIdRef.current)?.ledgerEvents ?? []).find(
      (e) => e.id === rootId
    );
    if (!root) return;
    appendLedgerEvent({
      kind,
      amount: root.amount,
      refId: rootId,
      recordedBy: kind === 'payment-acknowledged' ? (root.recordedBy === 'customer' ? 'technician' : 'customer') : 'customer',
      proofRef:
        kind === 'payment-verified'
          ? ledgerNote.trim() || 'voice confirmation in room'
          : undefined,
      note: ledgerNote.trim() || undefined,
    });
  }

  function buildAskContext() {
    return {
      customer: customerCommitments,
      technician: technicianCommitments,
      comparisons,
      resolutions,
      gateStatus: gateResult.status,
      proofSegments: proofSession?.segments ?? ambientSegmentsRef.current,
      ledgerEvents:
        jobsRef.current.find((j) => j.id === activeJobIdRef.current)?.ledgerEvents ?? [],
    };
  }

  function startVoiceFor(target: Party | 'resolution' | 'consent' | 'ask') {
    setSpeechError(null);
    setLowConfidencePrompt(null);
    // Never let another mic steal the shared recognizer while Ambient capture is live —
    // a question during recording must not interrupt or corrupt the recording.
    if (ambientActiveRef.current) {
      setSpeechError(
        'Ambient conversation is recording. Stop it first, then use the mic buttons for a question.'
      );
      return;
    }
    if (recordingParty !== null) {
      stopActiveVoice();
      if (recordingParty === target) return;
    }
    const consentParty = activeConsentPromptRef.current?.party ?? 'customer';
    const pinnedLang =
      target === 'technician'
        ? technicianLang
        : target === 'consent'
          ? consentParty === 'technician'
            ? technicianLang
            : customerLang
          : customerLang;
    // Snapshot the pre-session base ONCE: the adapter returns its own session
    // accumulation, so joining it to the live transcript ref would duplicate text.
    const baseAtStart =
      target === 'customer'
        ? customerTranscriptRef.current
        : target === 'technician'
          ? technicianTranscriptRef.current
          : target === 'resolution'
            ? resolutionDraftRef.current
            : '';
    const adapter = new BrowserSpeechAdapter(pinnedLang, undefined, confidencePolicy);
    try {
      voiceRef.current = adapter;
      setRecordingParty(target);
      adapter.start(
        (result) => {
          setInterimText(result.interimTranscript);
          if (result.lowConfidencePrompt) {
            setLowConfidencePrompt(result.lowConfidencePrompt);
          } else {
            setLowConfidencePrompt(null);
          }
          if (result.requiresReadbackConsent && result.lowConfidenceAmount !== null) {
            setPendingReadbackConsent({
              amount: result.lowConfidenceAmount,
              prompt: result.lowConfidencePrompt ?? '',
            });
          } else if (result.transcript) {
            setPendingReadbackConsent(null);
          }
          if (target === 'ask') {
            if (result.transcript && !result.blockTranscript) {
              const heard = result.transcript.trim();
              stopActiveVoice();
              setAskText(heard);
              const answer = answerQuestion(heard, buildAskContext());
              setAskAnswer(answer);
              void speakText(answer, customerLang);
            }
            return;
          }
          if (target === 'consent') {
            if (result.transcript && !result.blockTranscript) {
              stopActiveVoice();
              submitBoundaryConsentText(result.transcript);
            }
            return;
          }
          if (result.blockTranscript || !result.transcript) return;
          const combined = [baseAtStart.trim(), result.transcript].filter(Boolean).join(' ');
          if (target === 'customer') {
            updateCustomerTranscript(combined);
          } else if (target === 'technician') {
            updateTechnicianTranscript(combined);
          } else {
            setResolutionDraft(combined);
            resolutionDraftRef.current = combined;
          }
        },
        (msg) => {
          setSpeechError(msg);
          setRecordingParty(null);
          setInterimText('');
        },
        () => {
          setRecordingParty(null);
          setInterimText('');
        }
      );
    } catch {
      setSpeechError('Could not start microphone capture. Check browser permissions.');
      setRecordingParty(null);
    }
  }

  // --- Ambient Conversation Mode (one-tap continuous capture) ---
  // Press once: the app prompts each party by voice, listens with that party's pinned
  // language, ends the turn after ~1.8s of silence, assigns the segment (script match
  // first, turn alternation otherwise), then prompts the next party. No per-turn tapping.
  function ambientLangFor(party: Party): SupportedVoiceLang {
    return party === 'customer' ? customerLang : technicianLang;
  }

  function newProofSessionId(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `proof-${Date.now()}`;
  }

  /** Incrementally persists segments as they complete, so a reload/interruption mid-session
   *  never loses already-captured proof (marked incomplete until finalized). */
  async function persistDraftProof() {
    const id = ambientSessionIdRef.current;
    if (!id || ambientSegmentsRef.current.length === 0) return;
    const savedAtIso = new Date().toISOString();
    const segs = ambientSegmentsRef.current;
    const draft: ProofSession = {
      id,
      jobId: activeJobIdRef.current || undefined,
      savedAtIso,
      mimeType: segs.find((s) => s.blob)?.blob?.type ?? 'audio/webm',
      segments: segs,
      sessionHash: computeProofSessionHash(segs, savedAtIso),
      complete: false,
      status: 'interrupted',
    };
    try {
      await saveProofSession(draft);
      setSavedProofSessions(await listProofSessions());
    } catch {
      // In-memory segments still finalize on Stop if storage is unavailable.
    }
  }

  async function stopTurnRecorder(): Promise<Blob | null> {
    const cur = ambientTurnRecorderRef.current;
    if (!cur) return null;
    ambientTurnRecorderRef.current = null;
    const { recorder, chunks } = cur;
    const toBlob = () =>
      chunks.length > 0 ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null;
    if (recorder.state === 'inactive') return toBlob();
    return await new Promise<Blob | null>((resolve) => {
      recorder.onstop = () => resolve(toBlob());
      try {
        recorder.stop();
      } catch {
        resolve(toBlob());
      }
    });
  }

  async function flushAmbientSegment(
    kind: 'consent' | 'conversation' = 'conversation'
  ): Promise<ReturnType<typeof assignSegment> | null> {
    const text = ambientSegmentRef.current.trim();
    if (!text) return null;
    const assignment = assignSegment(
      text,
      [
        { party: 'customer', lang: customerLang },
        { party: 'technician', lang: technicianLang },
      ],
      ambientTurnStateRef.current
    );
    ambientTurnStateRef.current = assignment.nextState;
    ambientRestartCountRef.current = 0;
    const endMs = performance.now() - ambientSessionStartPerfRef.current;
    const seg: ProofSegment = {
      party: assignment.party,
      kind,
      text,
      startMs: ambientSegmentStartMsRef.current,
      endMs,
      by: assignment.by,
    };
    // Per-turn recorder: stop it here so this segment owns a complete, playable audio file.
    const blob = await stopTurnRecorder();
    if (blob && blob.size > 0) {
      seg.blob = blob;
      try {
        seg.segmentHash = await hashBlobSha256(blob);
      } catch {
        // Segment remains playable; session manifest still seals its metadata.
      }
    }
    ambientSegmentsRef.current = [...ambientSegmentsRef.current, seg];
    void persistDraftProof();
    // Consent segments are proof only — they never enter the agreement transcripts.
    if (kind === 'conversation') {
      if (assignment.party === 'customer') {
        updateCustomerTranscript([customerTranscriptRef.current.trim(), text].filter(Boolean).join(' '));
      } else {
        updateTechnicianTranscript([technicianTranscriptRef.current.trim(), text].filter(Boolean).join(' '));
      }
    }
    setAmbientLog((prev) =>
      [...prev, { party: assignment.party, text, by: assignment.by }].slice(-8)
    );
    ambientSegmentRef.current = '';
    setAmbientLiveText('');
    return assignment;
  }

  async function startAmbientTurn(
    party: Party,
    kind: 'consent' | 'conversation' = 'conversation'
  ) {
    if (!ambientActiveRef.current) return;
    setAmbientExpected(party);
    ambientExpectedRef.current = party;
    if (voiceRef.current) {
      voiceRef.current.stop();
      voiceRef.current = null;
    }
    const lang = ambientLangFor(party);
    // Discard any stale recorder from an interrupted previous turn, then speak the prompt
    // BEFORE opening mic/recorder so prompts are never transcribed or recorded.
    if (ambientTurnRecorderRef.current) {
      void stopTurnRecorder();
    }
    await speakText(getNoReadText(lang, kind === 'consent' ? 'recordConsent' : 'yourTurn'), lang);
    if (!ambientActiveRef.current) return;
    ambientSegmentRef.current = '';
    ambientLastActivityRef.current = Date.now();
    ambientTurnStartPerfRef.current = performance.now();
    ambientSegmentStartMsRef.current = performance.now() - ambientSessionStartPerfRef.current;
    // Fresh recorder for this turn only: each proof segment owns a complete audio file,
    // immune to pause/resume timeline drift in continuous recording.
    if (ambientStreamRef.current && typeof MediaRecorder !== 'undefined') {
      try {
        const recorder = new MediaRecorder(ambientStreamRef.current);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };
        ambientTurnRecorderRef.current = { recorder, chunks };
        recorder.start(250);
      } catch {
        ambientTurnRecorderRef.current = null;
      }
    }
    const adapter = new BrowserSpeechAdapter(lang, undefined, confidencePolicy);
    voiceRef.current = adapter;
    try {
      adapter.start(
        (result) => {
          ambientLastActivityRef.current = Date.now();
          ambientRestartCountRef.current = 0;
          const heard = result.transcript || result.interimTranscript;
          // Finals are preferred, but Chrome often holds short answers ("Yes") as interim
          // and never finalizes them promptly — fall back to the interim text as the segment.
          if (result.transcript) ambientSegmentRef.current = result.transcript;
          else if (heard) ambientSegmentRef.current = heard;
          setAmbientLiveText(result.interimTranscript || result.transcript);
          // Consent turns answer immediately on a clear yes/no — do not wait for silence.
          if (ambientConsentStepRef.current && heard && !ambientAdvanceScheduledRef.current) {
            const cls = classifySpokenConsent(heard);
            if (cls === 'yes' || cls === 'no') {
              ambientAdvanceScheduledRef.current = true;
              ambientSegmentRef.current = heard;
              window.setTimeout(() => {
                ambientAdvanceScheduledRef.current = false;
                void ambientAdvanceRef.current();
              }, 600);
            }
          }
        },
        (msg) => {
          setSpeechError(msg);
          stopAmbient(false, 'interrupted');
        },
        () => {
          // Unexpected recognition end (Chrome idle/network drop): restart this turn a
          // bounded number of times instead of silently dying while UI says "listening".
          if (!ambientActiveRef.current) return;
          if (ambientRestartCountRef.current >= 10) {
            setSpeechError(
              'Speech recognition ended unexpectedly. Tap Start conversation to try again.'
            );
            stopAmbient(false, 'interrupted');
            return;
          }
          ambientRestartCountRef.current += 1;
          void startAmbientTurn(
            ambientExpectedRef.current,
            ambientConsentStepRef.current ? 'consent' : 'conversation'
          );
        }
      );
    } catch {
      setSpeechError('Could not start microphone capture. Check browser permissions.');
      stopAmbient(false, 'interrupted');
    }
  }

  async function advanceAmbientTurn() {
    if (!ambientActiveRef.current) return;
    const consentStep = ambientConsentStepRef.current;
    if (consentStep) {
      const assignment = await flushAmbientSegment('consent');
      const segText =
        ambientSegmentsRef.current[ambientSegmentsRef.current.length - 1]?.text ?? '';
      if (!assignment || !isSpokenAffirmative(segText)) {
        setSpeechError(
          classifySpokenConsent(segText) === 'no'
            ? 'Recording consent declined. Tap Start again only when both parties agree to local recording.'
            : 'Recording consent was not clearly given. Tap Start again after both parties clearly say yes to local recording.'
        );
        stopAmbient(false, 'interrupted');
        return;
      }
      if (consentStep === 'customer') {
        ambientConsentStepRef.current = 'technician';
        await startAmbientTurn('technician', 'consent');
      } else {
        ambientConsentStepRef.current = null;
        await startAmbientTurn('customer', 'conversation');
      }
      return;
    }
    const assignment = await flushAmbientSegment('conversation');
    const nextParty = assignment ? assignment.nextState.nextParty : ambientExpectedRef.current;
    await startAmbientTurn(nextParty, 'conversation');
  }

  async function finalizeProofRecording(endReason: 'complete' | 'interrupted' = 'complete') {
    // Stop any still-recording turn recorder (its unflushed segment is discarded here;
    // flushed segments already own their blobs).
    await stopTurnRecorder();
    const stream = ambientStreamRef.current;
    ambientStreamRef.current = null;
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      // Ignore track-stop failures
    }
    const segments = ambientSegmentsRef.current;
    if (segments.length === 0) return;
    const savedAtIso = new Date().toISOString();
    const firstBlobType = segments.find((s) => s.blob)?.blob?.type;
    const status = resolveProofSessionStatus(segments, endReason === 'interrupted');
    const session: ProofSession = {
      id: ambientSessionIdRef.current ?? newProofSessionId(),
      jobId: activeJobIdRef.current || undefined,
      savedAtIso,
      mimeType: firstBlobType || 'audio/webm',
      segments,
      sessionHash: computeProofSessionHash(segments, savedAtIso),
      complete: status === 'complete',
      status,
    };
    ambientSessionIdRef.current = null;
    try {
      const signed = await signProofManifest(session.sessionHash);
      if (signed) {
        session.signature = signed.signature;
        session.publicKeyJwk = signed.publicKeyJwk;
        // Anchor the device key fingerprint outside the manifest (first signing only):
        // a forged manifest with an attacker keypair then fails the fingerprint check.
        try {
          if (!window.localStorage.getItem('pakkabol:signingFingerprint')) {
            window.localStorage.setItem(
              'pakkabol:signingFingerprint',
              computeKeyFingerprint(signed.publicKeyJwk)
            );
          }
        } catch {
          // Storage unavailable — signature verification still applies via stored JWK.
        }
      }
    } catch {
      // Unsigned sessions still carry the hash seal; signature is additive authenticity.
    }
    setProofSession(session);
    setProofAudioUrl(null);
    try {
      await saveProofSession(session);
      setSavedProofSessions(await listProofSessions());
    } catch {
      // In-memory session above still lists segments for this visit if storage is unavailable.
    }
  }

  function stopAmbient(flush = true, endReason: 'complete' | 'interrupted' = 'complete') {
    const wasActive = ambientActiveRef.current;
    const kindAtStop = ambientConsentStepRef.current ? 'consent' : 'conversation';
    ambientActiveRef.current = false;
    setAmbientActive(false);
    if (voiceRef.current) {
      voiceRef.current.stop();
      voiceRef.current = null;
    }
    ambientConsentStepRef.current = null;
    setAmbientLiveText('');
    if (wasActive) {
      void (async () => {
        if (flush) await flushAmbientSegment(kindAtStop);
        await finalizeProofRecording(endReason);
      })();
    }
  }

  async function startAmbient() {
    stopActiveVoice();
    stopGuided();
    setSpeechError(null);
    ambientSegmentsRef.current = [];
    ambientSessionStartPerfRef.current = performance.now();
    ambientTurnRecorderRef.current = null;
    // Local proof recording: hold one mic stream for the session; each turn gets a fresh
    // MediaRecorder (per-segment audio files — immune to pause/resume timeline drift).
    // If MediaRecorder is unavailable, ambient transcription still works without proof audio.
    if (typeof MediaRecorder !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        ambientStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        setSpeechError(
          'Microphone permission denied — ambient recording needs mic access. Allow the mic, or use Wispr Flow dictation in the boxes above.'
        );
        return;
      }
    }
    ambientActiveRef.current = true;
    setAmbientActive(true);
    ambientSessionIdRef.current = newProofSessionId();
    ambientRestartCountRef.current = 0;
    ambientLastActivityRef.current = Date.now();
    ambientTurnStateRef.current = { nextParty: 'customer', counts: { customer: 0, technician: 0 } };
    setAmbientLog([]);
    // No consent gate: real doorstep users will not stop to grant recording permission.
    // Transparency comes from the always-visible REC indicator (panel + fixed bottom pill)
    // and audio staying on this device only.
    ambientConsentStepRef.current = null;
    await startAmbientTurn('customer', 'conversation');
  }

  async function playProofSegment(audioUrl: string | null, seg: ProofSegment) {
    // Segment-level integrity is independent of session status: verify the audio bytes
    // against their sealed hash before playing — tampered audio is never presented as proof.
    if (seg.blob && seg.segmentHash) {
      const intact = await verifySegmentIntegrity(seg);
      if (!intact) {
        setSpeechError(
          'Integrity check failed for this proof segment — audio may be altered or corrupted. Segment not played.'
        );
        return;
      }
    }
    const el = proofAudioRef.current;
    if (!el) return;
    if (seg.blob) {
      // Per-segment file: play the whole segment blob from its start.
      proofPlayEndSecRef.current = null;
      const url = URL.createObjectURL(seg.blob);
      if (el.dataset.url !== url) {
        el.src = url;
        el.dataset.url = url;
      }
      el.currentTime = 0;
      void el.play().catch(() => undefined);
      return;
    }
    if (!audioUrl) return;
    proofPlayEndSecRef.current = seg.endMs / 1000;
    if (el.dataset.url !== audioUrl) {
      el.src = audioUrl;
      el.dataset.url = audioUrl;
    }
    el.currentTime = seg.startMs / 1000;
    void el.play().catch(() => undefined);
  }

  function downloadProofSegment(seg: ProofSegment) {
    if (!seg.blob) return;
    const ext = seg.blob.type.includes('mp4')
      ? 'm4a'
      : seg.blob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    const url = URL.createObjectURL(seg.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pakkabol-proof-${seg.party}-${seg.kind}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function loadSavedProof(session: ProofSession) {
    if (session.signature && session.publicKeyJwk) {
      let anchored: string | null = null;
      try {
        anchored = window.localStorage.getItem('pakkabol:signingFingerprint');
      } catch {
        anchored = null;
      }
      if (anchored && computeKeyFingerprint(session.publicKeyJwk) !== anchored) {
        setSpeechError(
          'Proof key fingerprint mismatch — this manifest was not signed by this device key. Segments not loaded.'
        );
        return;
      }
    }
    if (session.signature) {
      const authentic = await verifyProofSignature(session);
      if (!authentic) {
        setSpeechError(
          'Proof signature invalid — this manifest may have been replaced or altered. Segments not loaded.'
        );
        return;
      }
    }
    setProofSession(session);
    setProofAudioUrl(session.blob ? URL.createObjectURL(session.blob) : null);
  }

  function downloadProofAudio(session: ProofSession) {
    if (!session.blob) return;
    const url = URL.createObjectURL(session.blob);
    const ext = session.mimeType.includes('mp4')
      ? 'm4a'
      : session.mimeType.includes('ogg')
        ? 'ogg'
        : 'webm';
    const a = document.createElement('a');
    a.href = url;
    a.download = `pakkabol-proof-${session.id.slice(0, 8)}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadProofManifest(session: ProofSession) {
    const manifest = {
      id: session.id,
      savedAtIso: session.savedAtIso,
      sessionHash: session.sessionHash,
      segments: session.segments,
    };
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pakkabol-proof-${session.id.slice(0, 8)}-manifest.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function removeProofSession(id: string) {
    try {
      await deleteProofSession(id);
    } catch {
      // Ignore storage errors; UI state below still updates.
    }
    setSavedProofSessions((prev) => prev.filter((s) => s.id !== id));
    if (proofSession?.id === id) {
      setProofSession(null);
      setProofAudioUrl(null);
    }
  }

  /** One-shot listen for the universal mic: resolves with the final (or stable interim) transcript. */
  async function listenOnce(lang: SupportedVoiceLang): Promise<string> {
    const token = ++universalTokenRef.current;
    return await new Promise<string>((resolve) => {
      let settled = false;
      let lastText = '';
      let lastActivity = Date.now();
      let timer = 0;
      const adapter = new BrowserSpeechAdapter(lang, undefined, confidencePolicy);
      voiceRef.current = adapter;
      const finish = (val: string) => {
        if (settled) return;
        settled = true;
        window.clearInterval(timer);
        try {
          adapter.stop();
        } catch {
          // Ignore stop failures on already-ended recognizers
        }
        if (voiceRef.current === adapter) voiceRef.current = null;
        resolve(val);
      };
      timer = window.setInterval(() => {
        if (token !== universalTokenRef.current) {
          finish('');
          return;
        }
        if (lastText && Date.now() - lastActivity > 1500) finish(lastText);
        else if (!lastText && Date.now() - lastActivity > 12000) finish('');
      }, 250);
      try {
        adapter.start(
          (result) => {
            const heard = result.transcript || result.interimTranscript;
            if (heard) {
              lastText = result.transcript || heard;
              lastActivity = Date.now();
              setUniversalLiveText(heard);
            }
          },
          () => finish(''),
          () => {
            // Recognition ended on its own: use whatever was heard so far.
            finish(lastText);
          }
        );
      } catch {
        finish('');
      }
    });
  }

  async function dispatchIntent(intent: VoiceIntent, originalText: string): Promise<void> {
    const jobsNow = jobsRef.current;
    switch (intent.kind) {
      case 'question': {
        if (intent.targetJobId && intent.targetJobId !== activeJobIdRef.current) {
          const otherTitle =
            jobsNow.find((j) => j.id === intent.targetJobId)?.title ?? 'another job';
          const ans = `That was discussed in "${otherTitle}", not this job. Open that job (say its name) and ask me there.`;
          setAskText(originalText);
          setAskAnswer(ans);
          await speakText(ans, customerLang);
          return;
        }
        setAskText(originalText);
        const ans = answerQuestion(originalText, buildAskContext());
        setAskAnswer(ans);
        await speakText(ans, customerLang);
        return;
      }
      case 'start-recording': {
        let jobId = intent.jobId;
        if (!jobId && !intent.createTitle) jobId = activeJobIdRef.current || undefined;
        if (jobId) {
          if (jobId !== activeJobIdRef.current) switchJob(jobId);
          const job = jobsRef.current.find((j) => j.id === jobId);
          await speakText(
            getNoReadText(customerLang, 'recordingStarted').replace(
              '{title}',
              job?.title ?? 'job'
            ),
            customerLang
          );
        } else {
          const rec = createJobWith(
            intent.createTitle ?? 'New job',
            intent.domain,
            intent.counterparty ?? ''
          );
          await speakText(
            getNoReadText(customerLang, 'recordingStarted').replace('{title}', rec.title),
            customerLang
          );
        }
        await startAmbient();
        return;
      }
      case 'continue-recording': {
        if (intent.jobId !== activeJobIdRef.current) switchJob(intent.jobId);
        const job = jobsRef.current.find((j) => j.id === intent.jobId);
        await speakText(
          getNoReadText(customerLang, 'recordingStarted').replace('{title}', job?.title ?? 'job'),
          customerLang
        );
        await startAmbient();
        return;
      }
      case 'switch-job': {
        switchJob(intent.jobId);
        const job = jobsRef.current.find((j) => j.id === intent.jobId);
        await speakText(
          getNoReadText(customerLang, 'jobOpened').replace('{title}', job?.title ?? 'job'),
          customerLang
        );
        return;
      }
      case 'ambiguous': {
        const names = intent.candidates.map((c) => c.title).join(' or ');
        const prompt = getNoReadText(customerLang, 'intentAmbiguous').replace('{names}', names);
        setAskAnswer(prompt);
        await speakText(prompt, customerLang);
        const reply = await listenOnce(customerLang);
        const matched = reply ? matchJobText(reply, intent.candidates) : { jobId: null, candidates: [] };
        if (!matched.jobId) {
          const help = getNoReadText(customerLang, 'intentHelp');
          setAskAnswer(help);
          await speakText(help, customerLang);
          return;
        }
        const candidate = intent.candidates.find((c) => c.id === matched.jobId)!;
        if (intent.routedKind === 'switch-job') {
          await dispatchIntent({ kind: 'switch-job', jobId: candidate.id }, originalText);
        } else if (intent.routedKind === 'continue-recording') {
          await dispatchIntent({ kind: 'continue-recording', jobId: candidate.id }, originalText);
        } else if (intent.routedKind === 'start-recording') {
          await dispatchIntent(
            { kind: 'start-recording', jobId: candidate.id, domain: candidate.domain },
            originalText
          );
        } else {
          await dispatchIntent(
            {
              kind: 'question',
              question: originalText,
              targetJobId:
                candidate.id !== activeJobIdRef.current ? candidate.id : undefined,
            },
            originalText
          );
        }
        return;
      }
      case 'unknown': {
        const help = getNoReadText(customerLang, 'intentHelp');
        setAskAnswer(help);
        await speakText(help, customerLang);
        return;
      }
    }
  }

  async function handleUniversalTap() {
    if (universalBusy) {
      universalTokenRef.current += 1;
      setUniversalBusy(false);
      setUniversalLiveText('');
      return;
    }
    if (ambientActiveRef.current) {
      setSpeechError(
        'Ambient conversation is recording. Stop it first, then use Tap & Talk for a question.'
      );
      return;
    }
    if (!capabilities.recognitionSupported) {
      setSpeechError(
        'Live microphone is unavailable in this browser. Use Wispr Flow dictation in the boxes, or type your question in Ask PakkaBol below.'
      );
      return;
    }
    stopActiveVoice();
    setUniversalBusy(true);
    setUniversalLiveText('');
    setSpeechError(null);
    try {
      const text = await listenOnce(customerLang);
      if (!text.trim()) {
        const help = getNoReadText(customerLang, 'intentHelp');
        setAskAnswer(help);
        await speakText(help, customerLang);
        return;
      }
      const summaries = jobsRef.current.map((j) => ({
        id: j.id,
        title: j.title,
        domain: j.domain,
        counterparty: j.counterparty,
      }));
      const intent = routeIntent(text, summaries, activeJobIdRef.current || null);
      await dispatchIntent(intent, text);
    } finally {
      setUniversalBusy(false);
      setUniversalLiveText('');
    }
  }

  // Silence watcher: close the current turn after ~1.8s without speech activity.
  useEffect(() => {
    if (!ambientActive) return;
    const id = window.setInterval(() => {
      if (!ambientActiveRef.current) return;
      // Consent must never wait forever with a hot mic: abort a silent consent turn.
      // Guard on lastActivity>0: the timestamp is only set once the first prompt finishes.
      if (
        ambientConsentStepRef.current &&
        ambientLastActivityRef.current > 0 &&
        !ambientSegmentRef.current.trim() &&
        Date.now() - ambientLastActivityRef.current > 25000
      ) {
        setSpeechError(
          'Recording consent timed out — nobody spoke. Tap Start again when both parties are ready.'
        );
        stopAmbient(false, 'interrupted');
        return;
      }
      if (
        ambientSegmentRef.current.trim() &&
        Date.now() - ambientLastActivityRef.current > 1800
      ) {
        void ambientAdvanceRef.current();
      }
    }, 300);
    return () => window.clearInterval(id);
  }, [ambientActive]);

  // Alt+1 / Alt+2 / Alt+3: hands-free doorstep shortcuts (works alongside Wispr Flow).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === '1') { e.preventDefault(); startVoiceFor('customer'); }
      if (e.key === '2') { e.preventDefault(); startVoiceFor('technician'); }
      if (e.key === '3' && hasBothStatements) {
        e.preventDefault();
        // Voice resolution writes to the free-text draft — switch modes first so Alt+3 is never dead in builder mode.
        setResolutionMode('free');
        startVoiceFor('resolution');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerLang, technicianLang, hasBothStatements, recordingParty]);

  async function runRecordedAudioFor(party: Party, withClip = true, synthesised = true) {
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    if (party === 'technician') setTechnicianLang('kn-IN');
    else setCustomerLang('te-IN');
    let audioUrl: string | null =
      withClip ? (party === 'technician' ? TECHNICIAN_KN_CLIP_URL : CUSTOMER_TE_CLIP_URL) : null;
    let audioByteSize: number | null = null;
    if (audioUrl && typeof fetch !== 'undefined') {
      try {
        const resp = await fetch(audioUrl);
        if (!resp.ok) {
          audioUrl = null;
        } else {
          const buf = await resp.arrayBuffer();
          audioByteSize = buf.byteLength;
          if (audioByteSize < 1024) audioUrl = null;
        }
      } catch {
        audioUrl = null;
      }
    }
    const adapter = new RecordedAudioAdapter({
      audioUrl,
      verifiedTranscript: party === 'technician' ? KN_TECHNICIAN_LINE : TE_CUSTOMER_LINE,
      lang: party === 'technician' ? 'kn-IN' : 'te-IN',
      speaker: party,
      isSynthesised: synthesised,
      audioByteSize,
    });
    adapter.start(
      (result) => {
        setRecordedAudioUrl(audioUrl);
        setRecordedParty(party);
        setIsSynthesisedClip(synthesised);
        setIsRecordedAudioMode(true);
        if (party === 'technician') updateTechnicianTranscript(result.transcript, false, true);
        else updateCustomerTranscript(result.transcript);
        setIsRecordedAudioMode(true);
      },
      (msg) => setSpeechError(msg),
      () => {}
    );
  }

  function loadScenarioData(scenario: DemoScenario) {
    stopAmbient(false, 'interrupted');
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    setTtsFallbackNotice(null);
    setPendingRecovery(null);
    setCustomerLang((scenario.customerLang as SupportedVoiceLang | undefined) ?? 'en-IN');
    setTechnicianLang((scenario.technicianLang as SupportedVoiceLang | undefined) ?? 'en-IN');
    setCustomerTranscript(scenario.customerTranscript);
    setTechnicianTranscript(scenario.technicianTranscript);
    setResolutions({});
    resolutionsRef.current = {};
    setResolutionDraft('');
    // No-Read Mode is voice-first: loading a scenario must keep the dictate-freely path.
    setResolutionMode(noReadMode ? 'free' : 'builder');
    setResolutionTarget(null);
    setResCustomerAck(false);
    setResTechAck(false);
    setResolutionError(null);
    setActiveScenarioId(scenario.id);
    setIsDemoSampleMode(true);
    setIsRecordedAudioMode(false);
    setRecordedAudioUrl(null);
    setIsSynthesisedClip(false);
    invalidateConfirmations();
  }

  function stopGuided() {
    guidedTokenRef.current += 1;
    setGuidedRunning(false);
    setGuidedCaption(null);
    setGuidedStepLabel(null);
  }

  function loadFrozenDemoSample() {
    stopGuided();
    loadScenarioData(FROZEN_KITCHEN_PIPE_DEMO);
  }

  function loadCrossLangDemoSample() {
    stopGuided();
    const gas = SCENARIO_GALLERY.find((s) => s.id === 'gas-refill-te-kn');
    if (gas) loadScenarioData(gas);
  }

  function loadStageBackup(scenario: StageBackupScenario) {
    stopGuided();
    loadScenarioData({
      id: scenario.id,
      title: scenario.label,
      customerLang: scenario.customerLang,
      technicianLang: scenario.technicianLang,
      customerTranscript: scenario.customerTranscript,
      technicianTranscript: scenario.technicianTranscript,
    });
  }

  function resumeSavedSession() {
    if (!pendingRecovery) return;
    stopActiveVoice();
    setCustomerLang(pendingRecovery.customerLang);
    setTechnicianLang(pendingRecovery.technicianLang);
    setCustomerTranscript(pendingRecovery.customerTranscript);
    setTechnicianTranscript(pendingRecovery.technicianTranscript);
    setResolutions(pendingRecovery.resolutions ?? {});
    resolutionsRef.current = pendingRecovery.resolutions ?? {};
    setConsents(restoreSessionConsents(pendingRecovery));
    setIsDemoSampleMode(Boolean(pendingRecovery.isDemoSampleMode));
    setIsRecordedAudioMode(Boolean(pendingRecovery.isRecordedAudioMode));
    setRecordedAudioUrl(pendingRecovery.recordedAudioUrl ?? null);
    setIsSynthesisedClip(Boolean(pendingRecovery.isSynthesisedClip));
    setPendingRecovery(null);
  }

  function resetAll() {
    stopGuided();
    stopAmbient(false, 'interrupted');
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    setTtsFallbackNotice(null);
    setPendingRecovery(null);
    setActiveScenarioId(null);
    clearSessionState();
    setCustomerTranscript('');
    setTechnicianTranscript('');
    setResolutions({});
    resolutionsRef.current = {};
    setResolutionDraft('');
    setResolutionTarget(null);
    setResCustomerAck(false);
    setResTechAck(false);
    setIsDemoSampleMode(false);
    setIsRecordedAudioMode(false);
    setRecordedAudioUrl(null);
    setIsSynthesisedClip(false);
    invalidateConfirmations();
  }

  function saveResolutionForTerm(termId: TermId, sentence: string): boolean {
    const comp = comparisonsRef.current.find((c) => c.termId === termId);
    const summary = sentence.trim();
    if (!comp || !summary) return false;
    const record: ResolutionRecord = {
      termId: comp.termId,
      resolvedSummary: summary,
      originalCustomerPosition: comp.customerPosition,
      originalTechnicianPosition: comp.technicianPosition,
      resolvedByTranscript: summary,
      customerConfirmed: true,
      technicianConfirmed: true,
      summaryHash: computeResolutionHash({
        termId: comp.termId,
        resolvedSummary: summary,
        originalCustomerPosition: comp.customerPosition,
        originalTechnicianPosition: comp.technicianPosition,
      }),
    };
    if (!isResolutionValidForComparison(comp, record, resolutionsRef.current)) {
      setResolutionError(
        `Resolution for "${comp.label}" is incomplete, ambiguous, or contradicts another agreed term. State the concrete agreed term clearly.`
      );
      return false;
    }
    setResolutionError(null);
    // Amendment history: superseding a saved resolution is an audited job event, never a silent overwrite.
    const previousResolution = resolutionsRef.current[comp.termId];
    if (previousResolution && previousResolution.resolvedSummary !== summary) {
      const amendedJobs = withAuditEntry(jobsRef.current, activeJobIdRef.current, {
        atIso: new Date().toISOString(),
        action: 'amended',
        detail: `${comp.label}: "${previousResolution.resolvedSummary}" → "${summary}"`,
      });
      saveJobs(amendedJobs);
      setJobs(amendedJobs);
    }
    const next = { ...resolutionsRef.current, [comp.termId]: record };
    resolutionsRef.current = next;
    setResolutions(next);
    setResolutionDraft('');
    resolutionDraftRef.current = '';
    setResCustomerAck(false);
    setResTechAck(false);
    setResolutionTarget(null);
    invalidateConfirmations();
    return true;
  }

  function applyResolution() {
    if (!targetComp) return;
    if (!effectiveSentence || !resCustomerAck || !resTechAck) {
      setResolutionError('Write or build the agreed term, then tick both parties’ confirmations.');
      return;
    }
    saveResolutionForTerm(targetComp.termId, effectiveSentence);
  }

  function openBoundaryConsentPrompt(party: Party) {
    setConsentError(null);
    const summaryText = comparisons
      .map((c) => {
        const r = resolutions[c.termId];
        const valid = isResolutionValidForComparison(c, r, resolutions);
        if (valid && r) return `${c.label}: ${r.resolvedSummary}`;
        if (c.state === 'AGREED') return `${c.label}: ${c.customerPosition} (agreed)`;
        return `${c.label}: UNRESOLVED — ${c.reason}`;
      })
      .join('\n');
    const prompt = createConsentPrompt({
      promptId: `${party}-${currentHash}-${Date.now()}`,
      party,
      summaryHash: currentHash,
      displayedBoundary: summaryText,
      questionText: `Confirm all 5 agreement boundaries as ${party === 'customer' ? 'Customer' : 'Technician'}?`,
      windowMs: 60000,
    });
    setActiveConsentPrompt(prompt);
    activeConsentPromptRef.current = prompt;
  }

  function submitBoundaryConsent(answer: 'Yes' | 'No, change') {
    submitBoundaryConsentText(answer);
  }

  async function speakText(text: string, lang: SupportedVoiceLang) {
    if (!ttsRef.current) {
      setTtsFallbackNotice(text);
      return;
    }
    const res = await ttsRef.current.speak(text, lang);
    if (res.voiceUnavailable) setTtsFallbackNotice(res.spokenText);
    else setTtsFallbackNotice(null);
  }

  function askPakkaBol() {
    const q = askText.trim();
    if (!q) return;
    setAskAnswer(answerQuestion(q, buildAskContext()));
  }

  /** No-Read Mode: hear one term fully — both positions (amounts spoken in native words), the state, then the neutral question, in each party's language. */
  async function listenToTerm(comp: TermComparison) {
    const stateKey = noReadStateKey(
      comp.state === 'AGREED' || isValidResolution(comp) ? 'AGREED' : comp.state
    );
    const pair = formatBilingualInterventionPair(
      {
        termId: comp.termId,
        customerSummary: comp.customerPosition,
        technicianSummary: comp.technicianPosition,
        question: buildNeutralQuestion(comp),
      },
      customerLang,
      technicianLang
    );
    await speakText(getNoReadText(customerLang, 'listenTerms'), customerLang);
    await speakText(comp.customerPosition, customerLang);
    await speakText(getNoReadText(customerLang, stateKey), customerLang);
    await speakText(pair.customerPrompt, customerLang);
    if (technicianLang !== customerLang) {
      await speakText(comp.technicianPosition, technicianLang);
      await speakText(getNoReadText(technicianLang, stateKey), technicianLang);
      await speakText(pair.technicianPrompt, technicianLang);
    }
  }

  // No-Read Mode auto-speech: speak the current blocking term in both languages, once per change.
  useEffect(() => {
    if (!noReadMode || !hasBothStatements || !targetComp || !targetBilingual) return;
    const key = `term:${targetComp.termId}:${customerLang}:${technicianLang}:${customerTranscript}:${technicianTranscript}`;
    if (noReadTermSpokenRef.current === key) return;
    noReadTermSpokenRef.current = key;
    const comp = targetComp;
    const pair = targetBilingual;
    void (async () => {
      const stateKey = noReadStateKey(
        comp.state === 'AGREED' || isValidResolution(comp) ? 'AGREED' : comp.state
      );
      await speakText(getNoReadText(customerLang, stateKey), customerLang);
      await speakText(pair.customerPrompt, customerLang);
      if (technicianLang !== customerLang) {
        await speakText(getNoReadText(technicianLang, stateKey), technicianLang);
        await speakText(pair.technicianPrompt, technicianLang);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noReadMode, hasBothStatements, targetBilingual, customerLang, technicianLang, customerTranscript, technicianTranscript]);

  // No-Read Mode auto-speech: announce every gate status change in both languages.
  useEffect(() => {
    if (!noReadMode || !hasBothStatements) return;
    const key = `gate:${gateResult.status}:${customerLang}:${technicianLang}:${currentHash}`;
    if (noReadGateSpokenRef.current === key) return;
    noReadGateSpokenRef.current = key;
    const promptKey = noReadGateKey(gateResult.status);
    void (async () => {
      await speakText(getNoReadText(customerLang, promptKey), customerLang);
      if (technicianLang !== customerLang) {
        await speakText(getNoReadText(technicianLang, promptKey), technicianLang);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noReadMode, hasBothStatements, gateResult.status, customerLang, technicianLang, currentHash]);

  // No-Read Mode auto-speech: ask for voice confirmation when the prompt opens.
  useEffect(() => {
    if (!noReadMode || !activeConsentPrompt) return;
    if (noReadConsentSpokenRef.current === activeConsentPrompt.promptId) return;
    noReadConsentSpokenRef.current = activeConsentPrompt.promptId;
    const lang = activeConsentPrompt.party === 'technician' ? technicianLang : customerLang;
    void speakText(getNoReadText(lang, 'confirmAsk'), lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noReadMode, activeConsentPrompt, customerLang, technicianLang]);

  function scrollToId(id: string) {
    try {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      // Headless/test environments: scrolling is cosmetic.
    }
  }

  async function runGuidedDemo() {
    const token = ++guidedTokenRef.current;
    setGuidedRunning(true);
    const alive = async (ms: number): Promise<boolean> => {
      await sleep(ms);
      return guidedTokenRef.current === token;
    };
    try {
      setGuidedStepLabel('Step 1 of 4 · The trap');
      setGuidedCaption(
        'Two people. One repair. The same ₹1,500 — but not the same agreement. Watch PakkaBol catch it before work starts.'
      );
      loadScenarioData(FROZEN_KITCHEN_PIPE_DEMO);
      scrollToId('parties-section');
      if (!(await alive(2800))) return;

      setGuidedStepLabel('Step 2 of 4 · Compare both sides');
      setGuidedCaption(
        'Customer meant ₹1,500 TOTAL including parts. Technician meant ₹1,500 LABOUR ONLY. PakkaBol flags every mismatch — quoting the exact words as evidence. Google Translate tells you what he said; PakkaBol tells you what you both actually agreed.'
      );
      scrollToId('compare-section');
      if (targetBilingual) await speakText(targetBilingual.english, 'en-IN').catch(() => undefined);
      if (!(await alive(3200))) return;

      setGuidedStepLabel('Step 3 of 4 · Resolve together');
      const order: TermId[] = ['price_boundary', 'parts_coverage', 'exclusions', 'extra_work_auth'];
      for (const termId of order) {
        const comp = comparisonsRef.current.find((c) => c.termId === termId);
        const sentence = FROZEN_KITCHEN_PIPE_DEMO.demoResolutions?.[termId];
        if (!comp || comp.state === 'AGREED' || !sentence) continue;
        if (isResolutionValidForComparison(comp, resolutionsRef.current[termId], resolutionsRef.current)) continue;
        setGuidedCaption(`Both parties settle "${comp.label}": “${sentence}”`);
        setResolutionTarget(termId);
        scrollToId('resolve-section');
        if (!saveResolutionForTerm(termId, sentence)) {
          setGuidedCaption('That wording was rejected by the gate — exactly the protection PakkaBol exists for.');
          if (!(await alive(1800))) return;
          continue;
        }
        if (!(await alive(1900))) return;
      }

      setGuidedStepLabel('Step 4 of 4 · Confirm & verify');
      setGuidedCaption(
        'Every term now agrees. One thing remains: both people confirm the exact words. In this guided demo both confirmations are simulated — in a real job, each person speaks their own yes (try the 🎙 Speak confirmation buttons after the demo!).'
      );
      scrollToId('receipt-section');
      if (!(await alive(1800))) return;

      const hash = computeSessionHash(
        customerTranscriptRef.current,
        technicianTranscriptRef.current,
        resolutionsRef.current as Record<string, ResolutionRecord>
      );
      const t0 = Date.now();
      const custPrompt = createConsentPrompt({
        promptId: `guided-customer-${t0}`,
        party: 'customer',
        summaryHash: hash,
        displayedBoundary: 'guided demo',
        questionText: 'Confirm?',
        nowMs: t0,
        windowMs: 60000,
      });
      const custRes = submitConsentResponse({
        activePrompt: custPrompt, responsePromptId: custPrompt.promptId,
        currentSummaryHash: hash, rawResponse: 'Yes', nowMs: t0,
      });
      const techPrompt = createConsentPrompt({
        promptId: `guided-technician-${t0}`,
        party: 'technician',
        summaryHash: hash,
        displayedBoundary: 'guided demo',
        questionText: 'Confirm?',
        nowMs: t0 + 1500,
        windowMs: 60000,
      });
      const techRes = submitConsentResponse({
        activePrompt: techPrompt, responsePromptId: techPrompt.promptId,
        currentSummaryHash: hash, rawResponse: 'Yes', nowMs: t0 + 1500,
      });
      if (custRes.record && techRes.record) {
        const next = { customer: custRes.record, technician: techRes.record };
        consentsRef.current = next;
        setConsents(next);
      }
      setGuidedCaption(
        'VERIFIED — the gate unlocked only now. Share the job card on WhatsApp before any work starts. That is PakkaBol.'
      );
      scrollToId('receipt-section');
      await alive(4000);
    } finally {
      if (guidedTokenRef.current === token) setGuidedRunning(false);
    }
  }

  useEffect(() => {
    if (guidedAutoStartedRef.current) return;
    guidedAutoStartedRef.current = true;
    try {
      if (new URLSearchParams(window.location.search).get('demo') === '1') {
        void runGuidedDemo();
      }
    } catch {
      // Non-browser environment
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [copiedCard, setCopiedCard] = useState(false);
  const [manualCopyCardText, setManualCopyCardText] = useState<string | null>(null);

  function copyVerifiedJobCard() {
    if (!gateResult.canIssueVerifiedCard || !verifiedCardText) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(verifiedCardText)
        .then(() => {
          setCopiedCard(true);
          setManualCopyCardText(null);
          setTimeout(() => setCopiedCard(false), 2500);
        })
        .catch(() => setManualCopyCardText(verifiedCardText));
    } else {
      setManualCopyCardText(verifiedCardText);
    }
  }

  function downloadJobCard() {
    if (!verifiedCardText || typeof URL === 'undefined') return;
    const blob = new Blob([verifiedCardText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pakkabol-verified-job-card.txt';
    a.click();
    // Defer revocation briefly so the browser reliably starts the download first.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function shareJobCard() {
    if (!verifiedCardText) return;
    const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ title: 'PakkaBol Verified Job Card', text: verifiedCardText });
        return;
      } catch (err) {
        // User cancelling the share sheet must never silently copy to the clipboard.
        if (err instanceof Error && err.name === 'AbortError') return;
        // Share genuinely unavailable — fall through to copy.
      }
    }
    copyVerifiedJobCard();
  }

  function loadHistoryEntry(entry: HistoryEntry) {
    // Isolation first: re-running a card switches to its owning job before applying it.
    if (entry.jobId && entry.jobId !== activeJobIdRef.current) {
      switchJob(entry.jobId);
    }
    stopGuided();
    stopAmbient(false, 'interrupted');
    stopActiveVoice();
    setCustomerLang(entry.customerLang);
    setTechnicianLang(entry.technicianLang);
    setCustomerTranscript(entry.customerTranscript);
    setTechnicianTranscript(entry.technicianTranscript);
    setResolutions(entry.resolutions ?? {});
    resolutionsRef.current = entry.resolutions ?? {};
    setResolutionTarget(null);
    setActiveScenarioId(null);
    setIsDemoSampleMode(Boolean(entry.isDemoSampleMode));
    setIsRecordedAudioMode(false);
    // Restore the stored hash-bound consents so a re-run of a verified job re-verifies
    // (invalidateStaleConsents in the confirmation memo drops anything stale).
    const restoredConsents = entry.consents ?? {};
    consentsRef.current = restoredConsents;
    setConsents(restoredConsents);
    scrollToId('parties-section');
  }

  function clearHistory() {
    // Scoped delete: clearing history in one job must never erase another job's cards.
    const activeId = activeJobIdRef.current;
    setHistory((prev) => {
      const next = prev.filter((h) => (h.jobId ?? activeId) !== activeId);
      try {
        window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  const activeProofSessions = savedProofSessions.filter(
    (s) => (s.jobId ?? activeJobId) === activeJobId
  );
  const recentRecords = [
    ...history
      .filter((h) => (h.jobId ?? activeJobId) === activeJobId)
      .map((h) => ({
      key: `h-${h.id}`,
      at: new Date(h.savedAtIso).getTime(),
      title: `Agreement · ${h.customerLang} ↔ ${h.technicianLang}`,
      sub: h.cardText.split('\n')[1] ?? 'Verified job card',
      actionLabel: 'Re-run',
      onAction: () => loadHistoryEntry(h),
    })),
    ...activeProofSessions.map((s) => ({
      key: `p-${s.id}`,
      at: new Date(s.savedAtIso).getTime(),
      title: `Recording · ${s.segments.length} segments`,
      sub: `SHA-256 ${s.sessionHash.slice(0, 10)}…`,
      actionLabel: 'Load proof',
      onAction: () => {
        loadSavedProof(s);
        document.querySelector('.proof-card')?.scrollIntoView({ block: 'center' });
      },
    })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 5);
  const openTopicsCount = hasBothStatements
    ? comparisons.filter(
        (c) => c.state !== 'AGREED' && !isValidResolution(c)
      ).length
    : 0;
  const activeJobRecord = jobs.find((j) => j.id === activeJobId) ?? null;
  const ledgerEvents = activeJobRecord?.ledgerEvents ?? [];
  const ledgerSummary = computeLedgerSummary(ledgerEvents);
  const ledgerStatusByRoot = new Map(ledgerSummary.payments.map((p) => [p.root.id, p.status]));

  const gatePillClass = `gate-pill gate-pill-${gateResult.status}`;
  const consentPartyLang = activeConsentPrompt?.party === 'technician' ? technicianLang : customerLang;

  return (
    <div className={`app-shell${noReadMode ? ' no-read-mode' : ''}`}>
      <header className="hero">
        <div className="hero-top">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a7 7 0 0 0-7 7v3a7 7 0 0 0 7 7 7 7 0 0 0 7-7V9a7 7 0 0 0-7-7z" />
                <path d="M12 12v3" />
                <path d="M9 21h6" />
              </svg>
            </div>
            <div>
              <h1>PakkaBol</h1>
              <p className="brand-tagline">
                <strong>Google Translate tells you what he said. PakkaBol tells you what you both actually agreed</strong> —
                and refuses to unlock the job card until price, parts, damage and extra-work really match.
              </p>
            </div>
          </div>
          <div className="hero-status">
            <div className={gatePillClass} role="status" aria-live="polite">
              {gateResult.canIssueVerifiedCard ? '✓ VERIFIED JOB CARD' : gateResult.status}
              <small>{gateResult.canIssueVerifiedCard ? 'Both parties confirmed the exact terms' : 'Agreement Review is locked'}</small>
            </div>
            {hasBothStatements && (
              <div className="score-row">
                <div className="score-dots" aria-hidden="true">
                  {comparisons.map((c) => {
                    const ok = c.state === 'AGREED' || isValidResolution(c);
                    const bad = !ok && (c.state === 'CONFLICT' || c.state === 'AMBIGUOUS');
                    return <span key={c.termId} className={`score-dot ${ok ? 'score-dot-on' : bad ? 'score-dot-bad' : ''}`} />;
                  })}
                </div>
                <span className="score-text">{agreedCount}/5 terms agreed</span>
              </div>
            )}
            {riskText && <div className="risk-chip">⚠ {riskText}</div>}
          </div>
        </div>

        <div className="hero-actions">
          <span className="pill">Keyless Local Mode · Zero Secrets</span>
          {isDemoSampleMode && <span className="pill pill-demo">Demo Sample (Scripted — Not Live Mic)</span>}
          {isRecordedAudioMode && (
            <span className="pill pill-demo" data-testid="recorded-audio-badge">
              {getRecordedModeBadge(recordedAudioUrl, isSynthesisedClip, undefined, recordedParty ?? 'technician')}
            </span>
          )}
          <button type="button" className="btn btn-saffron" onClick={() => void runGuidedDemo()} disabled={guidedRunning}>
            ▶ Run Guided Demo
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              document.getElementById('customer-transcript')?.focus();
            }}
          >
            🎙 Dictate anywhere (Wispr Flow)
          </button>
          <button
            type="button"
            className={`btn ${noReadMode ? 'btn-saffron' : ''}`}
            aria-pressed={noReadMode}
            onClick={() => {
              const next = !noReadMode;
              setNoReadMode(next);
              if (next) {
                setResolutionMode('free');
                // Re-announce on every activation: clear the spoken-once guards.
                noReadTermSpokenRef.current = '';
                noReadGateSpokenRef.current = '';
                noReadConsentSpokenRef.current = null;
              }
            }}
          >
            🔊 No-Read Mode {noReadMode ? 'ON' : '(voice + pictures)'}
          </button>
          <button type="button" className="btn" onClick={loadFrozenDemoSample}>
            Load Demo Sample
          </button>
          <button type="button" className="btn" onClick={loadCrossLangDemoSample}>
            Cross-Lang Demo (TE ↔ KN)
          </button>
          <button type="button" className="btn" onClick={() => setIsProjectorView((v) => !v)}>
            {isProjectorView ? 'Standard View' : 'Projector'}
          </button>
          <button type="button" className="btn" onClick={resetAll}>
            Start Over
          </button>
        </div>
        <p className="hero-note">
          Voice-first: speak in your own language, or dictate with Wispr Flow. Shortcuts <kbd>Alt+1</kbd> customer ·{' '}
          <kbd>Alt+2</kbd> technician · <kbd>Alt+3</kbd> resolution. No API keys, no sign-up — the deterministic gate below cannot be overridden by any button.
        </p>
      </header>

      <section className="card universal-card" aria-label="Tap and talk">
        <div className="universal-row">
          <button
            type="button"
            className={`universal-mic ${universalBusy ? 'universal-mic-live' : ''}`}
            aria-label="Tap and talk: ask a question or start a recording"
            aria-pressed={universalBusy}
            onClick={() => void handleUniversalTap()}
          >
            <span aria-hidden="true" style={{ fontSize: '2rem' }}>
              {universalBusy ? '■' : '🎙'}
            </span>
          </button>
          <div style={{ flex: '1 1 280px' }}>
            <h2 style={{ margin: '0 0 4px' }}>Tap &amp; Talk — one button for everything</h2>
            <p className="mic-hint" style={{ margin: 0 }}>
              Tap once, then speak. Ask: <em>“How much did I pay Ravi?”</em> · Say:{" "}
              <em>“Start a new bathroom repair recording”</em> · Say: <em>“Continue the house loan”</em> — PakkaBol
              routes it, answers in this job only, and never guesses which job you meant.
            </p>
            {universalBusy && universalLiveText && (
              <div className="interim">Hearing: {universalLiveText}</div>
            )}
            {universalBusy && !universalLiveText && <div className="interim">Listening… speak now</div>}
          </div>
        </div>
      </section>

      {guidedCaption && (
        <div className="guided-bar" role="status" aria-live="polite">
          <span className="guided-step">{guidedStepLabel ?? 'Guided demo'}</span>
          <p>{guidedCaption}</p>
          {guidedRunning ? (
            <button type="button" className="btn" onClick={stopGuided}>
              Stop demo
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => { setGuidedCaption(null); setGuidedStepLabel(null); }}>
              Close
            </button>
          )}
        </div>
      )}

      {pendingRecovery && (
        <div className="banner banner-warn" role="status" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>Resume agreement from {new Date(pendingRecovery.savedAtIso).toLocaleTimeString()}?</span>
          <button type="button" className="btn btn-primary" onClick={resumeSavedSession}>
            Resume agreement
          </button>
          <button type="button" className="btn" onClick={resetAll}>
            Start over
          </button>
        </div>
      )}

      <section className="card" aria-label="Your jobs" style={{ marginBottom: 14 }}>
        <div className="party-header">
          <h2 style={{ margin: 0 }}>🗂 Your jobs</h2>
          <span className="pill">Separate jobs · never mixed</span>
        </div>
        <p className="mic-hint" style={{ marginTop: 0 }}>
          Each agreement lives in its own job — recordings, amounts and proofs never leak between jobs, even for the same person.
        </p>
        <div className="jobs-grid">
          {jobs.map((job) => {
            const isActive = job.id === activeJobId;
            const recCount = savedProofSessions.filter((s) => s.jobId === job.id).length;
            const agrCount = history.filter((h) => h.jobId === job.id).length;
            return (
              <article key={job.id} className={`job-card ${isActive ? 'job-card-active' : ''}`}>
                <strong>{job.title}</strong>
                <span className="history-sub">
                  {job.domain}
                  {job.counterparty ? ` · ${job.counterparty}` : ''} · {recCount} recordings · {agrCount} agreements
                  {job.status === 'archived' ? ' · archived' : ''}
                </span>
                {job.auditTrail.length > 1 && (
                  <span className="history-sub">
                    Last change: {job.auditTrail[job.auditTrail.length - 1].detail}
                  </span>
                )}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  <button
                    type="button"
                    className={`btn ${isActive ? 'btn-primary' : ''}`}
                    style={{ minHeight: 36, padding: '4px 12px', fontSize: '0.82rem' }}
                    disabled={isActive}
                    onClick={() => switchJob(job.id)}
                  >
                    {isActive ? '✓ Open job' : 'Open job →'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ minHeight: 36, padding: '4px 12px', fontSize: '0.82rem' }}
                    onClick={() => toggleArchiveJob(job)}
                  >
                    {job.status === 'archived' ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <div className="job-form">
          <input
            type="text"
            aria-label="New job title"
            placeholder="New job title (e.g. Bathroom repair)"
            value={newJobTitle}
            onChange={(e) => setNewJobTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') createJob();
            }}
          />
          <select
            aria-label="New job domain"
            value={newJobDomain}
            onChange={(e) => setNewJobDomain(e.target.value as JobDomain)}
          >
            <option value="repair">Repair</option>
            <option value="construction">Construction</option>
            <option value="loan">Loan</option>
            <option value="transport">Transport</option>
            <option value="general">General</option>
          </select>
          <input
            type="text"
            aria-label="New job counterparty"
            placeholder="With (e.g. Ravi, plumber)"
            value={newJobCounterparty}
            onChange={(e) => setNewJobCounterparty(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') createJob();
            }}
          />
          <button type="button" className="btn btn-primary" disabled={!newJobTitle.trim()} onClick={createJob}>
            + Create job
          </button>
        </div>
      </section>

      <ScenarioGallery scenarios={SCENARIO_GALLERY} activeScenarioId={activeScenarioId} onLoad={(s) => { stopGuided(); loadScenarioData(s); scrollToId('parties-section'); }} />

      <div className="card stage-bar" aria-label="Stage backup controls">
        <strong style={{ fontSize: '0.86rem' }}>Stage Backup (Zero-Wi-Fi Safe):</strong>
        <button type="button" className="btn" onClick={() => loadStageBackup(STAGE_CONFLICT_BACKUP)}>
          {STAGE_CONFLICT_BACKUP.label}
        </button>
        <button type="button" className="btn" onClick={() => loadStageBackup(STAGE_LIVENESS_1600_BACKUP)}>
          {STAGE_LIVENESS_1600_BACKUP.label}
        </button>
      </div>

      <VoiceDiagnostics />

      {!capabilities.recognitionSupported && <div className="banner banner-warn">{capabilities.browserHint}</div>}
      {speechError && (
        <div className="banner banner-error" role="alert">
          {speechError}
        </div>
      )}
      {lowConfidencePrompt && (
        <div className="banner banner-warn" role="alert" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{lowConfidencePrompt}</span>
          {pendingReadbackConsent && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setPendingReadbackConsent(null);
                setLowConfidencePrompt(null);
              }}
            >
              Confirm ₹{pendingReadbackConsent.amount} Readback
            </button>
          )}
        </div>
      )}

      {isProjectorView && (
        <section className="projector-card" aria-label="Projector view">
          <div className="party-header">
            <h2 style={{ margin: 0, fontSize: '1.5rem' }}>Projector View — {getAgreementHeading(gateResult.canIssueVerifiedCard)}</h2>
            <span className={`state-badge state-${gateResult.canIssueVerifiedCard ? 'AGREED' : 'CONFLICT'}`}>{gateResult.status}</span>
          </div>
          {riskText && <div className="risk-chip" style={{ display: 'inline-block', marginTop: 8 }}>⚠ {riskText}</div>}
          <div className="grid-2" style={{ marginTop: 14 }}>
            <div className="pos-box pos-customer">
              <strong>Customer ({customerLang}):</strong>
              <p style={{ margin: '6px 0 0' }}>{customerTranscript || '—'}</p>
            </div>
            <div className="pos-box pos-tech">
              <strong>Technician ({technicianLang}):</strong>
              <p style={{ margin: '6px 0 0' }}>{technicianTranscript || '—'}</p>
            </div>
          </div>
          <div className="term-list" style={{ marginTop: 12 }}>
            {comparisons.map((comp) => {
              const validRes = isValidResolution(comp);
              const effectiveState = validRes ? 'AGREED' : comp.state;
              return (
                <div key={comp.termId} className="term-row">
                  <div className="term-top">
                    <strong>{comp.label}</strong>
                    <span className={`state-badge state-${effectiveState}`}>{validRes ? 'RESOLVED → AGREED' : effectiveState}</span>
                  </div>
                  <div>Customer: {comp.customerPosition} | Technician: {comp.technicianPosition}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <nav aria-label="Agreement workflow steps" className="stepper">
        <div className={`step-pill ${hasCustomer ? 'step-done' : 'step-active'}`}>1. Customer Speaks</div>
        <div className={`step-pill ${hasTechnician ? 'step-done' : hasCustomer ? 'step-active' : ''}`}>2. Technician Speaks</div>
        <div className={`step-pill ${hasBothStatements && !activeIntervention ? 'step-done' : hasBothStatements ? 'step-active' : ''}`}>
          3. Compare &amp; Resolve
        </div>
        <div className={`step-pill ${gateResult.canIssueVerifiedCard ? 'step-done' : ''}`}>4. Verified Job Card</div>
      </nav>

      <main>
        {(history.length > 0 || savedProofSessions.length > 0) && (
          <section className="card" aria-label="Your records" style={{ marginBottom: 16 }}>
            <div className="party-header">
              <h2 style={{ margin: 0 }}>🗂 Your records</h2>
              <span className="pill">On this device only</span>
            </div>
            <div className="records-stats">
              <div className="record-stat">
                <b>{activeProofSessions.length}</b>
                Recordings
              </div>
              <div className="record-stat">
                <b>{history.filter((h) => (h.jobId ?? activeJobId) === activeJobId).length}</b>
                Verified agreements
              </div>
              <div className="record-stat">
                <b>{openTopicsCount}</b>
                Open topics now
              </div>
            </div>
            <div className="history-list">
              {recentRecords.map((r) => (
                <div key={r.key} className="history-row">
                  <div>
                    <strong>{r.title}</strong>
                    <span className="history-sub">{r.sub}</span>
                  </div>
                  <button type="button" className="btn" onClick={r.onAction}>
                    {r.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="grid-2" id="parties-section">
          <PartyPanel
            heading="1. Customer Speaks"
            accentClass="card-customer"
            lang={customerLang}
            onLangChange={setCustomerLang}
            langAriaLabel="Customer speech language"
            transcript={customerTranscript}
            onTranscriptChange={(v) => updateCustomerTranscript(v)}
            transcriptAriaLabel="Customer transcript"
            textareaId="customer-transcript"
            placeholder="e.g. Replace the leaking pipe. Don't cut the granite. Maximum ₹1,500 including parts. Any extra work, ask me first."
            isRecording={recordingParty === 'customer'}
            recognitionSupported={capabilities.recognitionSupported}
            speakLabel="Speak (Customer)"
            onSpeak={() => startVoiceFor('customer')}
            interimText={recordingParty === 'customer' ? interimText : ''}
            tags={[
              `Scope: ${customerCommitments.work.repairItems.value.map((v) => v.replace(/_/g, ' ')).join(', ') || '—'}`,
              `Exclusions: ${customerCommitments.work.exclusions.value.map((v) => v.replace(/_/g, ' ')).join(', ') || '—'}`,
              `Price: ${customerCommitments.price.amount.value !== null ? `₹${customerCommitments.price.amount.value} (${customerCommitments.price.basis.value})` : '—'}`,
            ]}
            extraButtons={
              <button type="button" className="btn" onClick={() => void runRecordedAudioFor('customer', true, true)}>
                Play customer clip (TE)
              </button>
            }
          />
          <PartyPanel
            heading="2. Technician Speaks"
            accentClass="card-tech"
            lang={technicianLang}
            onLangChange={setTechnicianLang}
            langAriaLabel="Technician speech language"
            transcript={technicianTranscript}
            onTranscriptChange={(v) => updateTechnicianTranscript(v)}
            transcriptAriaLabel="Technician transcript"
            textareaId="technician-transcript"
            placeholder="e.g. I can replace the pipe. Granite may need cutting. ₹1,500 is labour only, parts extra."
            isRecording={recordingParty === 'technician'}
            recognitionSupported={capabilities.recognitionSupported}
            speakLabel="Speak (Technician)"
            onSpeak={() => startVoiceFor('technician')}
            interimText={recordingParty === 'technician' ? interimText : ''}
            tags={[
              `Scope: ${technicianCommitments.work.repairItems.value.map((v) => v.replace(/_/g, ' ')).join(', ') || '—'}`,
              `May Cut/Alter: ${technicianCommitments.work.allowedActions.value.map((v) => v.replace(/_/g, ' ')).join(', ') || '—'}`,
              `Price: ${technicianCommitments.price.amount.value !== null ? `₹${technicianCommitments.price.amount.value} (${technicianCommitments.price.basis.value})` : '—'}`,
            ]}
            extraButtons={
              <>
                <button type="button" className="btn" onClick={() => void runRecordedAudioFor('technician', true, true)}>
                  Play technician clip
                </button>
                <button type="button" className="btn" onClick={() => void runRecordedAudioFor('technician', false, false)}>
                  Recorded Technician (Solo)
                </button>
              </>
            }
          />
        </section>

        <section className="card ambient-card" aria-label="Ambient conversation mode">
          <div className="party-header">
            <h2>🎙 Ambient Conversation — one tap, both voices</h2>
            <span className="pill pill-demo">Hands-free MVP add-on</span>
          </div>
          <p className="mic-hint" style={{ marginTop: 0 }}>
            Press once, then just talk naturally — no tapping per turn. The app prompts each party by voice,
            ends a turn after a short pause, switches
            language automatically, and assigns each segment by speech script (తెలుగు / ಕನ್ನಡ / देवनागरी / Latin)
            or turn order. A red REC indicator stays visible at the bottom of the screen while recording.
            Audio is sealed locally as proof (SHA-256, on this device only — never uploaded);
            assignment remains a suggestion — spoken readback and voice confirmation are the authority before
            anything can unlock.
          </p>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {ambientActive ? (
              <button type="button" className="btn btn-record ambient-start" onClick={() => stopAmbient(true)}>
                ■ Stop conversation (finish and compare)
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-saffron ambient-start"
                onClick={() => void startAmbient()}
                disabled={!capabilities.recognitionSupported}
              >
                🎙 Start conversation — tap once, then talk
              </button>
            )}
            {ambientActive && (
              <span className="pill" role="status">
                Listening for: {ambientExpected === 'customer' ? '🔵 Customer' : '🟠 Technician'} ({ambientLangFor(ambientExpected)})
              </span>
            )}
            {ambientActive && (
              <span className="pill pill-rec" role="status" aria-label="Recording on this device">
                ● REC — on this device
              </span>
            )}
            {!capabilities.recognitionSupported && (
              <span className="mic-hint">Live mic unavailable in this browser — use Wispr Flow above, clips, or type.</span>
            )}
          </div>
          {ambientActive && ambientLiveText && (
            <div className="interim">Hearing ({ambientExpected}): {ambientLiveText}</div>
          )}
          {ambientLog.length > 0 && (
            <div className="ambient-log" aria-label="Captured conversation segments">
              {ambientLog.map((seg, i) => (
                <div key={i} className="ambient-seg">
                  <strong>{seg.party === 'customer' ? '🔵 Customer' : '🟠 Technician'}:</strong> {seg.text}{' '}
                  <span className="tag">{seg.by === 'script' ? 'by script' : 'by turn'}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {(proofSession || savedProofSessions.length > 0) && (
          <section className="card proof-card" aria-label="Local proof recordings" style={{ marginBottom: 16 }}>
            <div className="party-header">
              <h2>🔐 Local Proof Recording</h2>
              <span className="pill pill-demo">On this device only · never uploaded</span>
            </div>
            <p className="mic-hint" style={{ marginTop: 0 }}>
              Segments are sealed with a SHA-256 manifest hash. If anyone later says “I never said that”, tap a
              segment to play their actual voice — stored locally in this browser's IndexedDB on this device.
            </p>
            <audio
              ref={proofAudioRef}
              controls
              preload="none"
              style={{ width: '100%' }}
              onTimeUpdate={(e) => {
                const end = proofPlayEndSecRef.current;
                const el = e.currentTarget;
                if (end !== null && el.currentTime >= end) {
                  el.pause();
                  proofPlayEndSecRef.current = null;
                }
              }}
            />
            {proofSession && (proofSession.jobId ?? activeJobId) === activeJobId && (
              <div style={{ marginTop: 10 }}>
                <p style={{ margin: '4px 0 8px', fontWeight: 650 }}>
                  Latest sealed session • {getProofSessionStatus(proofSession)} • {proofSession.segments.length} segments • SHA-256{' '}
                  <code>{proofSession.sessionHash.slice(0, 12)}…</code> •{' '}
                  {new Date(proofSession.savedAtIso).toLocaleString()}
                </p>
                <div className="ambient-log">
                  {proofSession.segments.map((seg, i) => (
                    <div key={i} className="ambient-seg">
                      <strong>
                        {seg.party === 'customer' ? '🔵 Customer' : '🟠 Technician'}
                        {seg.kind === 'consent' ? ' (recording consent)' : ''}:
                      </strong>{' '}
                      {seg.text}{' '}
                      <span className="tag">
                        {Math.floor(Math.max(0, seg.endMs - seg.startMs) / 1000)}s
                        {seg.blob ? '' : ' · audio not captured'}
                      </span>{' '}
                      <button
                        type="button"
                        className="btn"
                        style={{ minHeight: 34, padding: '2px 10px', fontSize: '0.8rem', marginLeft: 6 }}
                        onClick={() => void playProofSegment(proofAudioUrl, seg)}
                        disabled={!seg.blob && !proofAudioUrl}
                      >
                        🔊 Play proof
                      </button>
                      {seg.blob && (
                        <button
                          type="button"
                          className="btn"
                          style={{ minHeight: 34, padding: '2px 10px', fontSize: '0.8rem', marginLeft: 6 }}
                          onClick={() => downloadProofSegment(seg)}
                        >
                          ⬇ audio
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="share-row">
                  {proofSession.blob && (
                    <button type="button" className="btn" onClick={() => downloadProofAudio(proofSession)}>
                      Download audio
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => downloadProofManifest(proofSession)}>
                    Download manifest (.json)
                  </button>
                  <button type="button" className="btn" onClick={() => void removeProofSession(proofSession.id)}>
                    Delete this proof
                  </button>
                </div>
              </div>
            )}
            {savedProofSessions.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <strong>Saved proof sessions in this job ({activeProofSessions.length})</strong>
                <div className="history-list" style={{ marginTop: 8 }}>
                  {activeProofSessions.map((s) => (
                    <div key={s.id} className="history-row">
                      <div>
                        <strong>{new Date(s.savedAtIso).toLocaleString()}</strong>
                        <span className="history-sub">
                          {s.segments.length} segments • SHA-256 <code>{s.sessionHash.slice(0, 12)}…</code>
                          {getProofSessionStatus(s) === 'interrupted'
                            ? ' · interrupted'
                            : getProofSessionStatus(s) === 'partial'
                              ? ' · partial audio'
                              : ''}
                        </span>
                      </div>
                      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn" onClick={() => loadSavedProof(s)}>
                          Load segments
                        </button>
                        <select
                          aria-label="Move this proof to another job"
                          className="btn"
                          defaultValue=""
                          onChange={(e) => {
                            const toJobId = e.target.value;
                            if (toJobId) void moveProofToJob(s, toJobId);
                            e.target.value = '';
                          }}
                        >
                          <option value="">Move to job…</option>
                          {jobs
                            .filter((j) => j.id !== activeJobId)
                            .map((j) => (
                              <option key={j.id} value={j.id}>
                                {j.title}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => void removeProofSession(s.id)}
                        >
                          Delete
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="card" aria-label="Ask PakkaBol" style={{ marginBottom: 16 }}>
          <div className="party-header">
            <h2 style={{ margin: 0 }}>💬 Ask PakkaBol</h2>
            <span className="pill">Deterministic answers · no guessing</span>
          </div>
          <p className="mic-hint" style={{ marginTop: 0 }}>
            Ask by voice or text: “How much?” · “What is pending?” · “What about the basin?” · “Who said that?”
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              aria-label="Ask PakkaBol question"
              className="ask-input"
              placeholder="e.g. How much did we agree? What is pending?"
              value={askText}
              onChange={(e) => setAskText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') askPakkaBol();
              }}
            />
            <button type="button" className="btn btn-primary" onClick={askPakkaBol}>
              Ask
            </button>
            <button
              type="button"
              className={`btn ${recordingParty === 'ask' ? 'btn-record' : ''}`}
              onClick={() => startVoiceFor('ask')}
              disabled={!capabilities.recognitionSupported && recordingParty !== 'ask'}
            >
              {recordingParty === 'ask' ? '■ Listening…' : '🎙 Ask by voice'}
            </button>
          </div>
          {askAnswer && (
            <div className="builder-preview" role="status" aria-live="polite" style={{ marginTop: 12 }}>
              <strong>PakkaBol answer</strong>
              {askAnswer}{' '}
              <button
                type="button"
                className="btn"
                style={{ minHeight: 34, padding: '2px 10px', fontSize: '0.8rem', marginLeft: 6 }}
                onClick={() => void speakText(askAnswer, customerLang)}
              >
                🔊 Hear answer
              </button>
            </div>
          )}
        </section>

        <section className="card" aria-label="Payment ledger" style={{ marginBottom: 16 }}>
          <div className="party-header">
            <h2 style={{ margin: 0 }}>💰 Payment ledger — this job</h2>
            <span className="pill pill-demo">Append-only · claimed ≠ paid</span>
          </div>
          {ledgerSummary.agreedTotal === null && ledgerEvents.length === 0 ? (
            <p className="mic-hint" style={{ marginTop: 0 }}>
              No agreed amount recorded yet. Record the agreed price first, then log payments as they are
              claimed, acknowledged and verified — balances always derive from these events, never typed over.
            </p>
          ) : (
            <>
              <div className="records-stats">
                <div className="record-stat">
                  <b>{ledgerSummary.agreedTotal !== null ? `₹${ledgerSummary.agreedTotal.toLocaleString('en-IN')}` : '—'}</b>
                  Agreed
                </div>
                <div className="record-stat">
                  <b>₹{ledgerSummary.paidConfirmed.toLocaleString('en-IN')}</b>
                  Paid (confirmed)
                </div>
                <div className="record-stat">
                  <b>{ledgerSummary.remaining !== null ? `₹${ledgerSummary.remaining.toLocaleString('en-IN')}` : '—'}</b>
                  Remaining
                </div>
              </div>
              {(ledgerSummary.paidClaimedOnly > 0 || ledgerSummary.disputedTotal > 0) && (
                <p className="mic-hint" style={{ marginTop: 0 }}>
                  {ledgerSummary.paidClaimedOnly > 0 &&
                    `Claimed only (not yet acknowledged): ₹${ledgerSummary.paidClaimedOnly.toLocaleString('en-IN')}. `}
                  {ledgerSummary.disputedTotal > 0 &&
                    `Disputed: ₹${ledgerSummary.disputedTotal.toLocaleString('en-IN')} — both claims preserved.`}
                </p>
              )}
            </>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="number"
              min={0}
              aria-label="Ledger amount"
              className="ask-input"
              style={{ flex: '0 1 150px' }}
              placeholder="₹ amount"
              value={ledgerAmount}
              onChange={(e) => setLedgerAmount(e.target.value)}
            />
            <select
              aria-label="Ledger entry type"
              className="btn"
              value={ledgerKind}
              onChange={(e) => setLedgerKind(e.target.value as 'agreed' | 'payment-claimed' | 'refund')}
            >
              <option value="agreed">Agreed price</option>
              <option value="payment-claimed">Payment claimed</option>
              <option value="refund">Refund</option>
            </select>
            <select
              aria-label="Payment purpose"
              className="btn"
              value={ledgerPurpose}
              onChange={(e) => setLedgerPurpose(e.target.value as PaymentPurpose)}
            >
              <option value="advance">Advance</option>
              <option value="partial">Partial payment</option>
              <option value="additional">Additional payment</option>
              <option value="final">Final payment</option>
            </select>
            <select
              aria-label="Agreed basis"
              className="btn"
              value={ledgerBasis}
              onChange={(e) => setLedgerBasis(e.target.value as 'total' | 'labour_only' | 'estimate')}
            >
              <option value="total">Total incl. parts</option>
              <option value="labour_only">Labour only</option>
              <option value="estimate">Estimate</option>
            </select>
            <input
              type="text"
              aria-label="Ledger scope item"
              className="ask-input"
              style={{ flex: '0 1 170px' }}
              placeholder="Scope item (optional)"
              value={ledgerScopeItem}
              onChange={(e) => setLedgerScopeItem(e.target.value)}
            />
            <input
              type="text"
              aria-label="Ledger note or proof reference"
              className="ask-input"
              style={{ flex: '1 1 200px' }}
              placeholder="Note / proof ref (UPI txn…)"
              value={ledgerNote}
              onChange={(e) => setLedgerNote(e.target.value)}
            />
            <button type="button" className="btn btn-primary" onClick={recordLedgerEntry}>
              Record entry
            </button>
          </div>
          {ledgerEvents.length > 0 && (
            <div className="ambient-log" aria-label="Ledger events">
              {ledgerEvents.map((e) => {
                const st = ledgerStatusByRoot.get(e.id);
                return (
                  <div key={e.id} className="ambient-seg">
                    <strong>{LEDGER_KIND_LABELS[e.kind]}</strong> ₹{e.amount.toLocaleString('en-IN')}
                    {st ? ` · ${st}` : ''}
                    {e.purpose ? ` · ${e.purpose}` : ''}
                    {e.scopeItem ? ` · ${e.scopeItem}` : ''}
                    {' · '}
                    {e.recordedBy} · {new Date(e.atIso).toLocaleString()}
                    {e.note ? ` · ${e.note}` : ''}
                    {e.proofRef ? ` · proof: ${e.proofRef}` : ''}
                    {st && st !== 'reversed' && (
                      <span style={{ marginLeft: 8, display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                        {(st === 'claimed' || st === 'disputed') && (
                          <button type="button" className="btn" style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.8rem' }} onClick={() => ledgerStatusAction(e.id, 'payment-acknowledged')}>
                            Acknowledge
                          </button>
                        )}
                        {(st === 'acknowledged' || st === 'disputed') && (
                          <button type="button" className="btn" style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.8rem' }} onClick={() => ledgerStatusAction(e.id, 'payment-verified')}>
                            Verify
                          </button>
                        )}
                        {st !== 'disputed' && (
                          <button type="button" className="btn" style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.8rem' }} onClick={() => ledgerStatusAction(e.id, 'payment-disputed')}>
                            Dispute
                          </button>
                        )}
                        <button type="button" className="btn" style={{ minHeight: 32, padding: '2px 10px', fontSize: '0.8rem' }} onClick={() => ledgerStatusAction(e.id, 'reversal')}>
                          Reverse
                          </button>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {hasBothStatements && (
          <>
            <section id="compare-section">
              <h2 className="section-title">3. Commitment Comparison &amp; Evidence</h2>
              <div className="term-list">
                {comparisons.map((comp) => {
                  const validRes = isValidResolution(comp);
                  const effectiveState = validRes ? 'AGREED' : comp.state;
                  const res = resolutions[comp.termId];
                  return (
                    <div key={comp.termId} className={`term-row state-${effectiveState}`}>
                      <div className="term-top">
                        <strong>{comp.label}</strong>
                        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span className={`state-badge state-${effectiveState}`}>
                            {validRes ? 'RESOLVED → AGREED' : effectiveState}
                          </span>
                          <button
                            type="button"
                            className="btn btn-saffron"
                            aria-label={`Listen to ${comp.label} in both languages`}
                            onClick={() => void listenToTerm(comp)}
                          >
                            🔊 Listen
                          </button>
                          {!validRes && effectiveState !== 'AGREED' && (
                            <button
                              type="button"
                              className="btn"
                              style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.8rem' }}
                              onClick={() => {
                                setResolutionTarget(comp.termId);
                                setResolutionError(null);
                                scrollToId('resolve-section');
                              }}
                            >
                              Resolve this term
                            </button>
                          )}
                        </span>
                      </div>
                      <div className="positions">
                        <div className="pos-box pos-customer">
                          <strong>Customer:</strong> {comp.customerPosition}
                          {comp.customerSource && <span className="source-quote">“{comp.customerSource}”</span>}
                        </div>
                        <div className="pos-box pos-tech">
                          <strong>Technician:</strong> {comp.technicianPosition}
                          {comp.technicianSource && <span className="source-quote">“{comp.technicianSource}”</span>}
                        </div>
                      </div>
                      {validRes && res ? (
                        <div className="term-resolved">
                          <strong>Resolved Agreement:</strong> {res.resolvedSummary}{' '}
                          <em>(Original statements preserved above)</em>
                        </div>
                      ) : (
                        <div className="term-reason">{comp.reason}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="intervention-box" id="resolve-section">
              <div className="party-header">
                <h2>4. PakkaBol Intervention — Clarify Before Starting</h2>
                <span className="pill pill-demo">Neutral · Never blames either side</span>
              </div>

              {targetComp && targetBilingual ? (
                <>
                  <div className="queue-dots" aria-label="Unresolved terms queue">
                    {comparisons.map((c) => {
                      const done = c.state === 'AGREED' || isValidResolution(c);
                      const isCurrent = c.termId === targetComp.termId;
                      return (
                        <button
                          key={c.termId}
                          type="button"
                          className={`queue-chip ${done ? 'queue-chip-done' : ''}`}
                          style={isCurrent ? { outline: '2px solid #92400e' } : undefined}
                          disabled={done}
                          onClick={() => { setResolutionTarget(c.termId); setResolutionError(null); }}
                        >
                          {done ? '✓ ' : ''}{c.label}
                        </button>
                      );
                    })}
                  </div>

                  <p style={{ margin: '12px 0 4px', fontWeight: 650 }}>{targetBilingual.english}</p>
                  {customerLang !== 'en-IN' && customerLang !== 'en-US' && (
                    <p style={{ margin: '4px 0', fontSize: '0.92rem' }}>
                      <strong>Customer ({customerLang}):</strong> {targetBilingual.customerPrompt}
                    </p>
                  )}
                  {technicianLang !== 'en-IN' && technicianLang !== 'en-US' && technicianLang !== customerLang && (
                    <p style={{ margin: '4px 0 8px', fontSize: '0.92rem' }}>
                      <strong>Technician ({technicianLang}):</strong> {targetBilingual.technicianPrompt}
                    </p>
                  )}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                    <button type="button" className="btn" onClick={() => void speakText(targetBilingual.customerPrompt, customerLang)}>
                      🔊 Speak ({customerLang})
                    </button>
                    {technicianLang !== customerLang && (
                      <button type="button" className="btn" onClick={() => void speakText(targetBilingual.technicianPrompt, technicianLang)}>
                        🔊 Speak ({technicianLang})
                      </button>
                    )}
                  </div>
                  {ttsFallbackNotice && (
                    <div className="banner banner-warn" role="status" style={{ marginTop: 8, marginBottom: 8 }}>
                      <strong>Voice unavailable, read on screen:</strong> <mark>{ttsFallbackNotice}</mark>
                    </div>
                  )}

                  <div className="builder">
                    <h3>Resolve: {targetComp.label}</h3>
                    <div className="mode-row" role="group" aria-label="Resolution input mode">
                      <button type="button" className={`toggle-btn ${resolutionMode === 'builder' ? 'toggle-btn-on' : ''}`} onClick={() => setResolutionMode('builder')}>
                        Guided builder (tap / speak amounts)
                      </button>
                      <button type="button" className={`toggle-btn ${resolutionMode === 'free' ? 'toggle-btn-on' : ''}`} onClick={() => setResolutionMode('free')}>
                        Speak or type freely
                      </button>
                    </div>

                    {resolutionMode === 'builder' ? (
                      <div className="builder-grid">
                        {(targetComp.termId === 'price_boundary' || targetComp.termId === 'parts_coverage') && (
                          <>
                            <div className="field">
                              <label htmlFor="b-amount">Agreed amount (₹)</label>
                              <input id="b-amount" type="number" min={0} value={bAmount} onChange={(e) => setBAmount(e.target.value)} placeholder="e.g. 1800" />
                            </div>
                            {targetComp.termId === 'price_boundary' && (
                              <div className="field">
                                <label>What does the amount cover?</label>
                                <div className="toggle-row">
                                  <button type="button" className={`toggle-btn ${bBasis === 'total' ? 'toggle-btn-on' : ''}`} onClick={() => setBBasis('total')}>Total incl. parts</button>
                                  <button type="button" className={`toggle-btn ${bBasis === 'labour_only' ? 'toggle-btn-on' : ''}`} onClick={() => setBBasis('labour_only')}>Labour only</button>
                                </div>
                              </div>
                            )}
                            {targetComp.termId === 'price_boundary' && (
                              <div className="field">
                                <label>Is it a maximum cap?</label>
                                <div className="toggle-row">
                                  <button type="button" className={`toggle-btn ${bCap ? 'toggle-btn-on' : ''}`} onClick={() => setBCap(true)}>Maximum ₹ cap</button>
                                  <button type="button" className={`toggle-btn ${!bCap ? 'toggle-btn-on' : ''}`} onClick={() => setBCap(false)}>Fixed amount</button>
                                </div>
                              </div>
                            )}
                            {targetComp.termId === 'parts_coverage' && (
                              <div className="field">
                                <label>Parts included?</label>
                                <div className="toggle-row">
                                  <button type="button" className={`toggle-btn ${bPartsIncluded ? 'toggle-btn-on' : ''}`} onClick={() => setBPartsIncluded(true)}>Parts included</button>
                                  <button type="button" className={`toggle-btn ${!bPartsIncluded ? 'toggle-btn-on' : ''}`} onClick={() => setBPartsIncluded(false)}>Parts extra</button>
                                </div>
                              </div>
                            )}
                            {targetComp.termId === 'parts_coverage' && !bPartsIncluded && (
                              <div className="field">
                                <label htmlFor="b-parts-estimate">Parts estimate (₹, optional)</label>
                                <input id="b-parts-estimate" type="number" min={0} value={bPartsEstimate} onChange={(e) => setBPartsEstimate(e.target.value)} placeholder="e.g. 800" />
                              </div>
                            )}
                          </>
                        )}
                        {targetComp.termId === 'extra_work_auth' && (
                          <div className="field">
                            <label>Extra work permission rule</label>
                            <div className="toggle-row">
                              <button type="button" className={`toggle-btn ${bPriorApproval ? 'toggle-btn-on' : ''}`} onClick={() => setBPriorApproval(true)}>Ask customer first — always</button>
                              <button type="button" className={`toggle-btn ${!bPriorApproval ? 'toggle-btn-on' : ''}`} onClick={() => setBPriorApproval(false)}>No prior approval needed</button>
                            </div>
                          </div>
                        )}
                        {(targetComp.termId === 'exclusions' || targetComp.termId === 'repair_scope') && (
                          <div className="field" style={{ gridColumn: '1 / -1' }}>
                            <label htmlFor="b-free">Agreed wording for {targetComp.label}</label>
                            <input id="b-free" type="text" value={bFreeText} onChange={(e) => setBFreeText(e.target.value)} />
                            {targetComp.termId === 'exclusions' && (
                              <div className="toggle-row" style={{ marginTop: 8 }}>
                                {[
                                  'No granite cutting without separate customer approval',
                                  'No tile damage or cutting',
                                  'No cutting or drilling at all',
                                  'No exclusions: standard work only',
                                ].map((s) => (
                                  <button key={s} type="button" className="toggle-btn" style={{ flex: '1 1 200px' }} onClick={() => setBFreeText(s)}>
                                    {s}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                          <button
                            type="button"
                            className={`btn ${recordingParty === 'resolution' ? 'btn-record' : 'btn-primary'}`}
                            onClick={() => startVoiceFor('resolution')}
                            disabled={!capabilities.recognitionSupported && recordingParty !== 'resolution'}
                          >
                            {recordingParty === 'resolution' ? 'Stop Recording Resolution' : 'Speak Resolution'}
                          </button>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => {
                              setResolutionDraft(STAGE_RESOLUTION_2300_TEXT);
                              setResolutionError(null);
                            }}
                          >
                            Backup: Fill ₹2,300 Resolution
                          </button>
                        </div>
                        <textarea
                          aria-label="Resolution statement"
                          className="textarea"
                          placeholder="Speak or enter the agreed resolution for this term (e.g. ₹1,800 maximum total including parts)."
                          value={resolutionDraft}
                          onChange={(e) => {
                            setResolutionDraft(e.target.value);
                            resolutionDraftRef.current = e.target.value;
                            setResolutionError(null);
                          }}
                        />
                      </>
                    )}

                    <div className={`builder-preview ${previewValid ? '' : 'builder-preview-invalid'}`} role="status">
                      <strong>{previewValid ? '✓ Gate-ready wording' : 'Not gate-ready yet'}</strong>
                      {effectiveSentence ? `“${effectiveSentence}”` : 'Build or speak the concrete agreed term above.'}
                      {!previewValid && effectiveSentence && ` — ${TERM_RESOLUTION_HINTS[targetComp.termId]}`}
                    </div>

                    {resolutionError && (
                      <div className="banner banner-error" role="alert" style={{ marginTop: 10, marginBottom: 4 }}>
                        {resolutionError}
                      </div>
                    )}

                    <div className="confirm-row">
                      <label className="ack-card ack-customer">
                        <input type="checkbox" checked={resCustomerAck} onChange={(e) => setResCustomerAck(e.target.checked)} />
                        Customer confirms resolution
                      </label>
                      <label className="ack-card ack-tech">
                        <input type="checkbox" checked={resTechAck} onChange={(e) => setResTechAck(e.target.checked)} />
                        Technician confirms resolution
                      </label>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!effectiveSentence || !resCustomerAck || !resTechAck}
                        onClick={applyResolution}
                      >
                        Save Resolved Term
                      </button>
                    </div>
                    <p className="mic-hint" style={{ margin: 0 }}>
                      Both ticks are required — one person tapping both boxes is exactly what the final voice confirmation below is designed to catch in a live demo.
                    </p>
                  </div>
                </>
              ) : (
                <p style={{ margin: '10px 0 0', fontWeight: 650, color: '#166534' }}>
                  ✓ All blocking terms are agreed or resolved. Now both parties confirm the exact words below to unlock the Verified Job Card.
                </p>
              )}
            </section>

            <section className={`receipt-box receipt-${gateResult.status}`} id="receipt-section" aria-live="polite">
              <div className="party-header">
                <h2 style={{ margin: 0 }}>
                  5. {getAgreementHeading(gateResult.canIssueVerifiedCard)} — Status: {gateResult.status}
                </h2>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn"
                    aria-label="Hear gate status in both languages"
                    onClick={() => {
                      void (async () => {
                        const key = noReadGateKey(gateResult.status);
                        await speakText(getNoReadText(customerLang, key), customerLang);
                        if (technicianLang !== customerLang) {
                          await speakText(getNoReadText(technicianLang, key), technicianLang);
                        }
                      })();
                    }}
                  >
                    🔊 Hear status
                  </button>
                  {gateResult.canIssueVerifiedCard && (
                    <button type="button" className="btn" onClick={copyVerifiedJobCard}>
                      {copiedCard ? '✓ Copied' : 'Copy Job Card'}
                    </button>
                  )}
                  <span className={`state-badge state-${gateResult.canIssueVerifiedCard ? 'AGREED' : 'CONFLICT'}`}>
                    {gateResult.canIssueVerifiedCard ? 'VERIFIED' : 'LOCKED'}
                  </span>
                </div>
              </div>

              {noReadMode && (
                <div className="no-read-gate-visual" aria-hidden="true">
                  {gateResult.canIssueVerifiedCard ? '✅' : gateResult.status === 'BLOCKED' ? '⛔' : '⚠️'}
                </div>
              )}

              {!gateResult.canIssueVerifiedCard ? (
                <div>
                  <p style={{ margin: '6px 0' }}>
                    <strong>Agreement not yet verified.</strong> Resolve all blocking/missing terms and have both parties confirm below:
                  </p>
                  <ul style={{ margin: '6px 0 12px 18px' }}>
                    {gateResult.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div>
                  <p style={{ margin: '6px 0', color: '#15803d', fontWeight: 600 }}>
                    Shared understanding verified by both parties.
                  </p>
                  <ul style={{ margin: '8px 0 12px 18px' }}>
                    {comparisons.map((c) => {
                      const r = resolutions[c.termId];
                      const valid = isResolutionValidForComparison(c, r, resolutions);
                      return (
                        <li key={c.termId}>
                          <strong>{c.label}:</strong> {valid && r ? r.resolvedSummary : `${c.customerPosition} (Agreed)`}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {gateResult.canIssueVerifiedCard && verifiedCardText && (
                <div className="jobcard-print-area">
                  <div className="jobcard-preview">
                    <span className="verified-stamp">VERIFIED</span>
                    {verifiedCardText}
                  </div>
                  <div className="share-row">
                    <a
                      className="btn btn-whatsapp"
                      href={`https://wa.me/?text=${encodeURIComponent(verifiedCardText)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Share on WhatsApp
                    </a>
                    <button type="button" className="btn" onClick={() => void shareJobCard()}>
                      Share…
                    </button>
                    <button type="button" className="btn" onClick={downloadJobCard}>
                      Download .txt
                    </button>
                    <button type="button" className="btn" onClick={() => window.print()}>
                      Print card
                    </button>
                  </div>
                </div>
              )}

              {manualCopyCardText && (
                <div className="banner banner-warn" style={{ marginTop: 8 }}>
                  <div style={{ marginBottom: 6 }}>Clipboard is unavailable on this origin. Select and copy the card below:</div>
                  <textarea
                    readOnly
                    aria-label="Copyable Verified Job Card"
                    className="textarea"
                    value={manualCopyCardText}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </div>
              )}

              <div className="confirm-row">
                <button
                  type="button"
                  className={`btn ${confirmation.customerConfirmed ? 'btn-customer' : ''}`}
                  disabled={Boolean(pendingReadbackConsent) || gateResult.canIssueVerifiedCard}
                  onClick={() => openBoundaryConsentPrompt('customer')}
                >
                  {confirmation.customerConfirmed ? '✓ Customer Confirmed' : '1. Hand to Customer → Confirm'}
                </button>
                <button
                  type="button"
                  className={`btn ${confirmation.technicianConfirmed ? 'btn-tech' : ''}`}
                  disabled={
                    Boolean(pendingReadbackConsent) ||
                    gateResult.canIssueVerifiedCard ||
                    (!confirmation.customerConfirmed && !confirmation.technicianConfirmed)
                  }
                  onClick={() => openBoundaryConsentPrompt('technician')}
                >
                  {confirmation.technicianConfirmed ? '✓ Technician Confirmed' : '2. Hand to Technician → Confirm'}
                </button>
              </div>

              {activeConsentPrompt && (
                <div className="banner banner-warn consent-prompt" role="region" aria-label="Boundary confirmation prompt">
                  <p style={{ margin: '0 0 8px' }}>
                    <strong>{activeConsentPrompt.questionText}</strong>
                  </p>
                  <div className="consent-boundary">{activeConsentPrompt.displayedBoundary}</div>
                  {recordingParty === 'consent' && interimText && <div className="interim">Listening: {interimText}</div>}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-primary" onClick={() => submitBoundaryConsent('Yes')}>
                      Yes, confirm these exact terms
                    </button>
                    <button
                      type="button"
                      className={`btn ${recordingParty === 'consent' ? 'btn-record' : 'btn-saffron'}`}
                      onClick={() => startVoiceFor('consent')}
                      disabled={!capabilities.recognitionSupported && recordingParty !== 'consent'}
                    >
                      {recordingParty === 'consent' ? '■ Stop voice confirmation' : `🎙 Speak my confirmation (${consentPartyLang})`}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void speakText(activeConsentPrompt.displayedBoundary.replace(/\n/g, '. '), customerLang)}
                    >
                      🔊 Hear terms ({customerLang})
                    </button>
                    {technicianLang !== customerLang && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => void speakText(activeConsentPrompt.displayedBoundary.replace(/\n/g, '. '), technicianLang)}
                      >
                        🔊 Hear terms ({technicianLang})
                      </button>
                    )}
                    <button type="button" className="btn" onClick={() => submitBoundaryConsent('No, change')}>
                      No, change terms
                    </button>
                  </div>
                  <p style={{ margin: '8px 0 0', fontSize: '0.82rem' }}>
                    Voice tip: say “yes” / “haan” / “అవును” / “ಹೌದು” / “हाँ” in the pinned language. Anything unclear is rejected — never guessed as agreement.
                  </p>
                </div>
              )}

              {consentError && (
                <div className="banner banner-error" role="alert">
                  {consentError}
                </div>
              )}

              <p className="disclaimer">
                Note: PakkaBol is a spoken-clarity and mismatch-prevention job card, not a legally binding contract. Privacy:
                Browser Web Speech API streams mic audio to your browser vendor&apos;s speech service. Session recovery stores
                active transcripts, resolutions, and consent state in browser sessionStorage so an accidental refresh can
                resume; verified cards are additionally kept in this device&apos;s localStorage history. Clicking Copy /
                Share writes the verified summary to your clipboard or share sheet only when you tap it.
              </p>
            </section>
          </>
        )}

        <JobHistory
          entries={history.filter((h) => (h.jobId ?? activeJobId) === activeJobId)}
          onLoad={loadHistoryEntry}
          onClear={clearHistory}
        />

        <section className="explainer" aria-label="How PakkaBol works">
          <div className="explainer-card">
            <h3>1 · Two voices, pinned languages</h3>
            <p>Customer and technician speak independently — English, Telugu, Kannada or Hindi, live mic, Wispr Flow dictation, or a labelled clip. No translation guesswork.</p>
          </div>
          <div className="explainer-card">
            <h3>2 · Evidence, not vibes</h3>
            <p>Every term is extracted with its source quote and compared as AGREED / CONFLICT / UNCONFIRMED / AMBIGUOUS. Same number, different meaning still blocks.</p>
          </div>
          <div className="explainer-card">
            <h3>3 · A gate nobody can click past</h3>
            <p>The deterministic Receipt Gate unlocks the Verified Job Card only when all 5 terms agree and both parties confirm the exact words — by voice or tap.</p>
          </div>
        </section>
      </main>

      {ambientActive && (
        <div className="rec-indicator" role="status" aria-label="Recording on this device">
          <span className="rec-dot" aria-hidden="true" /> REC — recording on this device
        </div>
      )}

      <footer className="app-footer">
        PakkaBol · Built for doorstep clarity in Indian home repair · Zero API keys · Works in Chrome/Edge for live voice in te-IN / kn-IN
      </footer>
    </div>
  );
}
