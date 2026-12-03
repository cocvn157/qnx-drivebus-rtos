import { describe, expect, it } from 'vitest';
import {
  ASIL_D_AEB_BUDGET_MS,
  REALTIME_HEADROOM_BOUND_PCT,
  calculateCanFdFrameWireTimeUs,
  calculateRmsUtilization,
  checkAliveCounterSequence,
  compareCanFdArbitration,
  computeAebEndToEndLatency,
  computeE2EProfile5Crc16,
  evaluateBusEnvelope,
  formatCanIdHex,
  validateCanFdId,
  type CanFdFrame,
} from '@shared/automotiveBus';

function buildSampleFrame(overrides: Partial<CanFdFrame> = {}): CanFdFrame {
  const payload = overrides.payload ?? [0x12, 0x34, 0x56, 0x78, 0x00, 0x01, 0x02, 0x03];
  const aliveCounter = overrides.aliveCounter ?? 10;
  const dataId = overrides.dataId ?? 0x5a01;
  return {
    id: 0x080,
    name: 'BRAKE_BY_WIRE_CMD',
    sourceNode: 'qnx_brake_ecu',
    protocol: 'CAN_FD',
    asil: 'ASIL-D',
    periodMs: 10,
    dlcBytes: 16,
    qnxPriority: 60,
    aliveCounter,
    dataId,
    payload,
    crc16: computeE2EProfile5Crc16(payload, aliveCounter, dataId),
    timestampUs: 100,
    ...overrides,
  };
}

describe('CAN-FD Identifier & Format Validation', () => {
  it('accepts minimum valid 11-bit CAN ID 0x001', () => {
    expect(validateCanFdId(0x001)).toBe(true);
  });

  it('accepts maximum valid 11-bit CAN ID 0x7FF', () => {
    expect(validateCanFdId(0x7ff)).toBe(true);
  });

  it('rejects 0x000 and out-of-range 0x800', () => {
    expect(validateCanFdId(0x000)).toBe(false);
    expect(validateCanFdId(0x800)).toBe(false);
  });

  it('rejects negative and fractional CAN IDs', () => {
    expect(validateCanFdId(-1)).toBe(false);
    expect(validateCanFdId(16.5)).toBe(false);
  });

  it('formats CAN IDs as 3-digit uppercase hex', () => {
    expect(formatCanIdHex(0x010)).toBe('0x010');
    expect(formatCanIdHex(0x7ff)).toBe('0x7FF');
  });
});

describe('AUTOSAR E2E Profile 5 CRC-16 (0x1021)', () => {
  it('computes deterministic 16-bit CRC across identical inputs', () => {
    const a = computeE2EProfile5Crc16([0x10, 0x20, 0x30], 5, 0x5a01);
    const b = computeE2EProfile5Crc16([0x10, 0x20, 0x30], 5, 0x5a01);
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(0xffff);
  });

  it('changes CRC when a single payload bit flips', () => {
    const clean = computeE2EProfile5Crc16([0x10, 0x20, 0x30], 5, 0x5a01);
    const flipped = computeE2EProfile5Crc16([0x10, 0x21, 0x30], 5, 0x5a01);
    expect(flipped).not.toBe(clean);
  });

  it('changes CRC when alive counter increments', () => {
    const c1 = computeE2EProfile5Crc16([0xaa, 0xbb], 12, 0x5a01);
    const c2 = computeE2EProfile5Crc16([0xaa, 0xbb], 13, 0x5a01);
    expect(c2).not.toBe(c1);
  });

  it('changes CRC when DataID differs', () => {
    const d1 = computeE2EProfile5Crc16([0xaa, 0xbb], 12, 0x5a01);
    const d2 = computeE2EProfile5Crc16([0xaa, 0xbb], 12, 0x5a02);
    expect(d2).not.toBe(d1);
  });
});

describe('Alive Counter Sequence Detector (0..255)', () => {
  it('accepts null previous counter as initial sync', () => {
    const res = checkAliveCounterSequence(null, 42);
    expect(res.valid).toBe(true);
    expect(res.delta).toBe(1);
  });

  it('accepts monotonic +1 increment', () => {
    const res = checkAliveCounterSequence(41, 42);
    expect(res.valid).toBe(true);
    expect(res.delta).toBe(1);
    expect(res.wrapped).toBe(false);
  });

  it('accepts clean 255 -> 0 wraparound', () => {
    const res = checkAliveCounterSequence(255, 0);
    expect(res.valid).toBe(true);
    expect(res.delta).toBe(1);
    expect(res.wrapped).toBe(true);
  });

  it('rejects duplicate counter delta=0 as frozen transmitter', () => {
    const res = checkAliveCounterSequence(88, 88);
    expect(res.valid).toBe(false);
    expect(res.delta).toBe(0);
  });

  it('rejects sequence slip across wrap boundary (254 -> 3)', () => {
    const res = checkAliveCounterSequence(254, 3);
    expect(res.valid).toBe(false);
    expect(res.delta).toBe(5);
    expect(res.wrapped).toBe(true);
  });

  it('allows bounded skip when maxDelta is explicitly raised', () => {
    const res = checkAliveCounterSequence(10, 12, 2);
    expect(res.valid).toBe(true);
    expect(res.delta).toBe(2);
  });
});

describe('CAN-FD Wire Timing & Bitwise Arbitration', () => {
  it('increases wire time monotonically with DLC bytes', () => {
    const t8 = calculateCanFdFrameWireTimeUs(8);
    const t32 = calculateCanFdFrameWireTimeUs(32);
    const t64 = calculateCanFdFrameWireTimeUs(64);
    expect(t32).toBeGreaterThan(t8);
    expect(t64).toBeGreaterThan(t32);
  });

  it('clamps out-of-range DLC values cleanly to [1..64]', () => {
    expect(calculateCanFdFrameWireTimeUs(0)).toBe(calculateCanFdFrameWireTimeUs(1));
    expect(calculateCanFdFrameWireTimeUs(128)).toBe(calculateCanFdFrameWireTimeUs(64));
  });

  it('prioritizes lower numeric CAN-FD identifiers first', () => {
    const aeb = buildSampleFrame({ id: 0x010, timestampUs: 500 });
    const brake = buildSampleFrame({ id: 0x080, timestampUs: 100 });
    const ivi = buildSampleFrame({ id: 0x410, timestampUs: 20 });
    const sorted = [ivi, brake, aeb].sort(compareCanFdArbitration);
    expect(sorted.map((f) => f.id)).toEqual([0x010, 0x080, 0x410]);
  });

  it('breaks identical CAN-ID ties by earlier timestampUs', () => {
    const f1 = buildSampleFrame({ id: 0x080, timestampUs: 200 });
    const f2 = buildSampleFrame({ id: 0x080, timestampUs: 90 });
    expect([f1, f2].sort(compareCanFdArbitration)[0].timestampUs).toBe(90);
  });
});

describe('RMS Bus-Load Utilization & AEB Latency Budget', () => {
  it('returns 0% utilization and withinHeadroom=true for empty task list', () => {
    const rms = calculateRmsUtilization([]);
    expect(rms.totalUtilizationPct).toBe(0);
    expect(rms.withinHeadroom).toBe(true);
    expect(rms.realTimeHeadroomBoundPct).toBe(REALTIME_HEADROOM_BOUND_PCT);
  });

  it('calculates exact RMS utilization percentage and Liu-Layland bound', () => {
    const rms = calculateRmsUtilization([
      { id: 0x010, name: 'AEB', periodMs: 10, wcetUs: 2000, asil: 'ASIL-D' },
      { id: 0x080, name: 'BRAKE', periodMs: 20, wcetUs: 4000, asil: 'ASIL-D' },
    ]);
    expect(rms.totalUtilizationPct).toBe(40);
    expect(rms.withinHeadroom).toBe(true);
    expect(rms.schedulableLiuLayland).toBe(true);
    expect(rms.liuLaylandBoundPct).toBeCloseTo(82.84, 1);
  });

  it('flags withinHeadroom=false when utilization exceeds 70%', () => {
    const rms = calculateRmsUtilization([
      { id: 0x050, name: 'IVI_FLOOD', periodMs: 1, wcetUs: 760, asil: 'QM' },
    ]);
    expect(rms.totalUtilizationPct).toBe(76);
    expect(rms.withinHeadroom).toBe(false);
  });

  it('keeps nominal AEB latency under the 12.0 ms ASIL-D budget', () => {
    const lat = computeAebEndToEndLatency({
      sensorFusionUs: 1850,
      devcCanTxUs: 420,
      arbitrationWaitUs: 90,
      e2eVerifyUs: 180,
      actuatorRampUs: 4100,
      busLoadPct: 28,
    });
    expect(lat.targetBudgetMs).toBe(ASIL_D_AEB_BUDGET_MS);
    expect(lat.withinAsilDBudget).toBe(true);
    expect(lat.totalLatencyMs).toBeLessThan(8);
  });

  it('adds contention penalty when busLoadPct > 70% and detects ASIL-D budget breach', () => {
    const lat = computeAebEndToEndLatency({
      sensorFusionUs: 1850,
      devcCanTxUs: 420,
      arbitrationWaitUs: 2400,
      e2eVerifyUs: 180,
      actuatorRampUs: 4100,
      busLoadPct: 95,
    });
    expect(lat.arbitrationWaitUs).toBeGreaterThan(2400);
    expect(lat.totalLatencyMs).toBeGreaterThan(12.0);
    expect(lat.withinAsilDBudget).toBe(false);
  });
});

describe('Failsafe Braking Envelope Evaluator', () => {
  it('reports NOMINAL_CRUISE when all frames pass CRC and RMS <= 70%', () => {
    const f1 = buildSampleFrame({ id: 0x080, aliveCounter: 10 });
    const f2 = buildSampleFrame({ id: 0x110, asil: 'ASIL-C', periodMs: 20, aliveCounter: 20 });
    const res = evaluateBusEnvelope([f1, f2], {
      prevCounters: { 0x080: 9, 0x110: 19 },
    });
    expect(res.envelopeState).toBe('NOMINAL_CRUISE');
    expect(res.crcFailureCount).toBe(0);
    expect(res.aliveGapCount).toBe(0);
  });

  it('transitions to E2E_CRC_QUARANTINE on CRC mismatch', () => {
    const bad = buildSampleFrame({ id: 0x080, aliveCounter: 10, crc16: 0xdead });
    const res = evaluateBusEnvelope([bad], { prevCounters: { 0x080: 9 } });
    expect(res.envelopeState).toBe('E2E_CRC_QUARANTINE');
    expect(res.crcFailureCount).toBe(1);
    expect(res.arbitratedOrder[0].quarantined).toBe(true);
  });

  it('transitions to E2E_CRC_QUARANTINE on alive counter gap', () => {
    const slip = buildSampleFrame({ id: 0x080, aliveCounter: 15 });
    const res = evaluateBusEnvelope([slip], { prevCounters: { 0x080: 9 } });
    expect(res.envelopeState).toBe('E2E_CRC_QUARANTINE');
    expect(res.aliveGapCount).toBe(1);
  });

  it('transitions to SAFE_STOP_ACTUATED when valid 0x010 AEB trigger arrives', () => {
    const aeb = buildSampleFrame({
      id: 0x010,
      name: 'AEB_EMERGENCY_PREEMPT',
      periodMs: 5,
      aliveCounter: 0,
      aebTrigger: true,
    });
    const res = evaluateBusEnvelope([aeb], { prevCounters: { 0x010: 255 } });
    expect(res.envelopeState).toBe('SAFE_STOP_ACTUATED');
    expect(res.activeAebTriggered).toBe(true);
    expect(res.safeStopDecelMps2).toBeGreaterThan(9.0);
  });

  it('transitions to BUS_CONTENTION_WARN when QM lower ID blocks ASIL-D brake frame', () => {
    const flood = buildSampleFrame({
      id: 0x050,
      name: 'IVI_FLOOD',
      asil: 'QM',
      periodMs: 1,
      dlcBytes: 64,
      aliveCounter: 1,
    });
    const brake = buildSampleFrame({ id: 0x080, asil: 'ASIL-D', aliveCounter: 10 });
    const res = evaluateBusEnvelope([brake, flood], {
      prevCounters: { 0x050: 0, 0x080: 9 },
    });
    expect(res.envelopeState).toBe('BUS_CONTENTION_WARN');
    expect(res.blockedSafetyFrames).toBeGreaterThanOrEqual(1);
  });
});
