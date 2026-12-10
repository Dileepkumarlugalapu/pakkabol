import { describe, expect, it, vi } from 'vitest';
import { compareCommitments } from '../src/engine/comparator';
import { extractCommitments } from '../src/engine/extractor';
import { evaluateReceiptGate } from '../src/engine/receiptGate';
import { BundledAudioAdapter } from '../src/voice/SpeechOutputAdapter';
import {
  DEFAULT_BUNDLED_TTS_CLIPS,
  STAGE_CONFLICT_BACKUP,
  STAGE_LIVENESS_1600_BACKUP,
  STAGE_RESOLUTION_2300_TEXT,
} from '../src/voice/stageBackups';

describe('Step 6: One-Tap Stage Backups & Bundled TTS Clip Guard', () => {
  it('STAGE_CONFLICT_BACKUP triggers parts_coverage CONFLICT and keeps Receipt Gate BLOCKED', () => {
    const cust = extractCommitments('customer', STAGE_CONFLICT_BACKUP.customerTranscript);
    const tech = extractCommitments('technician', STAGE_CONFLICT_BACKUP.technicianTranscript);
    expect(cust.price.amount.value).toBe(1500);
    expect(tech.price.amount.value).toBe(1500);
    expect(tech.price.partsEstimate?.value).toBe(800);

    const comps = compareCommitments(cust, tech);
    expect(comps.find((c) => c.termId === 'parts_coverage')?.state).toBe('CONFLICT');

    const gate = evaluateReceiptGate({
      customerTranscript: STAGE_CONFLICT_BACKUP.customerTranscript,
      technicianTranscript: STAGE_CONFLICT_BACKUP.technicianTranscript,
      comparisons: comps,
      resolutions: {},
      confirmation: {
        customerConfirmed: false,
        technicianConfirmed: false,
        transcriptHashAtConfirmation: null,
      },
    });
    expect(gate.status).toBe('BLOCKED');
    expect(gate.canIssueVerifiedCard).toBe(false);
  });

  it('STAGE_LIVENESS_1600_BACKUP triggers both price_boundary and parts_coverage CONFLICT', () => {
    const cust = extractCommitments('customer', STAGE_LIVENESS_1600_BACKUP.customerTranscript);
    const tech = extractCommitments('technician', STAGE_LIVENESS_1600_BACKUP.technicianTranscript);
    expect(cust.price.amount.value).toBe(1600);
    expect(tech.price.amount.value).toBe(1500);

    const comps = compareCommitments(cust, tech);
    expect(comps.find((c) => c.termId === 'price_boundary')?.state).toBe('CONFLICT');
    expect(comps.find((c) => c.termId === 'parts_coverage')?.state).toBe('CONFLICT');
  });

  it('STAGE_RESOLUTION_2300_TEXT extracts as 2300 total with parts included', () => {
    const ext = extractCommitments('customer', STAGE_RESOLUTION_2300_TEXT);
    expect(ext.price.amount.value).toBe(2300);
    expect(ext.price.basis.value).toBe('total');
    expect(ext.price.partsIncluded.value).toBe(true);
  });

  it('BundledAudioAdapter returns voiceUnavailable=true when clip is missing or < 1 KB, and plays when >= 1 KB', async () => {
    const missingAdapter = new BundledAudioAdapter(
      DEFAULT_BUNDLED_TTS_CLIPS,
      async () => null
    );
    const resMissing = await missingAdapter.speak('Test', 'te-IN');
    expect(resMissing.usedFallback).toBe(true);
    expect(resMissing.voiceUnavailable).toBe(true);

    const tinyAdapter = new BundledAudioAdapter(
      DEFAULT_BUNDLED_TTS_CLIPS,
      async () => 417
    );
    const resTiny = await tinyAdapter.speak('Test', 'kn-IN');
    expect(resTiny.voiceUnavailable).toBe(true);

    const playSpy = vi.fn(async () => {});
    vi.stubGlobal(
      'Audio',
      class {
        onended: (() => void) | null = null;
        onerror: (() => void) | null = null;
        duration = Number.NaN;
        play = async () => {
          await playSpy();
          // Simulate a real element reaching the end so serialized speak() resolves.
          queueMicrotask(() => this.onended?.());
        };
        pause = vi.fn();
      }
    );
    try {
      const validAdapter = new BundledAudioAdapter(
        DEFAULT_BUNDLED_TTS_CLIPS,
        async () => 4096
      );
      const resValid = await validAdapter.speak('Test', 'kn-IN');
      expect(resValid.usedFallback).toBe(true);
      expect(resValid.voiceUnavailable).toBe(false);
      expect(playSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
