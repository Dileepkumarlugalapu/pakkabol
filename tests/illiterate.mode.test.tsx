// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { createConsentPrompt, submitConsentResponse } from '../src/engine/consentBinder';
import { computeSessionHash } from '../src/engine/receiptGate';
import {
  getNoReadText,
  NoReadPromptKey,
  noReadGateKey,
  noReadStateKey,
} from '../src/voice/noReadPrompts';

const ALL_KEYS: NoReadPromptKey[] = [
  'agreed',
  'conflict',
  'unconfirmed',
  'ambiguous',
  'gateBlocked',
  'gateIncomplete',
  'gateClarification',
  'gateVerified',
  'confirmAsk',
  'listenTerms',
  'yourTurn',
  'recordConsent',
  'intentHelp',
  'intentAmbiguous',
  'recordingStarted',
  'jobOpened',
];

describe('No-Read Mode prompts (illiterate-first spoken lines)', () => {
  it('every prompt exists in en-IN, hi-IN, te-IN and kn-IN', () => {
    for (const lang of ['en-IN', 'hi-IN', 'te-IN', 'kn-IN'] as const) {
      for (const key of ALL_KEYS) {
        expect(getNoReadText(lang, key).length, `${lang}:${key}`).toBeGreaterThan(8);
      }
    }
  });

  it('spoken lines are in the right script', () => {
    expect(getNoReadText('hi-IN', 'conflict')).toContain('समस्या');
    expect(getNoReadText('hi-IN', 'gateVerified')).toContain('हो गया');
    expect(getNoReadText('te-IN', 'conflict')).toContain('సమస్య');
    expect(getNoReadText('kn-IN', 'conflict')).toContain('ಸಮಸ್ಯೆ');
    expect(getNoReadText('en-IN', 'gateBlocked')).toContain('Stop');
  });

  it('maps comparison states and gate statuses to prompt keys', () => {
    expect(noReadStateKey('AGREED')).toBe('agreed');
    expect(noReadStateKey('CONFLICT')).toBe('conflict');
    expect(noReadStateKey('UNCONFIRMED')).toBe('unconfirmed');
    expect(noReadStateKey('AMBIGUOUS')).toBe('ambiguous');
    expect(noReadGateKey('VERIFIED')).toBe('gateVerified');
    expect(noReadGateKey('BLOCKED')).toBe('gateBlocked');
    expect(noReadGateKey('INCOMPLETE')).toBe('gateIncomplete');
    expect(noReadGateKey('NEEDS_CLARIFICATION')).toBe('gateClarification');
  });
});

function findButtonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text)
  );
  if (!btn) throw new Error(`Button containing "${text}" not found`);
  return btn as HTMLButtonElement;
}

describe('No-Read Mode UI', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.sessionStorage.clear();
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('keeps read AND tap-to-speak together, toggles no-read-mode, and shows the big blocked visual', async () => {
    await act(async () => {
      root.render(<App />);
    });
    expect(container.querySelector('.app-shell')?.className).not.toContain('no-read-mode');

    // Read mode first: tap-to-speak must already be available alongside the text.
    await act(async () => {
      findButtonByText(container, 'Load Demo Sample').click();
    });
    const listenInReadMode = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Listen')
    );
    expect(listenInReadMode.length).toBeGreaterThanOrEqual(5);
    expect(findButtonByText(container, 'Hear status')).toBeTruthy();

    const toggle = findButtonByText(container, 'No-Read Mode');
    await act(async () => {
      toggle.click();
    });
    expect(container.querySelector('.app-shell')?.className).toContain('no-read-mode');
    expect(findButtonByText(container, 'No-Read Mode').getAttribute('aria-pressed')).toBe('true');

    const listenButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Listen')
    );
    expect(listenButtons.length).toBeGreaterThanOrEqual(5);

    const visual = container.querySelector('.no-read-gate-visual');
    expect(visual).not.toBeNull();
    expect(visual?.textContent).toContain('⛔');
  });

  it('re-running a verified history job restores its consents and re-verifies', async () => {
    const cText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,800 including parts. Prior approval required for extra work.';
    const tText =
      'Replace the leaking pipe. No granite cutting. Total ₹1,800 including parts. Will ask prior approval for extra work.';
    const hash = computeSessionHash(cText, tText, {});
    const custPrompt = createConsentPrompt({
      promptId: 'hist-cust',
      party: 'customer',
      summaryHash: hash,
      displayedBoundary: 'boundary',
      questionText: 'Confirm?',
      nowMs: 1000,
    });
    const custRes = submitConsentResponse({
      activePrompt: custPrompt,
      responsePromptId: 'hist-cust',
      currentSummaryHash: hash,
      rawResponse: 'Yes',
      nowMs: 1000,
    });
    const techPrompt = createConsentPrompt({
      promptId: 'hist-tech',
      party: 'technician',
      summaryHash: hash,
      displayedBoundary: 'boundary',
      questionText: 'Confirm?',
      nowMs: 3000,
    });
    const techRes = submitConsentResponse({
      activePrompt: techPrompt,
      responsePromptId: 'hist-tech',
      currentSummaryHash: hash,
      rawResponse: 'Yes',
      nowMs: 3000,
    });
    expect(custRes.record).toBeTruthy();
    expect(techRes.record).toBeTruthy();
    window.localStorage.setItem(
      'pakkabol:history:v1',
      JSON.stringify([
        {
          id: 'hist-1',
          sessionHash: hash,
          savedAtIso: new Date().toISOString(),
          customerLang: 'en-IN',
          technicianLang: 'en-IN',
          customerTranscript: cText,
          technicianTranscript: tText,
          resolutions: {},
          consents: { customer: custRes.record, technician: techRes.record },
          cardText: 'PakkaBol Verified Card (en-IN ↔ en-IN)',
        },
      ])
    );

    await act(async () => {
      root.render(<App />);
    });
    await act(async () => {
      findButtonByText(container, 'Re-run this job').click();
    });
    expect(container.textContent).toContain('5. Verified Job Card — Status: VERIFIED');
  });

  it('keeps per-term resolution drafts separate and shows term-specific hints', async () => {
    function setTextareaValue(el: HTMLTextAreaElement, value: string) {
      const descriptor = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        'value'
      );
      descriptor?.set?.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await act(async () => {
      root.render(<App />);
    });
    await act(async () => {
      findButtonByText(container, 'Load Demo Sample').click();
    });
    await act(async () => {
      findButtonByText(container, 'Speak or type freely').click();
    });
    const priceSentence = 'Maximum budget is ₹1,800, including parts.';
    const area = () =>
      container.querySelector(
        'textarea[aria-label="Resolution statement"]'
      ) as HTMLTextAreaElement;
    await act(async () => {
      setTextareaValue(area(), priceSentence);
    });
    expect(area().value).toBe(priceSentence);

    // Switch to Exclusions: the price draft must NOT carry into the exclusions box.
    const exclusionsChip = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Exclusions & Damage Restrictions'
    );
    await act(async () => {
      exclusionsChip?.click();
    });
    expect(area().value).toBe('');

    // Entering the price sentence under Exclusions shows the exclusions-specific hint.
    await act(async () => {
      setTextareaValue(area(), priceSentence);
    });
    expect(container.textContent).toContain('must not be cut or damaged');

    // Switching back to Price restores its own draft, now gate-ready.
    const priceChip = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Price & Coverage Boundary'
    );
    await act(async () => {
      priceChip?.click();
    });
    expect(area().value).toBe(priceSentence);
    expect(container.textContent).toContain('Gate-ready wording');
  });

  it('renders the Ambient Conversation one-tap panel (disabled without speech recognition)', async () => {
    await act(async () => {
      root.render(<App />);
    });
    expect(container.textContent).toContain('Ambient Conversation — one tap, both voices');
    const startBtn = findButtonByText(container, 'Start conversation');
    // jsdom has no SpeechRecognition, so ambient capture must be honestly disabled.
    expect(startBtn.disabled).toBe(true);
  });
});
