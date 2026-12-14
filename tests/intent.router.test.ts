import { describe, expect, it } from 'vitest';
import { matchJobText, routeIntent, JobSummary } from '../src/engine/intentRouter';

const JOBS: JobSummary[] = [
  { id: 'job-bath', title: 'Bathroom repair', domain: 'repair', counterparty: 'Ravi' },
  { id: 'job-bath2', title: 'Bathroom repair', domain: 'repair', counterparty: 'Suresh' },
  { id: 'job-loan', title: 'House loan', domain: 'loan', counterparty: 'Lender' },
];

describe('Universal mic intent routing', () => {
  it('routes amount questions to question mode (never starts a recording)', () => {
    const intent = routeIntent('How much did I pay Ravi?', JOBS, 'job-bath');
    expect(intent.kind).toBe('question');
  });

  it('routes recording-start phrases to start-recording with extracted title/domain', () => {
    const intent = routeIntent('Start a new bathroom repair recording', JOBS, 'job-bath');
    expect(intent.kind).toBe('start-recording');
    if (intent.kind === 'start-recording') {
      expect(intent.createTitle).toContain('bathroom repair');
      expect(intent.domain).toBe('repair');
    }
    const loanIntent = routeIntent('Record a new loan with Suresh', JOBS, 'job-bath');
    expect(loanIntent.kind).toBe('start-recording');
    if (loanIntent.kind === 'start-recording') {
      expect(loanIntent.domain).toBe('loan');
    }
  });

  it('continues an existing uniquely-matched job recording', () => {
    const intent = routeIntent('Continue the house loan recording', JOBS, 'job-bath');
    expect(intent).toEqual({ kind: 'start-recording', jobId: 'job-loan', domain: 'loan' });
  });

  it('switches jobs by spoken name', () => {
    const intent = routeIntent('Open the house loan', JOBS, 'job-bath');
    expect(intent).toEqual({ kind: 'switch-job', jobId: 'job-loan' });
  });

  it('asks instead of guessing when two jobs tie (never silently picks one)', () => {
    const intent = routeIntent('Continue the bathroom repair', JOBS, 'job-loan');
    expect(intent.kind).toBe('ambiguous');
    if (intent.kind === 'ambiguous') {
      expect(intent.candidates.map((c) => c.id).sort()).toEqual(['job-bath', 'job-bath2']);
    }
  });

  it('scopes questions mentioning another job to that job (no silent cross-job answer)', () => {
    const intent = routeIntent('How much did I pay on the house loan?', JOBS, 'job-bath');
    expect(intent.kind).toBe('question');
    if (intent.kind === 'question') {
      expect(intent.targetJobId).toBe('job-loan');
    }
  });

  it('never starts recording from merely discussing recording (false-activation guard)', () => {
    const intent = routeIntent(
      'I need to discuss starting a kitchen repair recording',
      JOBS,
      'job-bath'
    );
    expect(intent.kind).toBe('unknown');
  });

  it('routes "how much did I record as paid" to question mode, not recording', () => {
    const intent = routeIntent('How much did I record as paid?', JOBS, 'job-bath');
    expect(intent.kind).toBe('question');
  });

  it('still switches on a bare short job mention', () => {
    const intent = routeIntent('house loan', JOBS, 'job-bath');
    expect(intent).toEqual({ kind: 'switch-job', jobId: 'job-loan' });
  });

  it('returns unknown for unrelated speech', () => {
    expect(routeIntent('The weather is nice today', JOBS, 'job-bath').kind).toBe('unknown');
    expect(matchJobText('bathroom', JOBS).jobId).toBeNull();
  });
});
