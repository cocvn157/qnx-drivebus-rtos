import { describe, expect, it } from 'vitest';
import { evaluateBusEnvelope } from '@shared/automotiveBus';
import { CODELAB_MODULES, verifyCodelabAnswer } from '@shared/codelab';
import {
  AUTOMOTIVE_SCENARIOS,
  applyFaultInjection,
  exportAsilAuditJson,
  exportAsilAuditMarkdown,
  getScenarioById,
  type FaultInjectionAction,
} from '@shared/scenarios';

describe('Four QNX 8.0 Automotive Scenarios', () => {
  it('defines exactly 4 distinct scenarios', () => {
    expect(AUTOMOTIVE_SCENARIOS).toHaveLength(4);
    const ids = new Set(AUTOMOTIVE_SCENARIOS.map((s) => s.id));
    expect(ids.size).toBe(4);
  });

  it('evaluates Healthy ADAS Highway Fusion as NOMINAL_CRUISE', () => {
    const s = getScenarioById('healthy-adas-fusion');
    const res = evaluateBusEnvelope(s.frames, { prevCounters: s.prevCounters });
    expect(res.envelopeState).toBe('NOMINAL_CRUISE');
    expect(res.rms.withinHeadroom).toBe(true);
    expect(res.aebLatency.withinAsilDBudget).toBe(true);
  });

  it('evaluates Babbling Infotainment ID Flood as BUS_CONTENTION_WARN', () => {
    const s = getScenarioById('babbling-infotainment-flood');
    const res = evaluateBusEnvelope(s.frames, {
      prevCounters: s.prevCounters,
      extraArbitrationWaitUs: s.extraArbitrationWaitUs,
    });
    expect(res.envelopeState).toBe('BUS_CONTENTION_WARN');
    expect(res.rms.withinHeadroom).toBe(false);
    expect(res.blockedSafetyFrames).toBeGreaterThan(0);
  });

  it('evaluates E2E Profile 5 Counter Slip & CRC Fault as E2E_CRC_QUARANTINE', () => {
    const s = getScenarioById('e2e-profile5-fault');
    const res = evaluateBusEnvelope(s.frames, { prevCounters: s.prevCounters });
    expect(res.envelopeState).toBe('E2E_CRC_QUARANTINE');
    expect(res.crcFailureCount).toBe(1);
    expect(res.aliveGapCount).toBe(1);
  });

  it('evaluates AEB Emergency Preemption + Safe-Stop Ramp as SAFE_STOP_ACTUATED', () => {
    const s = getScenarioById('aeb-emergency-safestop');
    const res = evaluateBusEnvelope(s.frames, {
      prevCounters: s.prevCounters,
      actuatorRampUs: s.actuatorRampUs,
    });
    expect(res.envelopeState).toBe('SAFE_STOP_ACTUATED');
    expect(res.activeAebTriggered).toBe(true);
    expect(res.aebLatency.withinAsilDBudget).toBe(true);
    expect(res.arbitratedOrder[0].id).toBe(0x010);
  });

  it('falls back safely when unknown scenario id is requested', () => {
    // @ts-expect-error testing runtime fallback
    const s = getScenarioById('nonexistent');
    expect(s.id).toBe('healthy-adas-fusion');
  });
});

describe('Fault Injection & Audit Export', () => {
  it('injects 0x050 infotainment flood onto healthy baseline', () => {
    const base = getScenarioById('healthy-adas-fusion');
    const { evaluation } = applyFaultInjection(
      base,
      new Set<FaultInjectionAction>(['flood_infotainment_0x050']),
    );
    expect(evaluation.envelopeState).toBe('BUS_CONTENTION_WARN');
    expect(evaluation.rms.withinHeadroom).toBe(false);
  });

  it('injects alive counter drop without mutating base scenario', () => {
    const base = getScenarioById('healthy-adas-fusion');
    const originalCounter = base.frames.find((f) => f.id === 0x080)!.aliveCounter;
    const { evaluation } = applyFaultInjection(
      base,
      new Set<FaultInjectionAction>(['drop_alive_counter']),
    );
    expect(evaluation.envelopeState).toBe('E2E_CRC_QUARANTINE');
    expect(evaluation.aliveGapCount).toBeGreaterThanOrEqual(1);
    expect(base.frames.find((f) => f.id === 0x080)!.aliveCounter).toBe(originalCounter);
  });

  it('injects corrupted CRC-16 onto 0x080 brake frame', () => {
    const base = getScenarioById('healthy-adas-fusion');
    const { evaluation } = applyFaultInjection(
      base,
      new Set<FaultInjectionAction>(['corrupt_e2e_crc']),
    );
    expect(evaluation.envelopeState).toBe('E2E_CRC_QUARANTINE');
    expect(evaluation.crcFailureCount).toBe(1);
  });

  it('injects 0x010 AEB emergency frame onto healthy baseline', () => {
    const base = getScenarioById('healthy-adas-fusion');
    const { evaluation } = applyFaultInjection(
      base,
      new Set<FaultInjectionAction>(['trigger_aeb_0x010']),
    );
    expect(evaluation.envelopeState).toBe('SAFE_STOP_ACTUATED');
    expect(evaluation.arbitratedOrder[0].id).toBe(0x010);
  });

  it('exports valid JSON audit report with ISO 26262 metadata', () => {
    const base = getScenarioById('aeb-emergency-safestop');
    const { scenario, evaluation } = applyFaultInjection(base, new Set());
    const jsonText = exportAsilAuditJson(scenario, evaluation);
    const parsed = JSON.parse(jsonText);
    expect(parsed.tool).toBe('QnxDriveBus ASIL-D Verifier');
    expect(parsed.envelopeState).toBe('SAFE_STOP_ACTUATED');
    expect(Array.isArray(parsed.arbitratedFrames)).toBe(true);
    expect(parsed.arbitratedFrames.length).toBeGreaterThanOrEqual(5);
  });

  it('exports Markdown audit report containing frame table and RMS metrics', () => {
    const base = getScenarioById('e2e-profile5-fault');
    const { scenario, evaluation } = applyFaultInjection(base, new Set());
    const md = exportAsilAuditMarkdown(scenario, evaluation);
    expect(md).toContain('# QnxDriveBus ASIL-D Bus Audit Report');
    expect(md).toContain('E2E_CRC_QUARANTINE');
    expect(md).toContain('0x080');
    expect(md).toContain('QUARANTINED');
  });
});

describe('5-Module QNX Automotive RTOS Codelab', () => {
  it('provides exactly 5 sequentially numbered modules', () => {
    expect(CODELAB_MODULES).toHaveLength(5);
    expect(CODELAB_MODULES.map((m) => m.stepNumber)).toEqual([1, 2, 3, 4, 5]);
  });

  it('contains valid checkpoint options and explanations for every module', () => {
    for (const mod of CODELAB_MODULES) {
      expect(mod.concepts.length).toBeGreaterThanOrEqual(3);
      expect(mod.qnxCommand.length).toBeGreaterThan(5);
      expect(mod.codeSnippet.length).toBeGreaterThan(20);
      expect(mod.checkpoint.correctIndex).toBeGreaterThanOrEqual(0);
      expect(mod.checkpoint.correctIndex).toBeLessThan(mod.checkpoint.options.length);
      expect(verifyCodelabAnswer(mod.id, mod.checkpoint.correctIndex)).toBe(true);
    }
  });

  it('rejects wrong checkpoint answers and unknown module ids', () => {
    const mod1 = CODELAB_MODULES[0];
    const wrongIdx = (mod1.checkpoint.correctIndex + 1) % mod1.checkpoint.options.length;
    expect(verifyCodelabAnswer(mod1.id, wrongIdx)).toBe(false);
    expect(verifyCodelabAnswer('unknown-module', 0)).toBe(false);
  });
});
