# QnxDriveBus — Devpost Submission Packet

## Project Name
**QnxDriveBus** (`qnx-drivebus-rtos`)

## Tagline
Deterministic QNX 8.0 CAN-FD Brake-by-Wire Arbitration, AUTOSAR E2E Profile 5 Verifier & `io-sock` / `devc-can` Codelab

## Hackathon Track & Prize Targets
- **Primary Category:** Category 2 — **Automotive & Mobility**
- **Bonus Track:** **Best Codelab** (`#codelab` interactive 5-module tutorial) & **Best QNX Tech** (`qnx_target/` QNX SDP 8.0 `SCHED_FIFO` + `ChannelCreate`/`MsgReceivePulse` + `e2e_profile5_guard.c`)

## Links
- **GitHub Repository:** https://github.com/cocvn157/qnx-drivebus-rtos
- **Live Interactive Cockpit:** https://cocvn157.github.io/qnx-drivebus-rtos/
- **Live QNX 8.0 Codelab (`#codelab`):** https://cocvn157.github.io/qnx-drivebus-rtos/#codelab
- **HD Demo Video (1280x720 H.264):** https://cdn.jsdelivr.net/gh/cocvn157/qnx-drivebus-rtos@media/qnx-drivebus-demo.mp4

---

## Inspiration
Software-defined vehicles converge ADAS perception, brake-by-wire actuation, and infotainment gateways onto shared automotive backbones. Under ISO 26262 ASIL-D, a runaway QM infotainment node flooding low CAN-FD IDs (`0x050`) or an EMI-induced CRC-16 / alive-counter slip on `0x080` brake frames must never silently violate the 12 ms Autonomous Emergency Braking (AEB) deadline. QnxDriveBus makes deterministic CAN-FD arbitration, AUTOSAR E2E Profile 5 integrity, and QNX Neutrino 8.0 real-time scheduling tangible and verifiable.

## What It Does
1. **CAN-FD Arbitration Slot Matrix & Preemption Waterfall:** Models physical `0x001`..`0x7FF` dominant-bit arbitration, 1..64 byte DLC wire air-time (500 kbps arbitration + 5 Mbps BRS data phase), and Rate-Monotonic Scheduling (RMS) against the `70.0%` real-time headroom bound.
2. **AUTOSAR E2E Profile 5 Guard:** Computes and verifies CRC-16-CCITT (`0x1021`, init `0xFFFF`) across payload, 8-bit alive counter (`0..255` wraparound check), and 16-bit `DataID`.
3. **Interactive Fault Injection & Failsafe Envelope:** Injects infotainment ID floods (`0x050`), alive-counter sequence slips, E2E CRC corruption, and `0x010` AEB emergency preemption across four scenarios (`NOMINAL_CRUISE`, `BUS_CONTENTION_WARN`, `E2E_CRC_QUARANTINE`, `SAFE_STOP_ACTUATED`).
4. **ISO 26262 Audit Export:** Exports deterministic `.json` and `.md` verification reports directly from the cockpit.
5. **5-Module QNX Automotive RTOS & `io-sock` / `devc-can` Codelab (`#codelab`):** Interactive curriculum with QNX SDP 8.0 CLI commands, C11 snippets, and verified knowledge checks.
6. **QNX SDP 8.0 C11 Reference Target (`qnx_target/`):** Real QNX Neutrino 8.0 source (`canfd_aeb_arbitrator.c`, `e2e_profile5_guard.c`, `Makefile` for `qcc`).

## How We Built It & Honest Architecture Scope
- **Shared Verification Core (`shared/`):** Strict TypeScript modules (`automotiveBus.ts`, `scenarios.ts`, `codelab.ts`) verified by 44 Vitest unit tests.
- **Host Cockpit UI (`web/`):** React 19 + Tailwind v4 + bundled `@fontsource/ibm-plex-sans` & `@fontsource/ibm-plex-mono` + `lucide-react` in an anodized dark aluminum instrument layout (`#14171A` / `#1C2126` / `#38BDF8`).
- **QNX Target Code (`qnx_target/`):** Real QNX Neutrino 8.0 C11 target implementation (`SCHED_FIFO` prio 63, `ChannelCreate`, `SIGEV_PULSE_INIT`, `timer_create`, `MsgReceivePulse`, `e2e_profile5_verify`) ready for `qcc` compilation. Note: The live web app runs the host TypeScript verifier so judges can test all fault scenarios in any browser without QNX hardware; `qnx_target/` is provided as source code for QNX SDP 8.0 `qcc` cross-compilation.

## Verification Summary
- `npx tsc --noEmit` — 0 TypeScript errors
- `npx vitest run` — 44/44 unit tests passed (0 failed, 0 skipped)
- `npm run build` — Production Vite bundle built cleanly
- Headless Chrome Playwright QA — `CONSOLE_ERR=0`, `PAGE_ERR=0`, `BROKEN_IMG=0`, `MOBILE_OVERFLOW=False`
- Demo recording (`qnx-drivebus-demo.mp4`) — `1280x720` H.264 verified via `ffprobe`
