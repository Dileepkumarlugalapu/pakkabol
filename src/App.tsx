import { useEffect, useMemo, useRef, useState } from 'react';
import { compareCommitments } from './engine/comparator';
import {
  BoundConsentRecord,
  ConsentPrompt,
  createConsentPrompt,
  invalidateStaleConsents,
  submitConsentResponse,
  toPartyConfirmation,
} from './engine/consentBinder';
import { FROZEN_KITCHEN_PIPE_DEMO } from './engine/demoScenarios';
import { extractCommitments } from './engine/extractor';
import { selectNextIntervention } from './engine/intervention';
import {
  computeResolutionHash,
  computeSessionHash,
  evaluateReceiptGate,
  isResolutionValidForComparison,
} from './engine/receiptGate';
import {
  Party,
  ResolutionRecord,
  TermComparison,
  TermId,
} from './engine/schema';
import { VoiceDiagnostics } from './components/VoiceDiagnostics';
import { formatBilingualInterventionPair } from './voice/bilingualIntervention';
import {
  buildBilingualJobCard,
  getAgreementHeading,
} from './voice/bilingualJobCard';
import {
  clearSessionState,
  loadSessionState,
  PersistedSessionState,
  restoreSessionConsents,
  saveSessionState,
} from './voice/sessionRecovery';
import {
  getSpeechCapabilities,
} from './voice/speech';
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
  DEFAULT_BUNDLED_TTS_CLIPS,
  STAGE_CONFLICT_BACKUP,
  STAGE_LIVENESS_1600_BACKUP,
  STAGE_RESOLUTION_2300_TEXT,
  StageBackupScenario,
} from './voice/stageBackups';

export default function App() {
  const capabilities = useMemo(() => getSpeechCapabilities(), []);

  const [customerLang, setCustomerLang] = useState<SupportedVoiceLang>('en-IN');
  const [technicianLang, setTechnicianLang] = useState<SupportedVoiceLang>('en-IN');
  const [customerTranscript, setCustomerTranscript] = useState('');
  const [technicianTranscript, setTechnicianTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [recordingParty, setRecordingParty] = useState<Party | 'resolution' | null>(null);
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
  const [isProjectorView, setIsProjectorView] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState<PersistedSessionState | null>(() =>
    loadSessionState()
  );

  const [resolutions, setResolutions] = useState<Partial<Record<TermId, ResolutionRecord>>>({});
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [resCustomerAck, setResCustomerAck] = useState(false);
  const [resTechAck, setResTechAck] = useState(false);

  const [resolutionError, setResolutionError] = useState<string | null>(null);

  const [consents, setConsents] = useState<Partial<Record<Party, BoundConsentRecord>>>({});
  const [activeConsentPrompt, setActiveConsentPrompt] = useState<ConsentPrompt | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);

  const voiceRef = useRef<SpeechInputAdapter | null>(null);
  const customerTranscriptRef = useRef(customerTranscript);
  const technicianTranscriptRef = useRef(technicianTranscript);
  const resolutionDraftRef = useRef(resolutionDraft);
  customerTranscriptRef.current = customerTranscript;
  technicianTranscriptRef.current = technicianTranscript;
  resolutionDraftRef.current = resolutionDraft;
  const ttsRef = useRef<BrowserTTSAdapter | null>(null);
  if (!ttsRef.current && typeof window !== 'undefined') {
    ttsRef.current = new BrowserTTSAdapter(
      undefined,
      new BundledAudioAdapter(DEFAULT_BUNDLED_TTS_CLIPS)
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

  const activeIntervention = useMemo(
    () => selectNextIntervention(comparisons, resolutions),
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

  function invalidateConfirmations() {
    setConsents({});
    setActiveConsentPrompt(null);
    setConsentError(null);
  }

  function updateCustomerTranscript(next: string, fromDemo = false) {
    setCustomerTranscript(next);
    if (!fromDemo) setIsDemoSampleMode(false);
    invalidateConfirmations();
  }

  function updateTechnicianTranscript(next: string, fromDemo = false, fromRecorded = false) {
    setTechnicianTranscript(next);
    if (!fromDemo) setIsDemoSampleMode(false);
    if (!fromRecorded) setIsRecordedAudioMode(false);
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

  function startVoiceFor(target: Party | 'resolution') {
    setSpeechError(null);
    setLowConfidencePrompt(null);
    if (recordingParty !== null) {
      stopActiveVoice();
      if (recordingParty === target) return;
    }

    const pinnedLang = target === 'technician' ? technicianLang : customerLang;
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
          if (result.blockTranscript || !result.transcript) return;
          const liveBase =
            target === 'customer'
              ? customerTranscriptRef.current
              : target === 'technician'
                ? technicianTranscriptRef.current
                : resolutionDraftRef.current;
          const combined = [liveBase.trim(), result.transcript].filter(Boolean).join(' ');
          if (target === 'customer') {
            updateCustomerTranscript(combined);
          } else if (target === 'technician') {
            updateTechnicianTranscript(combined);
          } else {
            setResolutionDraft(combined);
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

  async function runRecordedTechnicianAudio(withClip = false, synthesised = true) {
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    setTechnicianLang('kn-IN');
    let audioUrl: string | null = withClip ? '/audio/technician_kn.mp3' : null;
    let audioByteSize: number | null = null;
    if (audioUrl && typeof fetch !== 'undefined') {
      try {
        const resp = await fetch(audioUrl);
        if (!resp.ok) {
          audioUrl = null;
        } else {
          const buf = await resp.arrayBuffer();
          audioByteSize = buf.byteLength;
          if (audioByteSize < 1024) {
            audioUrl = null;
          }
        }
      } catch {
        audioUrl = null;
      }
    }
    const adapter = new RecordedAudioAdapter({
      audioUrl,
      verifiedTranscript:
        'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.',
      lang: 'kn-IN',
      speaker: 'technician',
      isSynthesised: synthesised,
      audioByteSize,
    });
    adapter.start(
      (result) => {
        setRecordedAudioUrl(audioUrl);
        setIsSynthesisedClip(synthesised);
        setIsRecordedAudioMode(true);
        updateTechnicianTranscript(result.transcript, false, true);
      },
      (msg) => setSpeechError(msg),
      () => {}
    );
  }

  function loadFrozenDemoSample() {
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    setPendingRecovery(null);
    setCustomerTranscript(FROZEN_KITCHEN_PIPE_DEMO.customerTranscript);
    setTechnicianTranscript(FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript);
    setResolutions({});
    setResolutionDraft('');
    setResCustomerAck(false);
    setResTechAck(false);
    setIsDemoSampleMode(true);
    setIsRecordedAudioMode(false);
    setRecordedAudioUrl(null);
    setIsSynthesisedClip(false);
    invalidateConfirmations();
  }

  function loadCrossLangDemoSample() {
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    setTtsFallbackNotice(null);
    setPendingRecovery(null);
    setCustomerLang('te-IN');
    setTechnicianLang('kn-IN');
    setCustomerTranscript('గ్యాస్ రీఫిల్ కావాలి. మొత్తం వెయ్యి ఐదు వందలు, అన్ని కలిపి.');
    setTechnicianTranscript(
      'ಗ್ಯಾಸ್ ರೀಫಿಲ್ ಮಾಡ್ತೀನಿ. ಒಂದು ಸಾವಿರದ ಐನೂರು ಲೇಬರ್ ಚಾರ್ಜ್. ಗ್ಯಾಸ್ ಬೇರೆ, ಎಂಟು ನೂರು ಆಗುತ್ತೆ.'
    );
    setResolutions({});
    setResolutionDraft('');
    setResCustomerAck(false);
    setResTechAck(false);
    setIsDemoSampleMode(true);
    setIsRecordedAudioMode(false);
    setRecordedAudioUrl(null);
    setIsSynthesisedClip(false);
    invalidateConfirmations();
  }

  function resumeSavedSession() {
    if (!pendingRecovery) return;
    stopActiveVoice();
    setCustomerLang(pendingRecovery.customerLang);
    setTechnicianLang(pendingRecovery.technicianLang);
    setCustomerTranscript(pendingRecovery.customerTranscript);
    setTechnicianTranscript(pendingRecovery.technicianTranscript);
    setResolutions(pendingRecovery.resolutions ?? {});
    setConsents(restoreSessionConsents(pendingRecovery));
    setIsDemoSampleMode(Boolean(pendingRecovery.isDemoSampleMode));
    setIsRecordedAudioMode(Boolean(pendingRecovery.isRecordedAudioMode));
    setRecordedAudioUrl(pendingRecovery.recordedAudioUrl ?? null);
    setIsSynthesisedClip(Boolean(pendingRecovery.isSynthesisedClip));
    setPendingRecovery(null);
  }

  function resetAll() {
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    setTtsFallbackNotice(null);
    setPendingRecovery(null);
    clearSessionState();
    setCustomerTranscript('');
    setTechnicianTranscript('');
    setResolutions({});
    setResolutionDraft('');
    setResCustomerAck(false);
    setResTechAck(false);
    setIsDemoSampleMode(false);
    setIsRecordedAudioMode(false);
    setRecordedAudioUrl(null);
    setIsSynthesisedClip(false);
    invalidateConfirmations();
  }

  function applyResolution() {
    if (!activeIntervention) return;
    const comp = comparisons.find((c) => c.termId === activeIntervention.termId);
    if (!comp || !resolutionDraft.trim() || !resCustomerAck || !resTechAck) return;

    const record: ResolutionRecord = {
      termId: comp.termId,
      resolvedSummary: resolutionDraft.trim(),
      originalCustomerPosition: comp.customerPosition,
      originalTechnicianPosition: comp.technicianPosition,
      resolvedByTranscript: resolutionDraft.trim(),
      customerConfirmed: true,
      technicianConfirmed: true,
      summaryHash: computeResolutionHash({
        termId: comp.termId,
        resolvedSummary: resolutionDraft.trim(),
        originalCustomerPosition: comp.customerPosition,
        originalTechnicianPosition: comp.technicianPosition,
      }),
    };

    if (!isResolutionValidForComparison(comp, record, resolutions)) {
      setResolutionError(
        `Resolution for "${comp.label}" is incomplete, ambiguous, or contradicts another agreed term. State the concrete agreed term clearly.`
      );
      return;
    }

    setResolutionError(null);
    setResolutions((prev) => ({ ...prev, [comp.termId]: record }));
    setResolutionDraft('');
    setResCustomerAck(false);
    setResTechAck(false);
    invalidateConfirmations();
  }

  function openBoundaryConsentPrompt(party: Party) {
    setConsentError(null);
    const summaryText = comparisons
      .map((c) => {
        const r = resolutions[c.termId];
        const valid = isResolutionValidForComparison(c, r, resolutions);
        return `${c.label}: ${valid && r ? r.resolvedSummary : c.customerPosition}`;
      })
      .join(' | ');

    setActiveConsentPrompt(
      createConsentPrompt({
        promptId: `${party}-${currentHash}-${Date.now()}`,
        party,
        summaryHash: currentHash,
        displayedBoundary: summaryText,
        questionText: `Confirm all 5 agreement boundaries as ${party === 'customer' ? 'Customer' : 'Technician'}?`,
        windowMs: 60000,
      })
    );
  }

  function submitBoundaryConsent(answer: 'Yes' | 'No, change') {
    if (!activeConsentPrompt) return;
    const res = submitConsentResponse({
      activePrompt: activeConsentPrompt,
      responsePromptId: activeConsentPrompt.promptId,
      currentSummaryHash: currentHash,
      rawResponse: answer,
    });
    if (!res.accepted || !res.record) {
      setConsentError(`Consent not recorded (${res.reason}).`);
      if (res.reason === 'REJECTED_BY_PARTY') {
        setActiveConsentPrompt(null);
      }
      return;
    }
    setConsentError(null);
    setConsents((prev) => ({
      ...invalidateStaleConsents(prev, currentHash),
      [activeConsentPrompt.party]: res.record!,
    }));
    setActiveConsentPrompt(null);
  }

  const [copiedCard, setCopiedCard] = useState(false);
  const [manualCopyCardText, setManualCopyCardText] = useState<string | null>(null);

  const hasBothStatements =
    customerTranscript.trim().length > 0 && technicianTranscript.trim().length > 0;
  const hasCustomer = customerTranscript.trim().length > 0;
  const hasTechnician = technicianTranscript.trim().length > 0;

  const bilingualIntervention = useMemo(
    () =>
      activeIntervention
        ? formatBilingualInterventionPair(activeIntervention, customerLang, technicianLang)
        : null,
    [activeIntervention, customerLang, technicianLang]
  );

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
    pendingRecovery,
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
  ]);

  function copyVerifiedJobCard() {
    if (!gateResult.canIssueVerifiedCard) return;
    const cardText = buildBilingualJobCard({
      comparisons,
      resolutions,
      customerLang,
      technicianLang,
    });
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(cardText)
        .then(() => {
          setCopiedCard(true);
          setManualCopyCardText(null);
          setTimeout(() => setCopiedCard(false), 2500);
        })
        .catch(() => {
          setManualCopyCardText(cardText);
        });
    } else {
      setManualCopyCardText(cardText);
    }
  }

  function loadStageBackup(scenario: StageBackupScenario) {
    stopActiveVoice();
    setSpeechError(null);
    setLowConfidencePrompt(null);
    setTtsFallbackNotice(null);
    setPendingRecovery(null);
    setCustomerLang(scenario.customerLang);
    setTechnicianLang(scenario.technicianLang);
    setCustomerTranscript(scenario.customerTranscript);
    setTechnicianTranscript(scenario.technicianTranscript);
    setResolutions({});
    setResolutionDraft('');
    setResCustomerAck(false);
    setResTechAck(false);
    setIsDemoSampleMode(true);
    setIsRecordedAudioMode(false);
    setRecordedAudioUrl(null);
    setIsSynthesisedClip(false);
    invalidateConfirmations();
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>PakkaBol</h1>
          <p>Two-party spoken agreement mismatch blocker for home repair</p>
        </div>
        <div className="topbar-controls">
          <span className="pill">Keyless Local Mode · Zero Secrets</span>
          {isDemoSampleMode && (
            <span className="pill pill-demo">Demo Sample (Scripted — Not Live Mic)</span>
          )}
          {isRecordedAudioMode && (
            <span className="pill pill-demo" data-testid="recorded-audio-badge">
              {getRecordedModeBadge(recordedAudioUrl, isSynthesisedClip)}
            </span>
          )}
          <button type="button" className="btn" onClick={loadFrozenDemoSample}>
            Load Demo Sample
          </button>
          <button type="button" className="btn" onClick={loadCrossLangDemoSample}>
            Cross-Lang Demo (TE ↔ KN)
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setIsProjectorView((v) => !v)}
          >
            {isProjectorView ? 'Standard View' : 'Projector'}
          </button>
          <button type="button" className="btn" onClick={resetAll}>
            Start Over
          </button>
        </div>
      </header>

      {pendingRecovery && (
        <div className="banner banner-warn" role="status" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>
            Resume agreement from {new Date(pendingRecovery.savedAtIso).toLocaleTimeString()}?
          </span>
          <button type="button" className="btn btn-primary" onClick={resumeSavedSession}>
            Resume agreement
          </button>
          <button type="button" className="btn" onClick={resetAll}>
            Start over
          </button>
        </div>
      )}

      {isProjectorView && (
        <section
          className="card"
          aria-label="Projector view"
          style={{ fontSize: '1.15rem', border: '2px solid #0f172a', marginBottom: 16 }}
        >
          <div className="party-header">
            <h2 style={{ margin: 0 }}>
              Projector View — {getAgreementHeading(gateResult.canIssueVerifiedCard)}
            </h2>
            <span className={`state-badge state-${gateResult.canIssueVerifiedCard ? 'AGREED' : 'CONFLICT'}`}>
              {gateResult.status}
            </span>
          </div>
          <div className="grid-2" style={{ marginTop: 10 }}>
            <div className="pos-box">
              <strong>Customer ({customerLang}):</strong>
              <p style={{ margin: '6px 0 0' }}>{customerTranscript || '—'}</p>
            </div>
            <div className="pos-box">
              <strong>Technician ({technicianLang}):</strong>
              <p style={{ margin: '6px 0 0' }}>{technicianTranscript || '—'}</p>
            </div>
          </div>
          <div className="term-list" style={{ marginTop: 12 }}>
            {comparisons.map((comp) => {
              const res = resolutions[comp.termId];
              const validRes = isResolutionValidForComparison(comp, res, resolutions);
              const effectiveState = validRes ? 'AGREED' : comp.state;
              const isConflict = effectiveState === 'CONFLICT' || effectiveState === 'AMBIGUOUS';
              return (
                <div
                  key={comp.termId}
                  className="term-row"
                  style={isConflict ? { border: '2px solid #dc2626', background: '#fef2f2' } : undefined}
                >
                  <div className="term-top">
                    <strong>{comp.label}</strong>
                    <span className={`state-badge state-${effectiveState}`}>
                      {validRes ? 'RESOLVED → AGREED' : effectiveState}
                    </span>
                  </div>
                  <div>
                    Customer: {comp.customerPosition} | Technician: {comp.technicianPosition}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!capabilities.recognitionSupported && (
        <div className="banner banner-warn">{capabilities.browserHint}</div>
      )}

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

      <div
        className="card"
        style={{ padding: '10px 14px', marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
        aria-label="Stage backup controls"
      >
        <strong style={{ fontSize: '0.86rem' }}>Stage Backup (Zero-Wi-Fi Safe):</strong>
        <button
          type="button"
          className="btn"
          onClick={() => loadStageBackup(STAGE_CONFLICT_BACKUP)}
        >
          {STAGE_CONFLICT_BACKUP.label}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => loadStageBackup(STAGE_LIVENESS_1600_BACKUP)}
        >
          {STAGE_LIVENESS_1600_BACKUP.label}
        </button>
      </div>

      <nav aria-label="Agreement workflow steps" className="stepper">
        <div className={`step-pill ${hasCustomer ? 'step-done' : 'step-active'}`}>
          1. Customer Speaks
        </div>
        <div
          className={`step-pill ${
            hasTechnician ? 'step-done' : hasCustomer ? 'step-active' : ''
          }`}
        >
          2. Technician Speaks
        </div>
        <div
          className={`step-pill ${
            hasBothStatements && !activeIntervention
              ? 'step-done'
              : hasBothStatements
                ? 'step-active'
                : ''
          }`}
        >
          3. Compare &amp; Resolve
        </div>
        <div className={`step-pill ${gateResult.canIssueVerifiedCard ? 'step-done' : ''}`}>
          4. Verified Job Card
        </div>
      </nav>

      <main>
      <section className="grid-2">
        <div className="card card-customer">
          <div className="party-header">
            <h2>1. Customer Speaks</h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <select
                aria-label="Customer speech language"
                className="btn"
                value={customerLang}
                onChange={(e) => setCustomerLang(e.target.value as SupportedVoiceLang)}
              >
                <option value="en-IN">en-IN</option>
                <option value="te-IN">te-IN (Telugu)</option>
                <option value="kn-IN">kn-IN (Kannada)</option>
                <option value="hi-IN">hi-IN (Hindi)</option>
                <option value="en-US">en-US</option>
              </select>
              <button
                type="button"
                className={`btn ${recordingParty === 'customer' ? 'btn-record' : 'btn-customer'}`}
                onClick={() => startVoiceFor('customer')}
                disabled={!capabilities.recognitionSupported && recordingParty !== 'customer'}
              >
                {recordingParty === 'customer' ? 'Stop Recording' : 'Speak (Customer)'}
              </button>
            </div>
          </div>
          <textarea
            aria-label="Customer transcript"
            className="textarea"
            placeholder="e.g. Replace the leaking pipe. Don't cut the granite. Maximum ₹1,500 including parts. Any extra work, ask me first."
            value={customerTranscript}
            onChange={(e) => updateCustomerTranscript(e.target.value)}
          />
          {recordingParty === 'customer' && interimText && (
            <div className="interim">Listening: {interimText}</div>
          )}
          <div className="extracted-tags">
            <span className="tag">
              Scope: {customerCommitments.work.repairItems.value.join(', ') || '—'}
            </span>
            <span className="tag">
              Exclusions: {customerCommitments.work.exclusions.value.join(', ') || '—'}
            </span>
            <span className="tag">
              Price:{' '}
              {customerCommitments.price.amount.value !== null
                ? `₹${customerCommitments.price.amount.value} (${customerCommitments.price.basis.value})`
                : '—'}
            </span>
          </div>
        </div>

        <div className="card card-tech">
          <div className="party-header">
            <h2>2. Technician Speaks</h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <select
                aria-label="Technician speech language"
                className="btn"
                value={technicianLang}
                onChange={(e) => setTechnicianLang(e.target.value as SupportedVoiceLang)}
              >
                <option value="en-IN">en-IN</option>
                <option value="kn-IN">kn-IN (Kannada)</option>
                <option value="te-IN">te-IN (Telugu)</option>
                <option value="hi-IN">hi-IN (Hindi)</option>
                <option value="en-US">en-US</option>
              </select>
              <button
                type="button"
                className={`btn ${recordingParty === 'technician' ? 'btn-record' : 'btn-tech'}`}
                onClick={() => startVoiceFor('technician')}
                disabled={!capabilities.recognitionSupported && recordingParty !== 'technician'}
              >
                {recordingParty === 'technician' ? 'Stop Recording' : 'Speak (Technician)'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void runRecordedTechnicianAudio(true, true)}
              >
                Play technician clip
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => runRecordedTechnicianAudio(false, false)}
              >
                Recorded Technician (Solo)
              </button>
            </div>
          </div>
          <textarea
            aria-label="Technician transcript"
            className="textarea"
            placeholder="e.g. I can replace the pipe. Granite may need cutting. ₹1,500 is labour only, parts extra."
            value={technicianTranscript}
            onChange={(e) => updateTechnicianTranscript(e.target.value)}
          />
          {recordingParty === 'technician' && interimText && (
            <div className="interim">Listening: {interimText}</div>
          )}
          <div className="extracted-tags">
            <span className="tag">
              Scope: {technicianCommitments.work.repairItems.value.join(', ') || '—'}
            </span>
            <span className="tag">
              May Cut/Alter: {technicianCommitments.work.allowedActions.value.join(', ') || '—'}
            </span>
            <span className="tag">
              Price:{' '}
              {technicianCommitments.price.amount.value !== null
                ? `₹${technicianCommitments.price.amount.value} (${technicianCommitments.price.basis.value})`
                : '—'}
            </span>
          </div>
        </div>
      </section>

      {hasBothStatements && (
        <>
          <section>
            <h2 className="section-title">3. Commitment Comparison & Evidence</h2>
            <div className="term-list">
              {comparisons.map((comp) => {
                const res = resolutions[comp.termId];
                const validRes = isResolutionValidForComparison(comp, res, resolutions);
                const effectiveState = validRes ? 'AGREED' : comp.state;

                return (
                  <div key={comp.termId} className="term-row">
                    <div className="term-top">
                      <strong>{comp.label}</strong>
                      <span className={`state-badge state-${effectiveState}`}>
                        {validRes ? 'RESOLVED → AGREED' : effectiveState}
                      </span>
                    </div>
                    <div className="positions">
                      <div className="pos-box">
                        <strong>Customer:</strong> {comp.customerPosition}
                        {comp.customerSource && (
                          <span className="source-quote">“{comp.customerSource}”</span>
                        )}
                      </div>
                      <div className="pos-box">
                        <strong>Technician:</strong> {comp.technicianPosition}
                        {comp.technicianSource && (
                          <span className="source-quote">“{comp.technicianSource}”</span>
                        )}
                      </div>
                    </div>
                    {validRes && res ? (
                      <div style={{ marginTop: 8, fontSize: '0.88rem', color: '#15803d' }}>
                        <strong>Resolved Agreement:</strong> {res.resolvedSummary}{' '}
                        <em>(Original statements preserved above)</em>
                      </div>
                    ) : (
                      <div style={{ marginTop: 6, fontSize: '0.85rem', color: '#4b5563' }}>
                        {comp.reason}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {activeIntervention && bilingualIntervention && (
            <section className="intervention-box">
              <div className="party-header">
                <h2 style={{ margin: 0, fontSize: '1.08rem' }}>
                  4. PakkaBol Intervention — Clarify Before Starting
                </h2>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      if (!ttsRef.current) {
                        setTtsFallbackNotice(bilingualIntervention.customerPrompt);
                        return;
                      }
                      const res = await ttsRef.current.speak(
                        bilingualIntervention.customerPrompt,
                        customerLang
                      );
                      if (res.voiceUnavailable) {
                        setTtsFallbackNotice(res.spokenText);
                      } else {
                        setTtsFallbackNotice(null);
                      }
                    }}
                  >
                    Speak ({customerLang})
                  </button>
                  {technicianLang !== customerLang && (
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        if (!ttsRef.current) {
                          setTtsFallbackNotice(bilingualIntervention.technicianPrompt);
                          return;
                        }
                        const res = await ttsRef.current.speak(
                          bilingualIntervention.technicianPrompt,
                          technicianLang
                        );
                        if (res.voiceUnavailable) {
                          setTtsFallbackNotice(res.spokenText);
                        } else {
                          setTtsFallbackNotice(null);
                        }
                      }}
                    >
                      Speak ({technicianLang})
                    </button>
                  )}
                </div>
              </div>
              {ttsFallbackNotice && (
                <div
                  className="banner banner-warn"
                  role="status"
                  style={{ marginTop: 8, marginBottom: 8 }}
                >
                  <strong>Voice unavailable, read on screen:</strong>{' '}
                  <mark>{ttsFallbackNotice}</mark>
                </div>
              )}
              <p style={{ margin: '6px 0 6px' }}>{bilingualIntervention.english}</p>
              {customerLang !== 'en-IN' && customerLang !== 'en-US' && (
                <p style={{ margin: '4px 0', fontSize: '0.9rem' }}>
                  <strong>Customer ({customerLang}):</strong>{' '}
                  {bilingualIntervention.customerPrompt}
                </p>
              )}
              {technicianLang !== 'en-IN' &&
                technicianLang !== 'en-US' &&
                technicianLang !== customerLang && (
                  <p style={{ margin: '4px 0 8px', fontSize: '0.9rem' }}>
                    <strong>Technician ({technicianLang}):</strong>{' '}
                    {bilingualIntervention.technicianPrompt}
                  </p>
                )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <button
                  type="button"
                  className={`btn ${recordingParty === 'resolution' ? 'btn-record' : 'btn-primary'}`}
                  onClick={() => startVoiceFor('resolution')}
                  disabled={!capabilities.recognitionSupported && recordingParty !== 'resolution'}
                >
                  {recordingParty === 'resolution'
                    ? 'Stop Recording Resolution'
                    : 'Speak Resolution'}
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
                  setResolutionError(null);
                }}
              />
              {resolutionError && (
                <div className="banner banner-error" role="alert" style={{ marginTop: 8, marginBottom: 4 }}>
                  {resolutionError}
                </div>
              )}
              <div className="confirm-row">
                <label>
                  <input
                    type="checkbox"
                    checked={resCustomerAck}
                    onChange={(e) => setResCustomerAck(e.target.checked)}
                  />{' '}
                  Customer confirms resolution
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={resTechAck}
                    onChange={(e) => setResTechAck(e.target.checked)}
                  />{' '}
                  Technician confirms resolution
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!resolutionDraft.trim() || !resCustomerAck || !resTechAck}
                  onClick={applyResolution}
                >
                  Save Resolved Term
                </button>
              </div>
            </section>
          )}

          <section
            className={`receipt-box receipt-${gateResult.status}`}
            aria-live="polite"
          >
            <div className="party-header">
              <h2 style={{ margin: 0 }}>
                5. {getAgreementHeading(gateResult.canIssueVerifiedCard)} — Status:{' '}
                {gateResult.status}
              </h2>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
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

            {manualCopyCardText && (
              <div className="banner banner-warn" style={{ marginTop: 8 }}>
                <div style={{ marginBottom: 6 }}>
                  Clipboard is unavailable on this origin. Select and copy the card below:
                </div>
                <textarea
                  readOnly
                  aria-label="Copyable Verified Job Card"
                  className="textarea"
                  value={manualCopyCardText}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </div>
            )}

            {!gateResult.canIssueVerifiedCard ? (
              <div>
                <p style={{ margin: '6px 0' }}>
                  <strong>Agreement not yet verified.</strong> Resolve all blocking/missing terms and
                  have both parties confirm below:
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
                        <strong>{c.label}:</strong>{' '}
                        {valid && r ? r.resolvedSummary : `${c.customerPosition} (Agreed)`}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="confirm-row">
              <button
                type="button"
                className={`btn ${confirmation.customerConfirmed ? 'btn-customer' : ''}`}
                disabled={Boolean(pendingReadbackConsent) || gateResult.canIssueVerifiedCard}
                onClick={() => openBoundaryConsentPrompt('customer')}
              >
                {confirmation.customerConfirmed
                  ? '✓ Customer Confirmed'
                  : '1. Hand to Customer → Confirm'}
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
                {confirmation.technicianConfirmed
                  ? '✓ Technician Confirmed'
                  : '2. Hand to Technician → Confirm'}
              </button>
            </div>

            {activeConsentPrompt && (
              <div className="banner banner-warn" role="region" aria-label="Boundary confirmation prompt">
                <p style={{ margin: '0 0 8px' }}>
                  <strong>{activeConsentPrompt.questionText}</strong>
                </p>
                <p style={{ margin: '0 0 10px', fontSize: '0.84rem' }}>
                  {activeConsentPrompt.displayedBoundary}
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => submitBoundaryConsent('Yes')}
                  >
                    Yes, confirm these exact terms
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => submitBoundaryConsent('No, change')}
                  >
                    No, change terms
                  </button>
                </div>
              </div>
            )}

            {consentError && (
              <div className="banner banner-error" role="alert">
                {consentError}
              </div>
            )}

            <p className="disclaimer">
              Note: PakkaBol is a spoken-clarity and mismatch-prevention job card, not a legally
              binding contract. Privacy: Browser Web Speech API streams mic audio to your browser
              vendor&apos;s speech service. Session recovery stores active transcripts, resolutions,
              and consent state in browser sessionStorage so an accidental refresh can resume; it
              clears automatically when the tab closes or when you click Start Over. localStorage
              is used solely for boolean Voice Diagnostics capability flags. Clicking Copy Job Card
              writes the verified summary to your OS clipboard.
            </p>
          </section>
        </>
      )}

      <VoiceDiagnostics />
      </main>
    </div>
  );
}
