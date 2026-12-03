export type ASILGrade = 'ASIL-D' | 'ASIL-C' | 'ASIL-B' | 'QM';

export type BusProtocol = 'CAN_FD' | 'SOME_IP';

export type FailsafeEnvelopeState =
  | 'NOMINAL_CRUISE'
  | 'BUS_CONTENTION_WARN'
  | 'E2E_CRC_QUARANTINE'
  | 'SAFE_STOP_ACTUATED';

export interface CanFdFrame {
  id: number; // 0x001 .. 0x7FF (11-bit standard CAN-FD ID; lower wins arbitration)
  name: string;
  sourceNode: string;
  protocol: BusProtocol;
  asil: ASILGrade;
  periodMs: number;
  dlcBytes: number; // 1 .. 64 bytes CAN-FD payload
  qnxPriority: number; // QNX Neutrino SCHED_FIFO priority (1..255)
  aliveCounter: number; // 0 .. 255 rolling counter
  dataId: number; // AUTOSAR E2E Profile 5 16-bit DataID
  payload: number[]; // Raw byte array
  crc16: number; // AUTOSAR E2E Profile 5 CRC-16 (0x1021)
  timestampUs: number;
  aebTrigger?: boolean;
}

export interface RmsTaskSpec {
  id: number;
  name: string;
  periodMs: number;
  wcetUs: number;
  asil: ASILGrade;
}

export interface RmsUtilizationResult {
  totalUtilizationPct: number;
  liuLaylandBoundPct: number;
  realTimeHeadroomBoundPct: number;
  withinHeadroom: boolean;
  schedulableLiuLayland: boolean;
  perTaskPct: Array<{
    id: number;
    name: string;
    utilizationPct: number;
  }>;
}

export interface AliveCounterCheck {
  valid: boolean;
  delta: number;
  wrapped: boolean;
  reason: string;
}

export interface FrameProofRecord {
  id: number;
  idHex: string;
  name: string;
  sourceNode: string;
  protocol: BusProtocol;
  asil: ASILGrade;
  dlcBytes: number;
  wireTimeUs: number;
  arbitrationSlot: number;
  arbitrationDelayUs: number;
  expectedCrc16: number;
  receivedCrc16: number;
  crcValid: boolean;
  aliveCounter: number;
  aliveCheck: AliveCounterCheck;
  quarantined: boolean;
  statusLabel: 'PASS' | 'CONTENTION' | 'QUARANTINED' | 'ACTUATED';
}

export interface AebLatencyBreakdown {
  sensorFusionUs: number;
  devcCanTxUs: number;
  arbitrationWaitUs: number;
  e2eVerifyUs: number;
  actuatorRampUs: number;
  totalLatencyMs: number;
  arbitrationDelayMs: number;
  targetBudgetMs: number;
  withinAsilDBudget: boolean;
}

export interface BusEvaluationResult {
  envelopeState: FailsafeEnvelopeState;
  arbitratedOrder: FrameProofRecord[];
  rms: RmsUtilizationResult;
  aebLatency: AebLatencyBreakdown;
  crcFailureCount: number;
  aliveGapCount: number;
  blockedSafetyFrames: number;
  activeAebTriggered: boolean;
  safeStopDecelMps2: number;
  summaryReason: string;
}

export const REALTIME_HEADROOM_BOUND_PCT = 70.0;
export const ASIL_D_AEB_BUDGET_MS = 12.0;

/**
 * Validates standard 11-bit CAN-FD identifier range (0x001 .. 0x7FF).
 */
export function validateCanFdId(id: number): boolean {
  return Number.isInteger(id) && id >= 0x001 && id <= 0x7ff;
}

/**
 * Computes AUTOSAR E2E Profile 5 CRC-16-CCITT (polynomial 0x1021, init 0xFFFF).
 * Covers payload bytes, 8-bit alive counter, and 16-bit DataID (little-endian).
 */
export function computeE2EProfile5Crc16(
  payload: number[],
  aliveCounter: number,
  dataId: number,
): number {
  const bytes: number[] = [
    ...payload.map((b) => b & 0xff),
    aliveCounter & 0xff,
    dataId & 0xff,
    (dataId >> 8) & 0xff,
  ];

  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= (byte & 0xff) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc & 0xffff;
}

/**
 * Checks 8-bit alive counter progression (0..255 with wrap-around).
 * Returns valid=true when prevCounter is null (initial sync) or delta is in [1, maxDelta].
 */
export function checkAliveCounterSequence(
  prevCounter: number | null,
  currentCounter: number,
  maxDelta = 1,
): AliveCounterCheck {
  const curr = currentCounter & 0xff;
  if (prevCounter === null || prevCounter === undefined) {
    return {
      valid: true,
      delta: 1,
      wrapped: false,
      reason: 'Initial E2E counter synchronized',
    };
  }
  const prev = prevCounter & 0xff;
  const delta = (curr - prev + 256) & 0xff;
  const wrapped = curr < prev;

  if (delta === 0) {
    return {
      valid: false,
      delta: 0,
      wrapped: false,
      reason: `Repeated alive counter (${curr}) indicates frozen transmitter`,
    };
  }
  if (delta > maxDelta) {
    return {
      valid: false,
      delta,
      wrapped,
      reason: `Sequence gap of ${delta} frames (${prev} -> ${curr}) exceeds maxDelta=${maxDelta}`,
    };
  }
  return {
    valid: true,
    delta,
    wrapped,
    reason: wrapped
      ? `Counter wrapped cleanly (${prev} -> ${curr})`
      : `Counter monotonic (${prev} -> ${curr})`,
  };
}

/**
 * Calculates CAN-FD frame air time in microseconds.
 * Arbitration phase runs at 500 kbps (nominalBitrateKbps); data phase runs at 5 Mbps (dataBitrateMbps).
 */
export function calculateCanFdFrameWireTimeUs(
  dlcBytes: number,
  nominalBitrateKbps = 500,
  dataBitrateMbps = 5,
): number {
  const clampedDlc = Math.max(1, Math.min(64, Math.round(dlcBytes)));
  const arbitrationBits = 31; // SOF + 11-bit ID + FDF/BRS/ESI + DLC + IFS
  const dataBits = clampedDlc * 8 + 28; // payload + CRC-17/21 + stuff bits allowance
  const arbUs = (arbitrationBits / nominalBitrateKbps) * 1000;
  const dataUs = dataBits / dataBitrateMbps;
  return Math.round((arbUs + dataUs) * 10) / 10;
}

/**
 * Compares two CAN-FD frames according to physical non-destructive bitwise arbitration.
 * Lower 11-bit identifier strictly wins priority; tie breaks on earlier timestamp.
 */
export function compareCanFdArbitration(a: CanFdFrame, b: CanFdFrame): number {
  if (a.id !== b.id) {
    return a.id - b.id;
  }
  return a.timestampUs - b.timestampUs;
}

/**
 * Evaluates Rate-Monotonic Scheduling (RMS) utilization against both
 * the 70% real-time automotive headroom bound and Liu & Layland bound.
 */
export function calculateRmsUtilization(tasks: RmsTaskSpec[]): RmsUtilizationResult {
  const n = tasks.length;
  if (n === 0) {
    return {
      totalUtilizationPct: 0,
      liuLaylandBoundPct: 100,
      realTimeHeadroomBoundPct: REALTIME_HEADROOM_BOUND_PCT,
      withinHeadroom: true,
      schedulableLiuLayland: true,
      perTaskPct: [],
    };
  }

  const perTaskPct = tasks.map((task) => {
    const periodUs = Math.max(100, task.periodMs * 1000);
    const pct = (task.wcetUs / periodUs) * 100;
    return {
      id: task.id,
      name: task.name,
      utilizationPct: Math.round(pct * 100) / 100,
    };
  });

  const totalRaw = perTaskPct.reduce((sum, item) => sum + item.utilizationPct, 0);
  const totalUtilizationPct = Math.round(totalRaw * 100) / 100;
  const liuLaylandBoundPct = Math.round(n * (Math.pow(2, 1 / n) - 1) * 100 * 100) / 100;

  return {
    totalUtilizationPct,
    liuLaylandBoundPct,
    realTimeHeadroomBoundPct: REALTIME_HEADROOM_BOUND_PCT,
    withinHeadroom: totalUtilizationPct <= REALTIME_HEADROOM_BOUND_PCT,
    schedulableLiuLayland: totalUtilizationPct <= liuLaylandBoundPct,
    perTaskPct,
  };
}

/**
 * Computes end-to-end AEB (Autonomous Emergency Braking) actuation latency
 * from sensor fusion through QNX devc-can / CAN-FD arbitration to caliper ramp.
 */
export function computeAebEndToEndLatency(params: {
  sensorFusionUs: number;
  devcCanTxUs: number;
  arbitrationWaitUs: number;
  e2eVerifyUs: number;
  actuatorRampUs: number;
  busLoadPct: number;
  targetBudgetMs?: number;
}): AebLatencyBreakdown {
  const targetBudgetMs = params.targetBudgetMs ?? ASIL_D_AEB_BUDGET_MS;
  const contentionPenaltyUs =
    params.busLoadPct > REALTIME_HEADROOM_BOUND_PCT
      ? Math.round((params.busLoadPct - REALTIME_HEADROOM_BOUND_PCT) * 165)
      : 0;
  const effectiveArbitrationWaitUs = params.arbitrationWaitUs + contentionPenaltyUs;
  const totalUs =
    params.sensorFusionUs +
    params.devcCanTxUs +
    effectiveArbitrationWaitUs +
    params.e2eVerifyUs +
    params.actuatorRampUs;

  const totalLatencyMs = Math.round((totalUs / 1000) * 100) / 100;
  const arbitrationDelayMs = Math.round((effectiveArbitrationWaitUs / 1000) * 100) / 100;

  return {
    sensorFusionUs: params.sensorFusionUs,
    devcCanTxUs: params.devcCanTxUs,
    arbitrationWaitUs: effectiveArbitrationWaitUs,
    e2eVerifyUs: params.e2eVerifyUs,
    actuatorRampUs: params.actuatorRampUs,
    totalLatencyMs,
    arbitrationDelayMs,
    targetBudgetMs,
    withinAsilDBudget: totalLatencyMs <= targetBudgetMs,
  };
}

export function formatCanIdHex(id: number): string {
  return `0x${id.toString(16).toUpperCase().padStart(3, '0')}`;
}

/**
 * Full deterministic evaluation of a CAN-FD / SOME/IP frame burst on QNX Neutrino 8.0.
 */
export function evaluateBusEnvelope(
  frames: CanFdFrame[],
  options?: {
    prevCounters?: Record<number, number>;
    targetBudgetMs?: number;
    maxAliveGap?: number;
    extraArbitrationWaitUs?: number;
    actuatorRampUs?: number;
  },
): BusEvaluationResult {
  const prevCounters = options?.prevCounters ?? {};
  const maxAliveGap = options?.maxAliveGap ?? 1;
  const targetBudgetMs = options?.targetBudgetMs ?? ASIL_D_AEB_BUDGET_MS;

  const sorted = [...frames].sort(compareCanFdArbitration);

  const rmsTasks: RmsTaskSpec[] = sorted.map((frame) => {
    const wireUs = calculateCanFdFrameWireTimeUs(frame.dlcBytes);
    // Multiply wire time by QNX devc-can + io-sock packet framing overhead for bus/CPU RMS view
    const effectiveWcetUs = Math.round(wireUs * 2.4);
    return {
      id: frame.id,
      name: frame.name,
      periodMs: Math.max(1, frame.periodMs),
      wcetUs: effectiveWcetUs,
      asil: frame.asil,
    };
  });

  const rms = calculateRmsUtilization(rmsTasks);

  let cumulativeWaitUs = 0;
  let crcFailureCount = 0;
  let aliveGapCount = 0;
  let blockedSafetyFrames = 0;
  let activeAebTriggered = false;

  const arbitratedOrder: FrameProofRecord[] = sorted.map((frame, index) => {
    const wireTimeUs = calculateCanFdFrameWireTimeUs(frame.dlcBytes);
    const expectedCrc16 = computeE2EProfile5Crc16(
      frame.payload,
      frame.aliveCounter,
      frame.dataId,
    );
    const crcValid = expectedCrc16 === (frame.crc16 & 0xffff);
    const prev = Object.prototype.hasOwnProperty.call(prevCounters, frame.id)
      ? prevCounters[frame.id]
      : null;
    const aliveCheck = checkAliveCounterSequence(prev, frame.aliveCounter, maxAliveGap);

    if (!crcValid) crcFailureCount += 1;
    if (!aliveCheck.valid) aliveGapCount += 1;
    if (frame.aebTrigger) activeAebTriggered = true;

    const quarantined = !crcValid || !aliveCheck.valid;
    const arbitrationDelayUs = Math.round(cumulativeWaitUs * 10) / 10;

    // A high-criticality ASIL-D/C frame is considered contended if arbitration wait > 450 us
    // or bus utilization exceeds 70% while lower ID QM traffic is ahead of it.
    const hasLowerIdQmAhead = sorted
      .slice(0, index)
      .some((earlier) => earlier.asil === 'QM' && earlier.id < frame.id);
    const safetyContended =
      (frame.asil === 'ASIL-D' || frame.asil === 'ASIL-C') &&
      (hasLowerIdQmAhead || (!rms.withinHeadroom && arbitrationDelayUs > 350));

    if (safetyContended) {
      blockedSafetyFrames += 1;
    }

    let statusLabel: FrameProofRecord['statusLabel'] = 'PASS';
    if (quarantined) {
      statusLabel = 'QUARANTINED';
    } else if (frame.aebTrigger) {
      statusLabel = 'ACTUATED';
    } else if (safetyContended) {
      statusLabel = 'CONTENTION';
    }

    cumulativeWaitUs += wireTimeUs;

    return {
      id: frame.id,
      idHex: formatCanIdHex(frame.id),
      name: frame.name,
      sourceNode: frame.sourceNode,
      protocol: frame.protocol,
      asil: frame.asil,
      dlcBytes: frame.dlcBytes,
      wireTimeUs,
      arbitrationSlot: index + 1,
      arbitrationDelayUs,
      expectedCrc16,
      receivedCrc16: frame.crc16 & 0xffff,
      crcValid,
      aliveCounter: frame.aliveCounter & 0xff,
      aliveCheck,
      quarantined,
      statusLabel,
    };
  });

  const aebRecord = arbitratedOrder.find((r) => r.name.includes('AEB') || r.id === 0x010);
  const baseArbitrationWaitUs =
    (aebRecord ? aebRecord.arbitrationDelayUs : Math.round(cumulativeWaitUs * 0.25)) +
    (options?.extraArbitrationWaitUs ?? 0);

  const aebLatency = computeAebEndToEndLatency({
    sensorFusionUs: 1850,
    devcCanTxUs: 420,
    arbitrationWaitUs: baseArbitrationWaitUs,
    e2eVerifyUs: 180,
    actuatorRampUs: options?.actuatorRampUs ?? (activeAebTriggered ? 4100 : 3200),
    busLoadPct: rms.totalUtilizationPct,
    targetBudgetMs,
  });

  let envelopeState: FailsafeEnvelopeState = 'NOMINAL_CRUISE';
  let safeStopDecelMps2 = 0.0;
  let summaryReason =
    'All CAN-FD & SOME/IP frames passed AUTOSAR E2E Profile 5 verification within 70% RMS headroom.';

  if (crcFailureCount > 0 || aliveGapCount > 0) {
    envelopeState = 'E2E_CRC_QUARANTINE';
    safeStopDecelMps2 = 4.2;
    summaryReason = `E2E Profile 5 fault detected (${crcFailureCount} CRC mismatch, ${aliveGapCount} counter gap). Compromised frame quarantined; secondary brake channel armed.`;
  } else if (activeAebTriggered) {
    envelopeState = 'SAFE_STOP_ACTUATED';
    safeStopDecelMps2 = 9.4;
    summaryReason = `AEB emergency frame 0x010 preempted lower-priority traffic in ${aebLatency.totalLatencyMs} ms (budget ${aebLatency.targetBudgetMs} ms); safe-stop deceleration active.`;
  } else if (!rms.withinHeadroom || blockedSafetyFrames > 0 || !aebLatency.withinAsilDBudget) {
    envelopeState = 'BUS_CONTENTION_WARN';
    safeStopDecelMps2 = 1.8;
    summaryReason = `Bus utilization at ${rms.totalUtilizationPct}% (bound ${REALTIME_HEADROOM_BOUND_PCT}%) with ${blockedSafetyFrames} contended safety frame(s). QNX devc-can rate limiter recommended.`;
  }

  return {
    envelopeState,
    arbitratedOrder,
    rms,
    aebLatency,
    crcFailureCount,
    aliveGapCount,
    blockedSafetyFrames,
    activeAebTriggered,
    safeStopDecelMps2,
    summaryReason,
  };
}
