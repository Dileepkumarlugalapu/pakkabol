import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import { createConsentPrompt, submitConsentResponse } from '../src/engine/consentBinder';
import { FROZEN_KITCHEN_PIPE_DEMO, SCENARIO_GALLERY } from '../src/engine/demoScenarios';
import { extractCommitments } from '../src/engine/extractor';
import { selectNextIntervention } from '../src/engine/intervention';
import { computeResolutionHash, evaluateReceiptGate } from '../src/engine/receiptGate';
import {
  buildResolutionSentence,
  previewResolutionValidity,
} from '../src/engine/resolutionBuilder';
import { ResolutionRecord, TermId } from '../src/engine/schema';
import { allLocalizedInterventions } from '../src/voice/bilingualIntervention';
import { expandNumbersForTTS } from '../src/voice/SpeechOutputAdapter';
import {
  BUNDLED_INTERVENTION_TEXT_CLIPS,
  CUSTOMER_TE_CLIP_URL,
  TECHNICIAN_KN_CLIP_URL,
} from '../src/voice/stageBackups';

function compsFor(cText: string, tText: string) {
  return compareCommitments(
    extractCommitments('customer', cText),
    extractCommitments('technician', tText)
  );
}

function gateFor(cText: string, tText: string) {
  return evaluateReceiptGate({
    customerTranscript: cText,
    technicianTranscript: tText,
    comparisons: compsFor(cText, tText),
    resolutions: {},
    confirmation: {
      customerConfirmed: false,
      technicianConfirmed: false,
      transcriptHashAtConfirmation: null,
    },
  });
}

describe('Round 3: Hindi Devanagari understanding', () => {
  it('parses Devanagari amounts (सौ / हज़ार / teens / halves)', () => {
    const cases: Array<[string, number]> = [
      ['कुल मिलाकर पंद्रह सौ रुपये', 1500],
      ['एक हजार पाँच सौ रुपये लगेगा', 1500],
      ['ढाई हज़ार रुपये', 2500],
      ['दो सौ रुपये', 200],
      ['सोलह सौ रुपये', 1600],
      ['तीन हज़ार रुपये कुल', 3000],
    ];
    for (const [text, expected] of cases) {
      expect(extractCommitments('customer', text).price.amount.value, text).toBe(expected);
    }
  });

  it('reaches AGREED price/parts/exclusions/extra-work for a full Hindi agreement', () => {
    const cText =
      'पाइप बदलना है। ग्रेनाइट मत काटना। कुल मिलाकर पंद्रह सौ रुपये, पुर्ज़े शामिल। कोई भी अतिरिक्त काम हो तो पहले पूछकर करना।';
    const tText =
      'मैं पाइप बदलूँगा। ग्रेनाइट नहीं काटूँगा। पंद्रह सौ कुल मिलाकर, पुर्ज़े शामिल। अतिरिक्त काम से पहले अनुमति लूँगा।';
    const comps = compsFor(cText, tText);
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));
    expect(byId.price_boundary.state).toBe('AGREED');
    expect(byId.parts_coverage.state).toBe('AGREED');
    expect(byId.exclusions.state).toBe('AGREED');
    expect(byId.extra_work_auth.state).toBe('AGREED');
    expect(byId.repair_scope.state).toBe('AGREED');
  });

  it('expands Hindi amounts for TTS', () => {
    expect(expandNumbersForTTS('₹1,500', 'hi-IN')).toContain('पंद्रह सौ');
    expect(expandNumbersForTTS('कुल ₹2,000', 'hi-IN')).toContain('दो हज़ार');
  });
});

describe('Round 3: trades beyond plumbing + generic repair objects', () => {
  it('AC service: same amount, conflicting basis is CONFLICT not agreement', () => {
    const comps = compsFor(
      'Service the AC. Total ₹2,000 including gas and parts.',
      'I will service the AC. ₹2,000 is labour only. Gas and parts are extra, about ₹1,500.'
    );
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));
    expect(byId.repair_scope.state).toBe('AGREED');
    expect(byId.price_boundary.state).toBe('CONFLICT');
    expect(byId.parts_coverage.state).toBe('CONFLICT');
  });

  it('fan/electrical: ask-first vs "if needed replace wiring" is CONFLICT', () => {
    const comps = compsFor(
      'Fix the ceiling fan. Fan repair only. Total ₹800 including parts. Any extra work, ask me first.',
      'I will repair the fan for ₹800. If needed, I will also replace the wiring.'
    );
    const byId = Object.fromEntries(comps.map((x) => [x.termId, x]));
    expect(byId.extra_work_auth.state).toBe('CONFLICT');
  });

  it('generic objects: same unknown item AGREED, different unknown items CONFLICT', () => {
    const agreed = compsFor(
      'Repair the terrace swing chain. Total ₹900 including parts.',
      'I will repair the terrace swing chain for ₹900 total including parts.'
    );
    expect(agreed.find((x) => x.termId === 'repair_scope')?.state).toBe('AGREED');
    const conflict = compsFor(
      'Repair the terrace swing chain.',
      'I will repair the terrace swing rope.'
    );
    expect(conflict.find((x) => x.termId === 'repair_scope')?.state).toBe('CONFLICT');
  });

  it('"X is not working" and "X kharab hai" name a repair item', () => {
    const c = extractCommitments('customer', 'The washing machine is not working.');
    expect(c.work.repairItems.value).toContain('appliance_repair');
    const t = extractCommitments('technician', 'Motor kharab hai, main theek kar dunga.');
    expect(t.work.repairItems.value.length).toBeGreaterThan(0);
  });
});

describe('Round 3: scenario gallery fixtures behave as labelled', () => {
  it('every gallery scenario starts non-VERIFIED and demo resolutions preview-valid', () => {
    for (const scenario of SCENARIO_GALLERY) {
      const gate = gateFor(scenario.customerTranscript, scenario.technicianTranscript);
      expect(gate.canIssueVerifiedCard, scenario.id).toBe(false);
      if (!scenario.demoResolutions) continue;
      const comps = compsFor(scenario.customerTranscript, scenario.technicianTranscript);
      const acc: Partial<Record<TermId, ResolutionRecord>> = {};
      for (const [termId, sentence] of Object.entries(scenario.demoResolutions)) {
        const comp = comps.find((x) => x.termId === termId)!;
        expect(comp, `${scenario.id}:${termId}`).toBeTruthy();
        expect(previewResolutionValidity(comp, sentence!, acc), `${scenario.id}:${termId}`).toBe(
          true
        );
        acc[termId as TermId] = {
          termId: termId as TermId,
          resolvedSummary: sentence!,
          originalCustomerPosition: comp.customerPosition,
          originalTechnicianPosition: comp.technicianPosition,
          resolvedByTranscript: sentence!,
          customerConfirmed: true,
          technicianConfirmed: true,
          summaryHash: computeResolutionHash({
            termId: termId as TermId,
            resolvedSummary: sentence!,
            originalCustomerPosition: comp.customerPosition,
            originalTechnicianPosition: comp.technicianPosition,
          }),
        };
      }
    }
  });

  it('vague scenario stays AMBIGUOUS; self-correction scenario is all AGREED', () => {
    const vague = SCENARIO_GALLERY.find((s) => s.id === 'vague-job')!;
    const vagueComps = compsFor(vague.customerTranscript, vague.technicianTranscript);
    expect(vagueComps.find((x) => x.termId === 'price_boundary')?.state).toBe('AMBIGUOUS');
    expect(vagueComps.find((x) => x.termId === 'repair_scope')?.state).toBe('AMBIGUOUS');
    expect(gateFor(vague.customerTranscript, vague.technicianTranscript).status).toBe(
      'NEEDS_CLARIFICATION'
    );

    const happy = SCENARIO_GALLERY.find((s) => s.id === 'self-correction-happy')!;
    const happyComps = compsFor(happy.customerTranscript, happy.technicianTranscript);
    expect(happyComps.every((x) => x.state === 'AGREED')).toBe(true);
    const cust = extractCommitments('customer', happy.customerTranscript);
    expect(cust.revokedAmounts ?? []).toContain(1500);
    expect(cust.price.amount.value).toBe(1800);
  });

  it('frozen pipe demo carries canonical guided resolutions', () => {
    expect(FROZEN_KITCHEN_PIPE_DEMO.demoResolutions?.price_boundary).toContain('1,800');
  });
});

describe('Round 3: resolution builder + intervention resurfacing', () => {
  it('builder sentences are gate-valid for every term of the pipe demo', () => {
    const comps = compsFor(
      FROZEN_KITCHEN_PIPE_DEMO.customerTranscript,
      FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript
    );
    const byTerm = Object.fromEntries(comps.map((x) => [x.termId, x]));
    const acc: Partial<Record<TermId, ResolutionRecord>> = {};
    const sentences: Partial<Record<TermId, string>> = {
      price_boundary: buildResolutionSentence('price_boundary', {
        amount: 1800,
        basis: 'total',
        isCap: true,
      }),
      parts_coverage: buildResolutionSentence('parts_coverage', {
        partsIncluded: true,
        amount: 1800,
        isCap: true,
      }),
      exclusions: buildResolutionSentence('exclusions', {
        freeText: 'No granite cutting without separate customer approval',
      }),
      extra_work_auth: buildResolutionSentence('extra_work_auth', {
        priorApproval: true,
      }),
    };
    for (const [termId, sentence] of Object.entries(sentences)) {
      const comp = byTerm[termId];
      expect(previewResolutionValidity(comp, sentence, acc), termId).toBe(true);
      acc[termId as TermId] = {
        termId: termId as TermId,
        resolvedSummary: sentence,
        originalCustomerPosition: comp.customerPosition,
        originalTechnicianPosition: comp.technicianPosition,
        resolvedByTranscript: sentence,
        customerConfirmed: true,
        technicianConfirmed: true,
        summaryHash: computeResolutionHash({
          termId: termId as TermId,
          resolvedSummary: sentence,
          originalCustomerPosition: comp.customerPosition,
          originalTechnicianPosition: comp.technicianPosition,
        }),
      };
    }
    expect(buildResolutionSentence('price_boundary', { amount: 1500, basis: 'labour_only' })).toBe(
      '₹1,500 labour only, parts extra'
    );
  });

  it('an invalid saved resolution resurfaces as next intervention (no BLOCKED trap)', () => {
    const comps = compsFor(
      FROZEN_KITCHEN_PIPE_DEMO.customerTranscript,
      FROZEN_KITCHEN_PIPE_DEMO.technicianTranscript
    );
    const validSentence: Partial<Record<TermId, string>> = {
      price_boundary: '₹1,800 maximum total',
      parts_coverage: 'Parts included within ₹1,800 maximum',
      extra_work_auth: 'Prior customer approval required for any extra work',
    };
    const resolutions: Partial<Record<TermId, ResolutionRecord>> = {};
    for (const [termId, sentence] of Object.entries(validSentence)) {
      const comp = comps.find((x) => x.termId === termId)!;
      resolutions[termId as TermId] = {
        termId: termId as TermId,
        resolvedSummary: sentence!,
        originalCustomerPosition: comp.customerPosition,
        originalTechnicianPosition: comp.technicianPosition,
        resolvedByTranscript: sentence!,
        customerConfirmed: true,
        technicianConfirmed: true,
        summaryHash: computeResolutionHash({
          termId: termId as TermId,
          resolvedSummary: sentence!,
          originalCustomerPosition: comp.customerPosition,
          originalTechnicianPosition: comp.technicianPosition,
        }),
      };
    }
    // Invalid exclusions record: both-confirmed and hash-correct, but vague.
    const excl = comps.find((x) => x.termId === 'exclusions')!;
    resolutions.exclusions = {
      termId: 'exclusions',
      resolvedSummary: "We'll see about the granite later",
      originalCustomerPosition: excl.customerPosition,
      originalTechnicianPosition: excl.technicianPosition,
      resolvedByTranscript: "We'll see about the granite later",
      customerConfirmed: true,
      technicianConfirmed: true,
      summaryHash: computeResolutionHash({
        termId: 'exclusions',
        resolvedSummary: "We'll see about the granite later",
        originalCustomerPosition: excl.customerPosition,
        originalTechnicianPosition: excl.technicianPosition,
      }),
    };
    expect(selectNextIntervention(comps, resolutions)).toBeNull();
    const resurfaced = selectNextIntervention(comps, resolutions, (comp, res) =>
      comp.termId === 'exclusions'
        ? res?.resolvedSummary !== "We'll see about the granite later"
        : Boolean(res)
    );
    expect(resurfaced?.termId).toBe('exclusions');
  });
});

describe('Round 3: spoken consent in Indic scripts + real bundled clips', () => {
  function prompt() {
    return createConsentPrompt({
      promptId: 'p1',
      party: 'customer',
      summaryHash: 'hash1',
      displayedBoundary: 'boundary',
      questionText: 'Confirm?',
    });
  }

  it('accepts हाँ / అవును as affirmative voice consent', () => {
    for (const spoken of ['हाँ', 'అవును', 'ಹೌದು', 'yes']) {
      const res = submitConsentResponse({
        activePrompt: prompt(),
        responsePromptId: 'p1',
        currentSummaryHash: 'hash1',
        rawResponse: spoken,
      });
      expect(res.accepted, spoken).toBe(true);
    }
  });

  it('rejects नहीं / కాదు and ambiguous spoken answers', () => {
    const no = submitConsentResponse({
      activePrompt: prompt(),
      responsePromptId: 'p1',
      currentSummaryHash: 'hash1',
      rawResponse: 'नहीं',
    });
    expect(no.accepted).toBe(false);
    expect(no.reason).toBe('REJECTED_BY_PARTY');
    const maybe = submitConsentResponse({
      activePrompt: prompt(),
      responsePromptId: 'p1',
      currentSummaryHash: 'hash1',
      rawResponse: 'maybe later',
    });
    expect(maybe.accepted).toBe(false);
    expect(maybe.reason).toBe('AMBIGUOUS_RESPONSE');
  });

  it('bundled intervention clips cover every localized sentence and exist as real files', () => {
    const entries = allLocalizedInterventions();
    expect(entries.length).toBe(15);
    expect(Object.keys(BUNDLED_INTERVENTION_TEXT_CLIPS).length).toBe(15);
    for (const entry of entries) {
      const url = BUNDLED_INTERVENTION_TEXT_CLIPS[entry.text];
      expect(url, entry.text).toBeTruthy();
      const filePath = join(process.cwd(), 'public', url!.replace(/^\//, ''));
      expect(existsSync(filePath), url).toBe(true);
      expect(statSync(filePath).size, url).toBeGreaterThan(1024);
    }
    for (const url of [TECHNICIAN_KN_CLIP_URL, CUSTOMER_TE_CLIP_URL]) {
      const filePath = join(process.cwd(), 'public', url.replace(/^\//, ''));
      expect(existsSync(filePath), url).toBe(true);
      expect(statSync(filePath).size, url).toBeGreaterThan(1024);
    }
  });
});
