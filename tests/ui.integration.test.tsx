// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';

function setTextareaValue(el: HTMLTextAreaElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value'
  );
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function findButtonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text)
  );
  if (!btn) {
    throw new Error(`Button containing "${text}" not found`);
  }
  return btn as HTMLButtonElement;
}

describe('UI Integration Tests: App.tsx State, Badges, Readback Gate, Lock & Clipboard Fallback', () => {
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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('loads Stage Backup 1, shows Agreement Review / BLOCKED, and toggles Projector View', async () => {
    await act(async () => {
      root.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'Backup 1: Stage Conflict').click();
    });

    expect(container.textContent).toContain('5. Agreement Review — Status: BLOCKED');
    expect(container.querySelector('button')?.textContent).not.toBe('Copy Job Card');

    await act(async () => {
      findButtonByText(container, 'Projector').click();
    });

    const projector = container.querySelector('section[aria-label="Projector view"]');
    expect(projector).not.toBeNull();
    expect(projector?.textContent).toContain('Projector View — Agreement Review');
    expect(projector?.textContent).toContain('BLOCKED');
  });

  it('Play technician clip with <1 KB placeholder MP3 shows Deterministic sample badge', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(417),
      }))
    );

    await act(async () => {
      root.render(<App />);
    });

    await act(async () => {
      findButtonByText(container, 'Play technician clip').click();
      await Promise.resolve();
      await Promise.resolve();
    });

    const badge = container.querySelector('[data-testid="recorded-audio-badge"]');
    expect(badge?.textContent?.trim()).toBe('Deterministic sample');
  });

  it('completes mutual consent -> VERIFIED, locks confirm buttons, and shows selectable clipboard fallback when navigator.clipboard is missing', async () => {
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });

    await act(async () => {
      root.render(<App />);
    });

    const custArea = container.querySelector(
      'textarea[aria-label="Customer transcript"]'
    ) as HTMLTextAreaElement;
    const techArea = container.querySelector(
      'textarea[aria-label="Technician transcript"]'
    ) as HTMLTextAreaElement;

    await act(async () => {
      setTextareaValue(
        custArea,
        'Replace leaking pipe. Do not cut granite. Total ₹1,500 including parts. Any extra work, ask me first.'
      );
      setTextareaValue(
        techArea,
        'I will replace leaking pipe. No granite cutting. Total ₹1,500 including parts. I will not do extra work without asking.'
      );
    });

    await act(async () => {
      findButtonByText(container, '1. Hand to Customer → Confirm').click();
    });
    await act(async () => {
      findButtonByText(container, 'Yes, confirm these exact terms').click();
    });
    await act(async () => {
      findButtonByText(container, '2. Hand to Technician → Confirm').click();
    });
    await act(async () => {
      findButtonByText(container, 'Yes, confirm these exact terms').click();
    });

    expect(container.textContent).toContain('5. Verified Job Card — Status: VERIFIED');

    // Re-confirming after VERIFIED is disabled so VERIFIED cannot be silently dropped
    const custDoneBtn = findButtonByText(container, '✓ Customer Confirmed');
    const techDoneBtn = findButtonByText(container, '✓ Technician Confirmed');
    expect(custDoneBtn.disabled).toBe(true);
    expect(techDoneBtn.disabled).toBe(true);

    // Clipboard fallback renders selectable textarea when navigator.clipboard is undefined
    await act(async () => {
      findButtonByText(container, 'Copy Job Card').click();
    });
    const copyBox = container.querySelector(
      'textarea[aria-label="Copyable Verified Job Card"]'
    ) as HTMLTextAreaElement | null;
    expect(copyBox).not.toBeNull();
    expect(copyBox?.value).toContain('PakkaBol Verified Card');
  });

  it('enforces pendingReadbackConsent on low-confidence Indic speech until explicitly confirmed', async () => {
    let recInstance: {
      onresult: ((ev: unknown) => void) | null;
    } | null = null;

    class FakeSpeechRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((ev: unknown) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        recInstance = this;
      }
      stop() {}
      addEventListener() {}
      removeEventListener() {}
      dispatchEvent() {
        return true;
      }
    }

    vi.stubGlobal('SpeechRecognition', FakeSpeechRecognition);

    await act(async () => {
      root.render(<App />);
    });

    const techArea = container.querySelector(
      'textarea[aria-label="Technician transcript"]'
    ) as HTMLTextAreaElement;
    await act(async () => {
      setTextareaValue(techArea, 'Replace pipe. Total ₹1,500 including parts.');
    });

    await act(async () => {
      findButtonByText(container, 'Speak (Customer)').click();
    });

    await act(async () => {
      recInstance?.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: {
            isFinal: true,
            0: { transcript: 'మొత్తం వెయ్యి ఐదు వందలు', confidence: 0.2 },
          },
        },
      });
    });

    const readbackBtn = findButtonByText(container, 'Confirm ₹1500 Readback');
    const custConfirmBtn = findButtonByText(container, '1. Hand to Customer → Confirm');
    expect(custConfirmBtn.disabled).toBe(true);

    await act(async () => {
      readbackBtn.click();
    });
    expect(custConfirmBtn.disabled).toBe(false);
  });
});
