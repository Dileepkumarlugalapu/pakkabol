import { describe, expect, it } from 'vitest';
import {
  computeLedgerSummary,
  LedgerEvent,
  validateLedgerEvent,
} from '../src/engine/ledger';
import { signManifestWithKey, verifyManifestWithKey } from '../src/voice/proofStore';

let seq = 0;
function ev(partial: Partial<LedgerEvent> & Pick<LedgerEvent, 'kind' | 'amount'>): LedgerEvent {
  seq += 1;
  return {
    id: `evt-${seq}`,
    jobId: 'job-1',
    atIso: '2026-12-14T00:00:00.000Z',
    recordedBy: 'customer',
    ...partial,
  };
}

describe('Payment ledger: claimed ≠ acknowledged ≠ verified', () => {
  it('agreed 1800, advance 500 acknowledged, 300 claimed-only => remaining 1300', () => {
    const agreed = ev({ kind: 'agreed', amount: 1800, basis: 'total' });
    const advance = ev({ kind: 'payment-claimed', amount: 500, purpose: 'advance' });
    const ack = ev({ kind: 'payment-acknowledged', amount: 500, refId: advance.id, recordedBy: 'technician' });
    const later = ev({ kind: 'payment-claimed', amount: 300, purpose: 'partial' });
    const s = computeLedgerSummary([agreed, advance, ack, later]);
    expect(s.agreedTotal).toBe(1800);
    expect(s.paidConfirmed).toBe(500);
    expect(s.paidClaimedOnly).toBe(300);
    expect(s.remaining).toBe(1300);
  });

  it('disputed payments are excluded from paid but remain visible', () => {
    const agreed = ev({ kind: 'agreed', amount: 1000 });
    const claim = ev({ kind: 'payment-claimed', amount: 1000 });
    const dispute = ev({ kind: 'payment-disputed', amount: 1000, refId: claim.id, recordedBy: 'customer' });
    const s = computeLedgerSummary([agreed, claim, dispute]);
    expect(s.paidConfirmed).toBe(0);
    expect(s.disputedTotal).toBe(1000);
    expect(s.remaining).toBe(1000);
  });

  it('verified requires proofRef; reversal negates a verified payment', () => {
    const claim = ev({ kind: 'payment-claimed', amount: 400 });
    const ack = ev({ kind: 'payment-acknowledged', amount: 400, refId: claim.id });
    const verifyNoProof = ev({ kind: 'payment-verified', amount: 400, refId: claim.id });
    expect(validateLedgerEvent([claim, ack], verifyNoProof).ok).toBe(false);
    const verify = ev({
      kind: 'payment-verified',
      amount: 400,
      refId: claim.id,
      proofRef: 'UPI txn 12345',
    });
    expect(validateLedgerEvent([claim, ack], verify).ok).toBe(true);
    const reversal = ev({ kind: 'reversal', amount: 400, refId: claim.id });
    const s = computeLedgerSummary([claim, ack, verify, reversal]);
    expect(s.paidConfirmed).toBe(0);
    expect(s.payments[0].status).toBe('reversed');
  });

  it('refund acknowledged reduces paid confirmed', () => {
    const agreed = ev({ kind: 'agreed', amount: 1800 });
    const claim = ev({ kind: 'payment-claimed', amount: 1800 });
    const ack = ev({ kind: 'payment-acknowledged', amount: 1800, refId: claim.id });
    const refund = ev({ kind: 'refund', amount: 300 });
    const refundAck = ev({ kind: 'payment-acknowledged', amount: 300, refId: refund.id, recordedBy: 'customer' });
    const s = computeLedgerSummary([agreed, claim, ack, refund, refundAck]);
    expect(s.paidConfirmed).toBe(1500);
    expect(s.refundedTotal).toBe(300);
    expect(s.remaining).toBe(300);
  });

  it('rejects ack of unknown payment, double-ack, and non-positive amounts', () => {
    const claim = ev({ kind: 'payment-claimed', amount: 100 });
    const ack = ev({ kind: 'payment-acknowledged', amount: 100, refId: claim.id });
    const ackAgain = ev({ kind: 'payment-acknowledged', amount: 100, refId: claim.id });
    expect(validateLedgerEvent([], ack).ok).toBe(false);
    expect(validateLedgerEvent([claim, ack], ackAgain).ok).toBe(false);
    expect(validateLedgerEvent([], ev({ kind: 'payment-claimed', amount: 0 })).ok).toBe(false);
  });

  it('amended agreed amount supersedes for balance while history is preserved', () => {
    const first = ev({ kind: 'agreed', amount: 1500 });
    const second = ev({ kind: 'agreed', amount: 1800, note: 'amended after scope change' });
    const s = computeLedgerSummary([first, second]);
    expect(s.agreedTotal).toBe(1800);
    expect(s.remaining).toBe(1800);
  });
});

describe('Proof manifest signing (authenticity beyond integrity)', () => {
  it('signs and verifies a manifest hash; tampered hash fails', async () => {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify']
    );
    const sessionHash = 'abc123manifesthash';
    const { signature, publicKeyJwk } = await signManifestWithKey(sessionHash, pair);
    expect(await verifyManifestWithKey(sessionHash, signature, publicKeyJwk)).toBe(true);
    expect(await verifyManifestWithKey('tampered-hash', signature, publicKeyJwk)).toBe(false);
  });
});
