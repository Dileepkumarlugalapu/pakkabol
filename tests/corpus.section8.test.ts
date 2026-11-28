import { describe, expect, it } from 'vitest';
import { extractCommitments } from '../src/engine/extractor';
import { compareCommitments } from '../src/engine/comparator';

describe('Section 8 Semantic Reliability Suite', () => {
  it('treats "It may cost ₹1,500" as conditional/ambiguous, not fixed AGREED', () => {
    const c = extractCommitments('customer', 'Replace the pipe. Maximum ₹1,500 total including parts.');
    const t = extractCommitments('technician', 'Replace the pipe. It may cost ₹1,500 including parts.');
    const comps = compareCommitments(c, t);
    const price = comps.find((x) => x.termId === 'price_boundary');
    expect(price?.state).not.toBe('AGREED');
  });

  it('recognizes "₹1,500 including all parts"', () => {
    const c = extractCommitments('customer', '₹1,500 including all parts.');
    expect(c.price.partsIncluded.value).toBe(true);
    expect(c.price.amount.value).toBe(1500);
  });

  it('catches generic cutting prohibitions ("Cutting is not permitted", "No cutting unless I ask")', () => {
    const c1 = extractCommitments('customer', 'Replace the pipe. Cutting is not permitted.');
    const c2 = extractCommitments('customer', 'Replace the pipe. No cutting unless I ask.');
    const t = extractCommitments('technician', 'I might need to cut the granite.');

    const comp1 = compareCommitments(c1, t).find((x) => x.termId === 'exclusions');
    const comp2 = compareCommitments(c2, t).find((x) => x.termId === 'exclusions');
    expect(comp1?.state).toBe('CONFLICT');
    expect(comp2?.state).toBe('CONFLICT');
  });

  it('catches authorization variants ("You can replace anything necessary", "Additional work will be charged separately", "Do the extra work only after approval")', () => {
    const c = extractCommitments('customer', 'Do the extra work only after approval.');
    const t1 = extractCommitments('technician', 'You can replace anything necessary.');
    const t2 = extractCommitments('technician', 'Additional work will be charged separately.');

    expect(compareCommitments(c, t1).find((x) => x.termId === 'extra_work_auth')?.state).toBe('CONFLICT');
    expect(compareCommitments(c, t2).find((x) => x.termId === 'extra_work_auth')?.state).toBe('CONFLICT');
  });

  it('marks conditional pipe replacement ("If the pipe is damaged, replace it") as UNCONFIRMED', () => {
    const c = extractCommitments('customer', 'Replace the pipe.');
    const t = extractCommitments('technician', 'If the pipe is damaged, replace it.');
    const scope = compareCommitments(c, t).find((x) => x.termId === 'repair_scope');
    expect(scope?.state).toBe('UNCONFIRMED');
  });

  it('marks "We\'ll decide after opening it" as AMBIGUOUS', () => {
    const c = extractCommitments('customer', 'Replace the pipe.');
    const t = extractCommitments('technician', "We'll decide after opening it.");
    const scope = compareCommitments(c, t).find((x) => x.termId === 'repair_scope');
    expect(scope?.state).toBe('AMBIGUOUS');
  });

  it('handles speaker self-revision mid-sentence ("₹1,500 labour, actually ₹1,800 total")', () => {
    const t = extractCommitments('technician', '₹1,500 labour, actually ₹1,800 total including parts.');
    expect(t.price.amount.value).toBe(1800);
    expect(t.price.basis.value).toBe('total');
    expect(t.price.partsIncluded.value).toBe(true);
  });
});
