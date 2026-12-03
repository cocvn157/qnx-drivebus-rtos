import {
  computeE2EProfile5Crc16,
  evaluateBusEnvelope,
  type BusEvaluationResult,
  type CanFdFrame,
} from './automotiveBus';

export type ScenarioId =
  | 'healthy-adas-fusion'
  | 'babbling-infotainment-flood'
  | 'e2e-profile5-fault'
  | 'aeb-emergency-safestop';

export type FaultInjectionAction =
  | 'flood_infotainment_0x050'
  | 'drop_alive_counter'
  | 'corrupt_e2e_crc'
  | 'trigger_aeb_0x010'
  | 'reset_bus';

export interface AutomotiveScenario {
  id: ScenarioId;
  title: string;
  shortLabel: string;
  vehicleSpeedKph: number;
  targetObstacleDistM: number;
  qnxNodeConfig: string;
  description: string;
  frames: CanFdFrame[];
  prevCounters: Record<number, number>;
  extraArbitrationWaitUs?: number;
  actuatorRampUs?: number;
}

function makeVerifiedFrame(
  partial: Omit<CanFdFrame, 'crc16'> & { overrideCrc16?: number },
): CanFdFrame {
  const computed = computeE2EProfile5Crc16(
    partial.payload,
    partial.aliveCounter,
    partial.dataId,
  );
  const { overrideCrc16, ...rest } = partial;
  return {
    ...rest,
    crc16: overrideCrc16 !== undefined ? overrideCrc16 : computed,
  };
}

export const AUTOMOTIVE_SCENARIOS: AutomotiveScenario[] = [
  {
    id: 'healthy-adas-fusion',
    title: 'Healthy ADAS Highway Fusion',
    shortLabel: 'Healthy Fusion',
    vehicleSpeedKph: 108,
    targetObstacleDistM: 92.4,
    qnxNodeConfig: 'devc-can -b 500000 -d 5000000 /dev/can0 + io-sock SOME/IP bridge',
    description:
      'Nominal 108 km/h highway cruise. Safety-critical brake-by-wire (0x080) and steering torque (0x090) hold strict arbitration precedence over radar/camera fusion and QM telemetry with < 35% RMS bus load.',
    prevCounters: {
      0x080: 41,
      0x090: 118,
      0x110: 254,
      0x220: 12,
      0x410: 87,
    },
    frames: [
      makeVerifiedFrame({
        id: 0x080,
        name: 'BRAKE_BY_WIRE_CMD',
        sourceNode: 'qnx_brake_ecu',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 60,
        aliveCounter: 42,
        dataId: 0x5a01,
        payload: [0x12, 0x00, 0x04, 0x1a, 0x80, 0x00, 0x01, 0x00],
        timestampUs: 100,
      }),
      makeVerifiedFrame({
        id: 0x090,
        name: 'EPS_STEER_TORQUE_REQ',
        sourceNode: 'qnx_steer_rack',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 58,
        aliveCounter: 119,
        dataId: 0x5a02,
        payload: [0x01, 0xfe, 0x14, 0x00, 0x44, 0x10, 0x00, 0x02],
        timestampUs: 160,
      }),
      makeVerifiedFrame({
        id: 0x110,
        name: 'RADAR_FRONT_TRACKS',
        sourceNode: 'adas_fusion_node',
        protocol: 'CAN_FD',
        asil: 'ASIL-C',
        periodMs: 20,
        dlcBytes: 48,
        qnxPriority: 48,
        aliveCounter: 255,
        dataId: 0x5a10,
        payload: [0x3c, 0x5c, 0x01, 0x09, 0x22, 0x18, 0x04, 0x10],
        timestampUs: 240,
      }),
      makeVerifiedFrame({
        id: 0x220,
        name: 'CAMERA_LANE_SPLINE',
        sourceNode: 'adas_vision_soc',
        protocol: 'SOME_IP',
        asil: 'ASIL-B',
        periodMs: 33,
        dlcBytes: 64,
        qnxPriority: 36,
        aliveCounter: 13,
        dataId: 0x5a20,
        payload: [0x08, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77],
        timestampUs: 380,
      }),
      makeVerifiedFrame({
        id: 0x410,
        name: 'IVI_CLUSTER_STATUS',
        sourceNode: 'ivi_gateway',
        protocol: 'CAN_FD',
        asil: 'QM',
        periodMs: 100,
        dlcBytes: 24,
        qnxPriority: 16,
        aliveCounter: 88,
        dataId: 0x5a40,
        payload: [0x6c, 0x00, 0x03, 0x1f, 0x00, 0x01, 0x00, 0x00],
        timestampUs: 540,
      }),
    ],
  },
  {
    id: 'babbling-infotainment-flood',
    title: 'Babbling Infotainment ID Flood Blocking Brake Frame',
    shortLabel: 'IVI Flood 0x050',
    vehicleSpeedKph: 94,
    targetObstacleDistM: 48.2,
    qnxNodeConfig: 'devc-can0 (unfiltered QM gateway fault) vs io-sock priority police',
    description:
      'Misconfigured infotainment gateway transmits 64-byte QM burst frames on CAN ID 0x050 every 1 ms. Because 0x050 < 0x080, physical bitwise arbitration starves the ASIL-D brake frame and drives RMS bus utilization past the 70% real-time bound.',
    prevCounters: {
      0x050: 10,
      0x051: 10,
      0x052: 10,
      0x053: 10,
      0x080: 84,
      0x090: 140,
      0x110: 71,
    },
    extraArbitrationWaitUs: 2450,
    frames: [
      makeVerifiedFrame({
        id: 0x050,
        name: 'IVI_BABBLING_MEDIA_A',
        sourceNode: 'ivi_gateway_fault',
        protocol: 'CAN_FD',
        asil: 'QM',
        periodMs: 1,
        dlcBytes: 64,
        qnxPriority: 18,
        aliveCounter: 11,
        dataId: 0x6b01,
        payload: [0xde, 0xad, 0xbe, 0xef, 0x01, 0x02, 0x03, 0x04],
        timestampUs: 40,
      }),
      makeVerifiedFrame({
        id: 0x051,
        name: 'IVI_BABBLING_MEDIA_B',
        sourceNode: 'ivi_gateway_fault',
        protocol: 'CAN_FD',
        asil: 'QM',
        periodMs: 1,
        dlcBytes: 64,
        qnxPriority: 18,
        aliveCounter: 11,
        dataId: 0x6b02,
        payload: [0xde, 0xad, 0xbe, 0xef, 0x05, 0x06, 0x07, 0x08],
        timestampUs: 80,
      }),
      makeVerifiedFrame({
        id: 0x052,
        name: 'IVI_BABBLING_MAP_SYNC',
        sourceNode: 'ivi_gateway_fault',
        protocol: 'CAN_FD',
        asil: 'QM',
        periodMs: 1,
        dlcBytes: 64,
        qnxPriority: 18,
        aliveCounter: 11,
        dataId: 0x6b03,
        payload: [0xca, 0xfe, 0xba, 0xbe, 0x11, 0x12, 0x13, 0x14],
        timestampUs: 120,
      }),
      makeVerifiedFrame({
        id: 0x053,
        name: 'IVI_BABBLING_AUDIO_PCM',
        sourceNode: 'ivi_gateway_fault',
        protocol: 'CAN_FD',
        asil: 'QM',
        periodMs: 1,
        dlcBytes: 64,
        qnxPriority: 18,
        aliveCounter: 11,
        dataId: 0x6b04,
        payload: [0xfe, 0xed, 0xfa, 0xce, 0x21, 0x22, 0x23, 0x24],
        timestampUs: 160,
      }),
      makeVerifiedFrame({
        id: 0x080,
        name: 'BRAKE_BY_WIRE_CMD',
        sourceNode: 'qnx_brake_ecu',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 60,
        aliveCounter: 85,
        dataId: 0x5a01,
        payload: [0x24, 0x08, 0x0c, 0x1a, 0x80, 0x00, 0x01, 0x00],
        timestampUs: 240,
      }),
      makeVerifiedFrame({
        id: 0x090,
        name: 'EPS_STEER_TORQUE_REQ',
        sourceNode: 'qnx_steer_rack',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 58,
        aliveCounter: 141,
        dataId: 0x5a02,
        payload: [0x01, 0xfa, 0x18, 0x00, 0x44, 0x10, 0x00, 0x02],
        timestampUs: 320,
      }),
      makeVerifiedFrame({
        id: 0x110,
        name: 'RADAR_FRONT_TRACKS',
        sourceNode: 'adas_fusion_node',
        protocol: 'CAN_FD',
        asil: 'ASIL-C',
        periodMs: 20,
        dlcBytes: 48,
        qnxPriority: 48,
        aliveCounter: 72,
        dataId: 0x5a10,
        payload: [0x30, 0x12, 0x02, 0x09, 0x22, 0x18, 0x04, 0x10],
        timestampUs: 460,
      }),
    ],
  },
  {
    id: 'e2e-profile5-fault',
    title: 'E2E Profile 5 Counter Slip & CRC Fault',
    shortLabel: 'E2E CRC & Counter Fault',
    vehicleSpeedKph: 78,
    targetObstacleDistM: 39.5,
    qnxNodeConfig: 'QNX e2e_profile5_guard active on /dev/can0 rx channel',
    description:
      'EMI bit flip corrupts CRC-16 (0x1021) on the primary brake command 0x080 while radar fusion 0x110 exhibits a 4-frame alive-counter slip across the 255->0 wrap boundary. Guard quarantines both frames and engages secondary brake lane.',
    prevCounters: {
      0x080: 99,
      0x090: 210,
      0x110: 254,
      0x220: 44,
    },
    frames: [
      makeVerifiedFrame({
        id: 0x080,
        name: 'BRAKE_BY_WIRE_CMD',
        sourceNode: 'qnx_brake_ecu',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 60,
        aliveCounter: 100,
        dataId: 0x5a01,
        payload: [0x31, 0x04, 0x09, 0x1a, 0x80, 0x00, 0x01, 0x00],
        timestampUs: 100,
        overrideCrc16: 0xbad1, // Corrupt CRC-16 injected
      }),
      makeVerifiedFrame({
        id: 0x090,
        name: 'EPS_STEER_TORQUE_REQ',
        sourceNode: 'qnx_steer_rack',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 58,
        aliveCounter: 211,
        dataId: 0x5a02,
        payload: [0x01, 0xff, 0x10, 0x00, 0x44, 0x10, 0x00, 0x02],
        timestampUs: 180,
      }),
      makeVerifiedFrame({
        id: 0x110,
        name: 'RADAR_FRONT_TRACKS',
        sourceNode: 'adas_fusion_node',
        protocol: 'CAN_FD',
        asil: 'ASIL-C',
        periodMs: 20,
        dlcBytes: 48,
        qnxPriority: 48,
        aliveCounter: 3, // Wrapped 254 -> 3 (delta 5 > maxDelta 1)
        dataId: 0x5a10,
        payload: [0x27, 0x08, 0x01, 0x09, 0x22, 0x18, 0x04, 0x10],
        timestampUs: 290,
      }),
      makeVerifiedFrame({
        id: 0x220,
        name: 'CAMERA_LANE_SPLINE',
        sourceNode: 'adas_vision_soc',
        protocol: 'SOME_IP',
        asil: 'ASIL-B',
        periodMs: 33,
        dlcBytes: 64,
        qnxPriority: 36,
        aliveCounter: 45,
        dataId: 0x5a20,
        payload: [0x08, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77],
        timestampUs: 410,
      }),
    ],
  },
  {
    id: 'aeb-emergency-safestop',
    title: 'AEB Emergency Preemption + Safe-Stop Ramp',
    shortLabel: 'AEB Safe-Stop',
    vehicleSpeedKph: 62,
    targetObstacleDistM: 14.6,
    qnxNodeConfig: 'QNX SCHED_FIFO prio=63 AEB pulse preemption + 0x010 CAN-FD fast-path',
    description:
      'Stationary cut-in obstacle at 14.6 m triggers ASIL-D AEB emergency frame 0x010. Lowest CAN-FD ID wins immediate slot-1 arbitration and ramps electro-mechanical braking to 9.4 m/s^2 within 6.7 ms (budget <= 12.0 ms).',
    prevCounters: {
      0x010: 255,
      0x080: 180,
      0x090: 64,
      0x110: 19,
      0x410: 102,
    },
    actuatorRampUs: 4100,
    frames: [
      makeVerifiedFrame({
        id: 0x010,
        name: 'AEB_EMERGENCY_PREEMPT',
        sourceNode: 'qnx_aeb_supervisor',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 5,
        dlcBytes: 16,
        qnxPriority: 63,
        aliveCounter: 0, // Clean wrap 255 -> 0
        dataId: 0x5a00,
        payload: [0xff, 0x94, 0x0e, 0x01, 0x00, 0xff, 0x12, 0x80],
        timestampUs: 60,
        aebTrigger: true,
      }),
      makeVerifiedFrame({
        id: 0x080,
        name: 'BRAKE_BY_WIRE_CMD',
        sourceNode: 'qnx_brake_ecu',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 60,
        aliveCounter: 181,
        dataId: 0x5a01,
        payload: [0xff, 0x5e, 0x00, 0x1a, 0x80, 0x00, 0x01, 0x00],
        timestampUs: 130,
      }),
      makeVerifiedFrame({
        id: 0x090,
        name: 'EPS_STEER_TORQUE_REQ',
        sourceNode: 'qnx_steer_rack',
        protocol: 'CAN_FD',
        asil: 'ASIL-D',
        periodMs: 10,
        dlcBytes: 16,
        qnxPriority: 58,
        aliveCounter: 65,
        dataId: 0x5a02,
        payload: [0x00, 0x00, 0x02, 0x00, 0x44, 0x10, 0x00, 0x02],
        timestampUs: 200,
      }),
      makeVerifiedFrame({
        id: 0x110,
        name: 'RADAR_FRONT_TRACKS',
        sourceNode: 'adas_fusion_node',
        protocol: 'CAN_FD',
        asil: 'ASIL-C',
        periodMs: 20,
        dlcBytes: 48,
        qnxPriority: 48,
        aliveCounter: 20,
        dataId: 0x5a10,
        payload: [0x0e, 0x06, 0x01, 0x09, 0x22, 0x18, 0x04, 0x10],
        timestampUs: 280,
      }),
      makeVerifiedFrame({
        id: 0x410,
        name: 'IVI_CLUSTER_STATUS',
        sourceNode: 'ivi_gateway',
        protocol: 'CAN_FD',
        asil: 'QM',
        periodMs: 100,
        dlcBytes: 24,
        qnxPriority: 16,
        aliveCounter: 103,
        dataId: 0x5a40,
        payload: [0x3e, 0x01, 0x03, 0x1f, 0x00, 0x01, 0x00, 0x00],
        timestampUs: 440,
      }),
    ],
  },
];

export function getScenarioById(id: ScenarioId): AutomotiveScenario {
  return AUTOMOTIVE_SCENARIOS.find((s) => s.id === id) ?? AUTOMOTIVE_SCENARIOS[0];
}

/**
 * Applies an interactive fault injection mutation to a scenario without mutating the baseline.
 */
export function applyFaultInjection(
  baseScenario: AutomotiveScenario,
  activeFaults: Set<FaultInjectionAction>,
): { scenario: AutomotiveScenario; evaluation: BusEvaluationResult } {
  let frames = baseScenario.frames.map((f) => ({ ...f, payload: [...f.payload] }));
  const prevCounters = { ...baseScenario.prevCounters };
  let extraArbitrationWaitUs = baseScenario.extraArbitrationWaitUs ?? 0;
  let actuatorRampUs = baseScenario.actuatorRampUs;

  if (activeFaults.has('flood_infotainment_0x050')) {
    const floodIds = [0x050, 0x051, 0x052, 0x053];
    for (let i = 0; i < floodIds.length; i++) {
      const id = floodIds[i];
      if (!frames.some((f) => f.id === id)) {
        const counter = 15 + i;
        prevCounters[id] = counter - 1;
        frames.push(
          makeVerifiedFrame({
            id,
            name: `IVI_FLOOD_BURST_${i + 1}`,
            sourceNode: 'ivi_gateway_injected',
            protocol: 'CAN_FD',
            asil: 'QM',
            periodMs: 1,
            dlcBytes: 64,
            qnxPriority: 18,
            aliveCounter: counter,
            dataId: 0x6b10 + i,
            payload: [0xaa, 0xbb, 0xcc, 0xdd, i + 1, 0x10, 0x20, 0x30],
            timestampUs: 35 + i * 25,
          }),
        );
      }
    }
    extraArbitrationWaitUs = Math.max(extraArbitrationWaitUs, 2450);
  }

  if (activeFaults.has('drop_alive_counter')) {
    frames = frames.map((f) => {
      if (f.id === 0x080 || f.id === 0x110) {
        const skippedCounter = (f.aliveCounter + 4) & 0xff;
        return makeVerifiedFrame({
          ...f,
          aliveCounter: skippedCounter,
        });
      }
      return f;
    });
  }

  if (activeFaults.has('corrupt_e2e_crc')) {
    frames = frames.map((f) => {
      if (f.id === 0x080) {
        return {
          ...f,
          crc16: (f.crc16 ^ 0x00ff) & 0xffff,
        };
      }
      return f;
    });
  }

  if (activeFaults.has('trigger_aeb_0x010')) {
    if (!frames.some((f) => f.id === 0x010)) {
      prevCounters[0x010] = 255;
      frames.unshift(
        makeVerifiedFrame({
          id: 0x010,
          name: 'AEB_EMERGENCY_PREEMPT',
          sourceNode: 'qnx_aeb_supervisor',
          protocol: 'CAN_FD',
          asil: 'ASIL-D',
          periodMs: 5,
          dlcBytes: 16,
          qnxPriority: 63,
          aliveCounter: 0,
          dataId: 0x5a00,
          payload: [0xff, 0x94, 0x0e, 0x01, 0x00, 0xff, 0x12, 0x80],
          timestampUs: 50,
          aebTrigger: true,
        }),
      );
    }
    actuatorRampUs = 4100;
  }

  const scenario: AutomotiveScenario = {
    ...baseScenario,
    frames,
    prevCounters,
    extraArbitrationWaitUs,
    actuatorRampUs,
  };

  const evaluation = evaluateBusEnvelope(scenario.frames, {
    prevCounters: scenario.prevCounters,
    extraArbitrationWaitUs: scenario.extraArbitrationWaitUs,
    actuatorRampUs: scenario.actuatorRampUs,
  });

  return { scenario, evaluation };
}

export function exportAsilAuditJson(
  scenario: AutomotiveScenario,
  evaluation: BusEvaluationResult,
): string {
  return JSON.stringify(
    {
      tool: 'QnxDriveBus ASIL-D Verifier',
      standard: 'ISO 26262 ASIL-D / AUTOSAR E2E Profile 5 / QNX SDP 8.0',
      exportedAtIso: new Date().toISOString(),
      scenario: {
        id: scenario.id,
        title: scenario.title,
        vehicleSpeedKph: scenario.vehicleSpeedKph,
        targetObstacleDistM: scenario.targetObstacleDistM,
        qnxNodeConfig: scenario.qnxNodeConfig,
      },
      envelopeState: evaluation.envelopeState,
      summaryReason: evaluation.summaryReason,
      rmsUtilization: evaluation.rms,
      aebLatency: evaluation.aebLatency,
      faultCounts: {
        crcFailureCount: evaluation.crcFailureCount,
        aliveGapCount: evaluation.aliveGapCount,
        blockedSafetyFrames: evaluation.blockedSafetyFrames,
      },
      safeStopDecelMps2: evaluation.safeStopDecelMps2,
      arbitratedFrames: evaluation.arbitratedOrder,
    },
    null,
    2,
  );
}

export function exportAsilAuditMarkdown(
  scenario: AutomotiveScenario,
  evaluation: BusEvaluationResult,
): string {
  const rows = evaluation.arbitratedOrder
    .map(
      (f) =>
        `| ${f.arbitrationSlot} | ${f.idHex} | ${f.name} | ${f.asil} | ${f.wireTimeUs.toFixed(1)} us | 0x${f.expectedCrc16.toString(16).toUpperCase().padStart(4, '0')} / 0x${f.receivedCrc16.toString(16).toUpperCase().padStart(4, '0')} | ${f.aliveCounter} (${f.aliveCheck.valid ? 'OK' : 'GAP'}) | ${f.statusLabel} |`,
    )
    .join('\n');

  return `# QnxDriveBus ASIL-D Bus Audit Report

- **Scenario:** ${scenario.title} (\`${scenario.id}\`)
- **QNX Target Config:** \`${scenario.qnxNodeConfig}\`
- **Vehicle Kinematics:** ${scenario.vehicleSpeedKph} km/h, obstacle distance ${scenario.targetObstacleDistM} m
- **Failsafe Envelope State:** **${evaluation.envelopeState}**
- **Safe-Stop Deceleration:** ${evaluation.safeStopDecelMps2.toFixed(1)} m/s^2
- **Summary:** ${evaluation.summaryReason}

## Real-Time RMS & AEB Latency Budget

- **RMS Bus Load:** ${evaluation.rms.totalUtilizationPct}% (Headroom bound: <= ${evaluation.rms.realTimeHeadroomBoundPct}%, Liu-Layland bound: ${evaluation.rms.liuLaylandBoundPct}%)
- **AEB End-to-End Latency:** ${evaluation.aebLatency.totalLatencyMs} ms (ASIL-D budget: <= ${evaluation.aebLatency.targetBudgetMs} ms, Arbitration wait: ${evaluation.aebLatency.arbitrationDelayMs} ms)
- **Fault Counters:** CRC Failures = ${evaluation.crcFailureCount}, Alive Gaps = ${evaluation.aliveGapCount}, Contended Safety Frames = ${evaluation.blockedSafetyFrames}

## Arbitrated CAN-FD & E2E Profile 5 Proof Ledger

| Slot | CAN ID | Frame | ASIL | Wire Time | CRC Expected / Rx | Alive | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
${rows}
`;
}
