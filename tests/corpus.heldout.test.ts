import { describe, expect, it } from 'vitest';
import { extractCommitments } from '../src/engine/extractor';
import { compareCommitments } from '../src/engine/comparator';

describe('Held-Out Evaluation Corpus (Unseen Phrasings & Hinglish)', () => {
  it('catches ₹1,500 cap vs ₹1,800 estimate as CONFLICT', () => {
    const c = extractCommitments('customer', 'Fix the pipe. Maximum 1500 rupees.');
    const t = extractCommitments('technician', 'Pipe repair estimate around 1800 rupees.');
    const comps = compareCommitments(c, t);
    const price = comps.find((x) => x.termId === 'price_boundary');
    expect(price?.state).toBe('CONFLICT');
  });

  it('handles Hinglish exclusion ("granite mat kaatna") vs technician cutting', () => {
    const c = extractCommitments('customer', 'Pipe theek kar do, granite mat kaatna.');
    const t = extractCommitments('technician', 'Pipe repair ho jayega, granite cut karna padega.');
    const comps = compareCommitments(c, t);
    const excl = comps.find((x) => x.termId === 'exclusions');
    expect(excl?.state).toBe('CONFLICT');
  });

  it('handles Hinglish parts extra ("samaan alag") vs parts included ("parts ke saath")', () => {
    const c = extractCommitments('customer', 'Total 1500 parts ke saath.');
    const t = extractCommitments('technician', 'Sirf labour 1500, samaan alag.');
    const comps = compareCommitments(c, t);
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));
    expect(byId.price_boundary.state).toBe('CONFLICT');
    expect(byId.parts_coverage.state).toBe('CONFLICT');
  });

  it('treats customer exclusion with silent technician as UNCONFIRMED (omission != agreement)', () => {
    const c = extractCommitments('customer', 'Replace the valve. Do not damage the tiles.');
    const t = extractCommitments('technician', 'I will replace the valve for ₹800 labour only.');
    const comps = compareCommitments(c, t);
    const excl = comps.find((x) => x.termId === 'exclusions');
    expect(excl?.state).toBe('UNCONFIRMED');
  });

  it('catches scope mismatch when customer says pipe only and technician adds tap', () => {
    const c = extractCommitments('customer', 'Replace the leaking pipe only.');
    const t = extractCommitments('technician', 'I will replace the pipe and replace the tap.');
    const comps = compareCommitments(c, t);
    const scope = comps.find((x) => x.termId === 'repair_scope');
    expect(scope?.state).toBe('CONFLICT');
  });
});
