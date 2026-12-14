import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import { answerQuestion } from '../src/engine/conversationQA';
import { extractCommitments } from '../src/engine/extractor';

const CUST =
  "Replace the leaking pipe. Don't cut the granite. Total ₹1,500 including parts. Ask me before any extra work.";
const TECH =
  "I can replace the pipe. Granite may need cutting. ₹1,500 is labour only, parts extra. If needed, I'll replace other fittings too.";

function ctxFor(c: string, t: string, proofSegments: never[] = []) {
  const customer = extractCommitments('customer', c);
  const technician = extractCommitments('technician', t);
  return {
    customer,
    technician,
    comparisons: compareCommitments(customer, technician),
    resolutions: {},
    gateStatus: 'BLOCKED' as const,
    proofSegments,
  };
}

describe('Ask PakkaBol deterministic Q&A', () => {
  it('answers amount questions from both sides with coverage basis', () => {
    const ans = answerQuestion('How much is the price?', ctxFor(CUST, TECH));
    expect(ans).toContain('₹1,500');
    expect(ans.toLowerCase()).toContain('total');
    expect(ans.toLowerCase()).toContain('labour only');
  });

  it('lists pending terms', () => {
    const ans = answerQuestion('What is still pending?', ctxFor(CUST, TECH));
    expect(ans).toContain('Price & Coverage Boundary');
    expect(ans).toContain('Parts Inclusion');
  });

  it('answers per-item questions with per-item prices (basin fused with price)', () => {
    const ans = answerQuestion(
      'What about the basin?',
      ctxFor(
        'I need to replace bathroom tiles, tap, and basin under ₹1,500.',
        'I can only change bathroom tiles and basin for ₹1,500, and parts cost extra.'
      )
    );
    expect(ans).toContain('Basin / sink');
    expect(ans).toContain('customer included it');
    expect(ans).toContain('technician included it');
    expect(ans).toContain('₹1,500');
  });

  it('retrieves who-said-what from proof segments', () => {
    const ans = answerQuestion(
      'What did the technician say?',
      ctxFor(CUST, TECH, [
        {
          party: 'technician',
          kind: 'conversation',
          text: 'Gas extra 800 rupees',
          startMs: 0,
          endMs: 2000,
          by: 'script',
        },
      ] as never)
    );
    expect(ans).toContain('Gas extra 800 rupees');
  });

  it('falls back honestly for questions it cannot answer', () => {
    const ans = answerQuestion('What is the weather today?', ctxFor(CUST, TECH));
    expect(ans).toContain('I can answer about');
  });

  it('extracts per-item prices (single-target and joint clauses)', () => {
    const e = extractCommitments(
      'technician',
      'Tiles for ₹800. Basin together with tiles ₹1,500 total.'
    );
    const byKey = Object.fromEntries(
      (e.price.itemPrices ?? []).map((p) => [p.targets.join('+'), p.amount])
    );
    expect(byKey['tile_replacement']).toBe(800);
    expect(byKey['sink_repair+tile_replacement']).toBe(1500);
  });
});
