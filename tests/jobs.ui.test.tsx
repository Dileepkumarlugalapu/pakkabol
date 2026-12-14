// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { createJobRecord, emptySnapshot, JOBS_STORAGE_KEY, ACTIVE_JOB_STORAGE_KEY } from '../src/engine/jobs';

describe('Jobs UI: two-job isolation (switch restores each job snapshot)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.sessionStorage.clear();
    window.localStorage.clear();
    const jobA = createJobRecord({
      title: 'Bathroom repair',
      domain: 'repair',
      counterparty: 'Ravi',
      snapshot: {
        ...emptySnapshot(),
        customerTranscript: 'JOB A PRIVATE pipe total 1500',
        technicianTranscript: 'Job A technician labour only',
      },
    });
    const jobB = createJobRecord({
      title: 'House loan',
      domain: 'loan',
      counterparty: 'Lender',
      snapshot: {
        ...emptySnapshot(),
        customerTranscript: 'JOB B PRIVATE loan fifty thousand',
        technicianTranscript: 'Job B lender words',
      },
    });
    (jobA as { ledgerEvents?: unknown[] }).ledgerEvents = [
      { id: 'a-agreed', jobId: jobA.id, atIso: '2026-12-14T00:00:00.000Z', kind: 'agreed', amount: 1800, recordedBy: 'customer' },
    ];
    (jobB as { ledgerEvents?: unknown[] }).ledgerEvents = [
      { id: 'b-agreed', jobId: jobB.id, atIso: '2026-12-14T00:00:00.000Z', kind: 'agreed', amount: 50000, recordedBy: 'customer' },
      { id: 'b-claim', jobId: jobB.id, atIso: '2026-12-14T00:01:00.000Z', kind: 'payment-claimed', amount: 5000, purpose: 'partial', recordedBy: 'customer' },
    ];
    window.localStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify([jobA, jobB]));
    window.localStorage.setItem(ACTIVE_JOB_STORAGE_KEY, jobA.id);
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

  function custArea() {
    return container.querySelector(
      'textarea[aria-label="Customer transcript"]'
    ) as HTMLTextAreaElement;
  }

  it('loads the active job snapshot, then switching jobs swaps transcripts with no leakage', async () => {
    await act(async () => {
      root.render(<App />);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(container.textContent).toContain('Bathroom repair');
    expect(container.textContent).toContain('House loan');
    expect(custArea().value).toBe('JOB A PRIVATE pipe total 1500');
    // Ledger panel is scoped to the active job: Job A agreed 1800, no 50,000 anywhere.
    const ledgerTextA = container.querySelector('[aria-label="Payment ledger"]')?.textContent ?? '';
    expect(ledgerTextA).toContain('₹1,800');
    expect(ledgerTextA).not.toContain('50,000');

    const openB = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Open job') && !b.disabled
    );
    expect(openB).toBeTruthy();
    await act(async () => {
      openB?.click();
    });
    expect(custArea().value).toBe('JOB B PRIVATE loan fifty thousand');
    expect(custArea().value).not.toContain('JOB A');
    // Ledger follows the job switch: Job B agreed 50,000, no 1,800 leakage.
    const ledgerTextB = container.querySelector('[aria-label="Payment ledger"]')?.textContent ?? '';
    expect(ledgerTextB).toContain('₹50,000');
    expect(ledgerTextB).not.toContain('₹1,800');

    // Switching back restores Job A exactly — nothing from Job B leaked in.
    const openA = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Open job') && !b.disabled
    );
    await act(async () => {
      openA?.click();
    });
    expect(custArea().value).toBe('JOB A PRIVATE pipe total 1500');
  });
});
