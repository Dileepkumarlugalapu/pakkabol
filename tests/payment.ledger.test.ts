import { describe, expect, it } from 'vitest';
import {
  computeLedgerSummary,
  LedgerEvent,
  validateLedgerEvent,
} from '../src/engine/ledger';
import {
  computeKeyFingerprint,
  signManifestWithKey,
  verifyManifestWithKey,
} from '../src/voice/proofStore';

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

describe('Adversarial ledger accounting (refund/reversal/dispute boundaries)', () => {
  it('acknowledged refund nets against confirmed paid: 1800 − 500 + 200 refund = 1500 remaining', () => {
    const agreed = ev({ kind: 'agreed', amount: 1800 });
    const claim = ev({ kind: 'payment-claimed', amount: 500, purpose: 'advance' });
    const ack = ev({ kind: 'payment-acknowledged', amount: 500, refId: claim.id });
    const refund = ev({ kind: 'refund', amount: 200 });
    const refundAck = ev({ kind: 'payment-acknowledged', amount: 200, refId: refund.id, recordedBy: 'technician' });
    const s = computeLedgerSummary([agreed, claim, ack, refund, refundAck]);
    expect(s.paidConfirmed).toBe(300);
    expect(s.refundedTotal).toBe(200);
    expect(s.remaining).toBe(1500);
  });

  it('unacknowledged refund does not reduce confirmed paid', () => {
    const agreed = ev({ kind: 'agreed', amount: 1800 });
    const claim = ev({ kind: 'payment-claimed', amount: 500 });
    const ack = ev({ kind: 'payment-acknowledged', amount: 500, refId: claim.id });
    const refundClaimOnly = ev({ kind: 'refund', amount: 200 });
    const s = computeLedgerSummary([agreed, claim, ack, refundClaimOnly]);
    expect(s.paidConfirmed).toBe(500);
    expect(s.remaining).toBe(1300);
  });

  it('dispute after reversal is rejected and nothing double-subtracts', () => {
    const claim = ev({ kind: 'payment-claimed', amount: 500 });
    const ack = ev({ kind: 'payment-acknowledged', amount: 500, refId: claim.id });
    const reversal = ev({ kind: 'reversal', amount: 500, refId: claim.id });
    const disputeAfter = ev({ kind: 'payment-disputed', amount: 500, refId: claim.id });
    expect(validateLedgerEvent([claim, ack, reversal], disputeAfter).ok).toBe(false);
    const s = computeLedgerSummary([claim, ack, reversal]);
    expect(s.paidConfirmed).toBe(0);
    expect(s.disputedTotal).toBe(0);
    expect(s.payments[0].status).toBe('reversed');
  });

  it('two distinct partial refunds each count once by event id', () => {
    const agreed = ev({ kind: 'agreed', amount: 1800 });
    const claim = ev({ kind: 'payment-claimed', amount: 1000 });
    const ack = ev({ kind: 'payment-acknowledged', amount: 1000, refId: claim.id });
    const r1 = ev({ kind: 'refund', amount: 200 });
    const r1Ack = ev({ kind: 'payment-acknowledged', amount: 200, refId: r1.id });
    const r2 = ev({ kind: 'refund', amount: 200 });
    const r2Ack = ev({ kind: 'payment-acknowledged', amount: 200, refId: r2.id });
    const s = computeLedgerSummary([agreed, claim, ack, r1, r1Ack, r2, r2Ack]);
    expect(s.refundedTotal).toBe(400);
    expect(s.paidConfirmed).toBe(600);
    expect(s.remaining).toBe(1200);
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

  it('key fingerprint is stable per key and differs across keys (anchoring replacement detection)', async () => {
    const pairA = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const pairB = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const jwkA = await crypto.subtle.exportKey('jwk', pairA.publicKey);
    const jwkA2 = await crypto.subtle.exportKey('jwk', pairA.publicKey);
    const jwkB = await crypto.subtle.exportKey('jwk', pairB.publicKey);
    expect(computeKeyFingerprint(jwkA)).toBe(computeKeyFingerprint(jwkA2));
    expect(computeKeyFingerprint(jwkA)).not.toBe(computeKeyFingerprint(jwkB));
    // Forged manifest: attacker signs with their own key under the victim hash —
    // signature verifies against the ATTACKER key but fingerprint differs from anchor.
    const forged = await signManifestWithKey('abc123manifesthash', pairB);
    expect(forged.publicKeyJwk).toBeTruthy();
    expect(computeKeyFingerprint(forged.publicKeyJwk)).not.toBe(computeKeyFingerprint(jwkA));
  });
});
