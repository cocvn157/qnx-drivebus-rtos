export interface CodelabCheckpoint {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface CodelabModule {
  id: string;
  stepNumber: number;
  title: string;
  durationMinutes: number;
  qnxApiFocus: string;
  summary: string;
  concepts: string[];
  qnxCommand: string;
  codeSnippet: string;
  checkpoint: CodelabCheckpoint;
}

export const CODELAB_MODULES: CodelabModule[] = [
  {
    id: 'canfd-arbitration',
    stepNumber: 1,
    title: 'CAN-FD Bitwise Arbitration & devc-can Framing',
    durationMinutes: 8,
    qnxApiFocus: 'devc-can, CAN_MSG, 0x001..0x7FF',
    summary:
      'Learn how physical CAN-FD dominant-bit arbitration enforces strict priority by identifier and why QM infotainment traffic must never be assigned IDs below safety brake frames.',
    concepts: [
      'Standard 11-bit CAN-FD arbitration transmits dominant (0) over recessive (1), so lower hex IDs always win bus access without collision retry.',
      'In QNX SDP 8.0, devc-can exposes /dev/can0/rx0 and /dev/can0/tx0 resource managers with hardware mailbox priority mapping.',
      'Assigning 0x010 to AEB Emergency Preempt and 0x080 to Brake-by-Wire guarantees deterministic wire precedence over 0x110 radar and 0x410 cluster traffic.',
    ],
    qnxCommand: 'devc-can -b 500000 -d 5000000 -m 0x010,0x7ff /dev/can0 &',
    codeSnippet: `/* QNX devc-can CAN-FD TX priority mailbox configuration */
can_msg_t aeb_frame = {
    .mid = 0x010,            /* Highest ASIL-D bus arbitration slot */
    .dat = { 0xFF, 0x94, 0x0E, 0x01, 0x00, 0xFF, 0x12, 0x80 },
    .len = 16,               /* CAN-FD BRS 5 Mbps data phase */
    .ext = { .is_fd = 1, .brs = 1 }
};
devctl(can_tx_fd, CAN_DEVCTL_WRITE_CANMSG_EXT, &aeb_frame, sizeof(aeb_frame), NULL);`,
    checkpoint: {
      question:
        'If an infotainment node transmits CAN-FD ID 0x050 while the brake ECU attempts to transmit 0x080 simultaneously, which frame wins physical bus arbitration?',
      options: [
        '0x080 wins because it carries ASIL-D metadata inside the payload',
        '0x050 wins because lower numeric CAN identifiers hold dominant priority bits',
        'Both frames collide and back off with random exponential delay',
      ],
      correctIndex: 1,
      explanation:
        'CAN arbitration inspects identifier bits before payload metadata. Because 0x050 is numerically lower than 0x080, its dominant zero bits override 0x080 on the physical wire.',
    },
  },
  {
    id: 'e2e-profile-5',
    stepNumber: 2,
    title: 'AUTOSAR E2E Profile 5 CRC-16 & Alive Counter Guard',
    durationMinutes: 10,
    qnxApiFocus: 'CRC-16-CCITT (0x1021), 8-bit Alive Counter, DataID',
    summary:
      'Implement deterministic end-to-end integrity checking in C so bit flips, frozen transmitters, and dropped frames are quarantined before reaching brake actuators.',
    concepts: [
      'AUTOSAR E2E Profile 5 pairs a 16-bit CRC-CCITT (polynomial 0x1021, seed 0xFFFF) with an 8-bit rolling alive counter (0..255) and implicit 16-bit DataID.',
      'Checking delta = (current - prev + 256) & 0xFF handles the 255 -> 0 wrap boundary cleanly while catching delta == 0 (stuck ECU) or delta > 1 (dropped frame).',
      'Any mismatch immediately transitions QnxDriveBus to E2E_CRC_QUARANTINE and arms the redundant braking channel.',
    ],
    qnxCommand: 'qcc -Vgcc_ntoaarch64le -O2 e2e_profile5_guard.c -o e2e_guard',
    codeSnippet: `uint16_t e2e_p5_crc16(const uint8_t *payload, size_t len, uint8_t counter, uint16_t data_id) {
    uint16_t crc = 0xFFFFU;
    for (size_t i = 0; i < len; ++i) crc = crc16_step(crc, payload[i]);
    crc = crc16_step(crc, counter);
    crc = crc16_step(crc, (uint8_t)(data_id & 0xFFU));
    crc = crc16_step(crc, (uint8_t)((data_id >> 8) & 0xFFU));
    return crc;
}`,
    checkpoint: {
      question:
        'When an alive counter transitions from 255 to 0 on the next 10 ms cycle, what is the computed unsigned 8-bit delta?',
      options: [
        'delta = 255 (sequence slip fault)',
        'delta = 1 (valid monotonic wraparound)',
        'delta = 0 (duplicate frame fault)',
      ],
      correctIndex: 1,
      explanation:
        '(0 - 255 + 256) & 0xFF equals 1, proving uninterrupted frame progression across the 8-bit wrap boundary.',
    },
  },
  {
    id: 'rms-sched-fifo',
    stepNumber: 3,
    title: 'Rate-Monotonic Scheduling & QNX SCHED_FIFO Threads',
    durationMinutes: 9,
    qnxApiFocus: 'SCHED_FIFO, ChannelCreate, MsgReceive, 70% Headroom',
    summary:
      'Apply Rate-Monotonic Scheduling bounds (<= 70% utilization) and QNX microkernel fixed-priority scheduling so safety pulse handlers never experience priority inversion.',
    concepts: [
      'Rate-Monotonic Scheduling assigns higher QNX SCHED_FIFO priorities to shorter-period tasks (e.g., 5 ms AEB supervisor at prio 63 > 10 ms brake ECU at prio 60).',
      'Keeping total bus and ISR utilization <= 70% leaves deterministic headroom for sporadic AEB emergency preemption and transient bus error frames.',
      'QNX MsgSend/MsgReceive automatically applies priority inheritance across resource managers, preventing low-priority QM threads from stalling ASIL-D loops.',
    ],
    qnxCommand: 'pidin -P canfd_aeb_arbitrator sched',
    codeSnippet: `struct sched_param sp = { .sched_priority = 63 };
pthread_setschedparam(pthread_self(), SCHED_FIFO, &sp);
int chid = ChannelCreate(_NTO_CHF_DISCONNECT | _NTO_CHF_UNBLOCK);
/* Deterministic 5 ms AEB pulse loop without heap allocation */
while (running) {
    int rcvid = MsgReceivePulse(chid, &pulse, sizeof(pulse), NULL);
    if (rcvid == 0 && pulse.code == AEB_TIMER_PULSE) process_aeb_slot();
}`,
    checkpoint: {
      question:
        'Why does QnxDriveBus enforce a 70% RMS utilization ceiling even when the theoretical Liu-Layland bound for 2 tasks is 82.8%?',
      options: [
        'To reserve deterministic headroom for aperiodic AEB preemption, CAN-FD error frames, and ISR jitter',
        'Because QNX Neutrino disables SCHED_FIFO above 70% CPU load',
        'Because CAN-FD hardware drops every third frame above 70% load',
      ],
      correctIndex: 0,
      explanation:
        'Automotive ASIL-D architectures retain >= 30% headroom to absorb aperiodic emergency AEB bursts, clock drift, and controller error recovery without missing hard deadlines.',
    },
  },
  {
    id: 'iosock-babbling-isolation',
    stepNumber: 4,
    title: 'io-sock Gateway Policing & Babbling-Idiot Isolation',
    durationMinutes: 8,
    qnxApiFocus: 'io-sock, CAN acceptance masks, SOME/IP ingress rate limit',
    summary:
      'Diagnose a babbling QM infotainment gateway flooding 0x050 and enforce hardware acceptance masks plus io-sock ingress policing.',
    concepts: [
      'A compromised or crashing IVI node flooding 0x050 every 1 ms saturates CAN-FD bandwidth and delays lower-priority 0x080 brake commands.',
      'QNX separates QM infotainment domains in a distinct partition and enforces CAN-FD hardware acceptance filters plus io-sock SOME/IP token-bucket policing at the gateway.',
      'Once 0x050 is isolated or re-mapped above 0x400 with rate limits, RMS bus load drops back below 70% and brake frame latency recovers immediately.',
    ],
    qnxCommand: 'io-sock -m can_gateway -o rx_filter=0x010:0x0ff,qm_cap_hz=10',
    codeSnippet: `/* Hardware acceptance filter + QM ingress token bucket */
if (frame.asil == ASIL_QM && frame.mid < 0x300U) {
    quarantine_gateway_port(frame.source_port, "QM ID violation below 0x300");
    return E2E_QUARANTINE_DROP;
}`,
    checkpoint: {
      question:
        'What is the primary architectural fix to prevent an infotainment ECU from ever starving an ASIL-D brake command on the same physical CAN-FD segment?',
      options: [
        'Assign QM frames higher hex IDs (>= 0x400) AND enforce gateway hardware TX/RX ID masks + rate limiting',
        'Increase the infotainment frame DLC from 8 bytes to 64 bytes',
        'Disable E2E CRC checking on brake commands to save CPU cycles',
      ],
      correctIndex: 0,
      explanation:
        'Combining higher numeric IDs (>= 0x400) with hardware gateway ID masks and rate policing guarantees QM nodes cannot win arbitration against 0x010..0x0FF safety frames.',
    },
  },
  {
    id: 'aeb-latency-budget',
    stepNumber: 5,
    title: 'AEB Preemption & 12 ms ASIL-D Safe-Stop Envelope',
    durationMinutes: 10,
    qnxApiFocus: 'End-to-End Latency Budget, SAFE_STOP_ACTUATED, Audit Export',
    summary:
      'Verify the complete sensor-to-caliper actuation budget under 12.0 ms and export ISO 26262 audit logs in JSON and Markdown.',
    concepts: [
      'The ASIL-D AEB latency budget sums sensor fusion (1.85 ms), devc-can TX queue (0.42 ms), bus arbitration wait, E2E verification (0.18 ms), and caliper ramp (4.10 ms).',
      'Under nominal preemption, 0x010 AEB_EMERGENCY_PREEMPT captures slot 1 with < 0.1 ms arbitration wait, achieving ~6.55 ms total actuation latency.',
      'QnxDriveBus exports deterministic JSON and Markdown audit artifacts for CI/CD HIL regression gates and ISO 26262 safety case evidence.',
    ],
    qnxCommand: './canfd_aeb_arbitrator --verify-budget-ms=12.0 --export-audit',
    codeSnippet: `double total_ms = (sensor_us + devc_tx_us + arb_wait_us + e2e_us + ramp_us) / 1000.0;
if (total_ms > 12.0 || !e2e_ok) {
    actuate_failsafe_stop(9.4 /* m/s^2 */);
    return ENVELOPE_SAFE_STOP_ACTUATED;
}`,
    checkpoint: {
      question:
        'During an active AEB emergency with valid E2E Profile 5 integrity and no bus flood, which envelope state should QnxDriveBus report?',
      options: [
        'BUS_CONTENTION_WARN',
        'E2E_CRC_QUARANTINE',
        'SAFE_STOP_ACTUATED',
      ],
      correctIndex: 2,
      explanation:
        'When 0x010 AEB_EMERGENCY_PREEMPT passes CRC-16 and alive-counter verification and wins slot-1 arbitration, the failsafe envelope transitions to SAFE_STOP_ACTUATED at 9.4 m/s^2 deceleration.',
    },
  },
];

export function verifyCodelabAnswer(moduleId: string, selectedIndex: number): boolean {
  const mod = CODELAB_MODULES.find((m) => m.id === moduleId);
  if (!mod) return false;
  return mod.checkpoint.correctIndex === selectedIndex;
}
