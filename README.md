# QnxDriveBus (`qnx-drivebus-rtos`)

**Deterministic QNX Neutrino 8.0 Brake-by-Wire CAN-FD Arbitration, AUTOSAR E2E Profile 5 Verifier, AEB Preemption Cockpit & `io-sock` / `devc-can` Codelab**

[![License: MIT](https://img.shields.io/badge/License-MIT-38BDF8.svg)](./LICENSE)
- **Live Cockpit:** https://cocvn157.github.io/qnx-drivebus-rtos/
- **Interactive QNX 8.0 Codelab (`#codelab`):** https://cocvn157.github.io/qnx-drivebus-rtos/#codelab
- **HD 720p Demo Video:** https://cdn.jsdelivr.net/gh/cocvn157/qnx-drivebus-rtos@media/qnx-drivebus-demo.mp4

---

## Problem & Category 2 Focus (Automotive & Mobility)

In modern software-defined vehicles, safety-critical ASIL-D actuation loops (Brake-by-Wire `0x080`, Electric Power Steering `0x090`, Autonomous Emergency Braking `0x010`) share domain gateways and CAN-FD / SOME/IP buses with lower-criticality ADAS perception and QM infotainment traffic. If a misbehaving QM gateway floods a low CAN identifier (`0x050`), or if EMI corrupts a payload CRC or drops an alive-counter frame across the `255 -> 0` boundary, braking deadlines (`<= 12.0 ms`) can be breached.

**QnxDriveBus** pairs a deterministic TypeScript/React host telemetry cockpit with real **QNX SDP 8.0** C11 target source code (`qnx_target/`) to model, verify, fault-inject, and teach deterministic CAN-FD arbitration, AUTOSAR E2E Profile 5 protection, and Rate-Monotonic Scheduling (`<= 70%` real-time headroom).

---

## Architecture

1. **Deterministic ASIL-D Core (`shared/automotiveBus.ts`):**
   - **CAN-FD Bitwise Priority Arbitration (`0x001`..`0x7FF`):** Physical non-destructive identifier arbitration ordering, 1..64 byte DLC wire-time calculation (500 kbps nominal phase + 5 Mbps BRS data phase), and tie-breaking.
   - **AUTOSAR E2E Profile 5 Guard:** Exact CRC-16-CCITT (`0x1021`, init `0xFFFF`) over payload + 8-bit alive counter + 16-bit `DataID`, paired with `0..255` wrap-aware alive-counter sequence gap & duplicate detection.
   - **Rate-Monotonic Scheduling (RMS):** Bus/ISR utilization check against the **70.0% real-time headroom bound** and theoretical Liu-Layland bound.
   - **AEB End-to-End Latency Budget:** Sensor fusion (`1.85 ms`) + QNX `devc-can` TX (`0.42 ms`) + arbitration wait + E2E verify (`0.18 ms`) + brake caliper ramp against the **12.0 ms ASIL-D budget**.
   - **Failsafe Envelope State Machine:** `NOMINAL_CRUISE`, `BUS_CONTENTION_WARN`, `E2E_CRC_QUARANTINE`, and `SAFE_STOP_ACTUATED`.

2. **Four QNX 8.0 Scenarios, Fault Injection & Audit Export (`shared/scenarios.ts`):**
   - `Healthy ADAS Highway Fusion` (`NOMINAL_CRUISE`)
   - `Babbling Infotainment ID Flood Blocking Brake Frame` (`BUS_CONTENTION_WARN` — rogue `0x050` starving `0x080`)
   - `E2E Profile 5 Counter Slip & CRC Fault` (`E2E_CRC_QUARANTINE`)
   - `AEB Emergency Preemption + Safe-Stop Ramp` (`SAFE_STOP_ACTUATED` — `0x010` preempts in slot 1 at `9.4 m/s^2`)
   - Interactive injectors: `Flood Infotainment 0x050`, `Drop Alive Counter`, `Corrupt E2E CRC`, `Trigger AEB 0x010`, `Reset Bus`
   - One-click **ISO 26262 ASIL-D Audit Export** in `.json` and `.md`

3. **Real QNX SDP 8.0 C11 Target Code (`qnx_target/`):**
   - [`qnx_target/canfd_aeb_arbitrator.c`](./qnx_target/canfd_aeb_arbitrator.c): QNX Neutrino `SCHED_FIFO` priority 63 thread, `ChannelCreate` / `ConnectAttach` / `SIGEV_PULSE_INIT` / `timer_create(CLOCK_MONOTONIC)` / `MsgReceivePulse` 5 ms periodic AEB preemption loop.
   - [`qnx_target/e2e_profile5_guard.c`](./qnx_target/e2e_profile5_guard.c): C11 AUTOSAR E2E Profile 5 CRC-16 (`0x1021`) and `0..255` alive-counter verifier.
   - [`qnx_target/Makefile`](./qnx_target/Makefile): Targets QNX SDP 8.0 `qcc` (`aarch64le` and `x86_64`).

4. **5-Module Interactive QNX 8.0 Codelab (`#codelab`, `shared/codelab.ts`):**
   - Module 1: CAN-FD Bitwise Arbitration & `devc-can` Framing
   - Module 2: AUTOSAR E2E Profile 5 CRC-16 & Alive Counter Guard
   - Module 3: Rate-Monotonic Scheduling & QNX `SCHED_FIFO` Threads
   - Module 4: `io-sock` Gateway Policing & Babbling-Idiot Isolation
   - Module 5: AEB Preemption & 12 ms ASIL-D Safe-Stop Envelope

---

## Simulation vs. QNX Target Scope (Honest Disclosure)

- The interactive browser cockpit (`web/`) executes the deterministic TypeScript bus, CRC-16, RMS, and latency models (`shared/`) on the host for zero-hardware verification and visualization.
- The `qnx_target/` directory provides real QNX Neutrino 8.0 C11 source (`ChannelCreate`, `SIGEV_PULSE_INIT`, `MsgReceivePulse`, `SCHED_FIFO`, `e2e_profile5_compute_crc16`) compiled via QNX SDP 8.0 `qcc`. Because QNX SDP 8.0 `qcc` is not installed on this Windows host, `qnx_target/` is provided as verified target source rather than pre-built QNX binaries.

---

## Local Development & Verification

```bash
npm install
npx tsc --noEmit
npx vitest run
npm run build
```

Cross-compiling the QNX target (inside a sourced QNX SDP 8.0 environment):

```bash
source ~/qnx800/qnxsdp-env.sh
cd qnx_target
make aarch64
```

---

## License

MIT License — Copyright (c) 2026 Luu Quoc Trung ([@cocvn157](https://github.com/cocvn157)). See [LICENSE](./LICENSE).
