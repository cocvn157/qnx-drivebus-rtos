import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Cpu,
  Download,
  FileCode2,
  Gauge,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { FailsafeEnvelopeState } from '@shared/automotiveBus';
import {
  AUTOMOTIVE_SCENARIOS,
  applyFaultInjection,
  exportAsilAuditJson,
  exportAsilAuditMarkdown,
  getScenarioById,
  type FaultInjectionAction,
  type ScenarioId,
} from '@shared/scenarios';
import { ArbitrationSvg } from './components/ArbitrationSvg';
import { CodelabView } from './components/CodelabView';

type AppView = 'cockpit' | 'codelab';

const ENVELOPE_META: Record<
  FailsafeEnvelopeState,
  { label: string; dotColor: string; textColor: string; desc: string }
> = {
  NOMINAL_CRUISE: {
    label: 'Nominal Cruise',
    dotColor: '#22C55E',
    textColor: '#22C55E',
    desc: 'All ASIL-D frames verified within 70% RMS headroom',
  },
  BUS_CONTENTION_WARN: {
    label: 'Bus Contention Warn',
    dotColor: '#F59E0B',
    textColor: '#F59E0B',
    desc: 'QM traffic or load exceeding 70% headroom bound',
  },
  E2E_CRC_QUARANTINE: {
    label: 'E2E CRC Quarantine',
    dotColor: '#F43F5E',
    textColor: '#F43F5E',
    desc: 'CRC-16 or alive-counter fault quarantined',
  },
  SAFE_STOP_ACTUATED: {
    label: 'Safe-Stop Actuated',
    dotColor: '#38BDF8',
    textColor: '#38BDF8',
    desc: '0x010 AEB emergency preemption active',
  },
};

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function getInitialView(): AppView {
  if (typeof window !== 'undefined' && window.location.hash === '#codelab') {
    return 'codelab';
  }
  return 'cockpit';
}

export default function App() {
  const [view, setView] = useState<AppView>(getInitialView);
  const [scenarioId, setScenarioId] = useState<ScenarioId>('healthy-adas-fusion');
  const [activeFaults, setActiveFaults] = useState<Set<FaultInjectionAction>>(
    () => new Set(),
  );
  const [selectedFrameId, setSelectedFrameId] = useState<number | null>(0x080);

  useEffect(() => {
    const syncHash = () => {
      setView(window.location.hash === '#codelab' ? 'codelab' : 'cockpit');
    };
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const navigateView = (next: AppView) => {
    setView(next);
    if (next === 'codelab') {
      window.history.replaceState(null, '', '#codelab');
    } else {
      window.history.replaceState(null, '', '#');
    }
  };

  const baseScenario = useMemo(() => getScenarioById(scenarioId), [scenarioId]);

  const { scenario, evaluation } = useMemo(
    () => applyFaultInjection(baseScenario, activeFaults),
    [baseScenario, activeFaults],
  );

  const selectedProof = useMemo(() => {
    return (
      evaluation.arbitratedOrder.find((f) => f.id === selectedFrameId) ??
      evaluation.arbitratedOrder[0] ??
      null
    );
  }, [evaluation.arbitratedOrder, selectedFrameId]);

  const selectedRawFrame = useMemo(() => {
    if (!selectedProof) return null;
    return scenario.frames.find((f) => f.id === selectedProof.id) ?? null;
  }, [scenario.frames, selectedProof]);

  const handleSelectScenario = (id: ScenarioId) => {
    setScenarioId(id);
    setActiveFaults(new Set());
    const nextBase = getScenarioById(id);
    setSelectedFrameId(nextBase.frames[0]?.id ?? null);
  };

  const toggleFault = (fault: FaultInjectionAction) => {
    if (fault === 'reset_bus') {
      setActiveFaults(new Set());
      return;
    }
    setActiveFaults((prev) => {
      const next = new Set(prev);
      if (next.has(fault)) {
        next.delete(fault);
      } else {
        next.add(fault);
      }
      return next;
    });
  };

  const envMeta = ENVELOPE_META[evaluation.envelopeState];
  const signatureFrameBadge = evaluation.activeAebTriggered
    ? '0x010 · AEB_ACTUATE'
    : selectedProof
      ? `${selectedProof.idHex} · ${selectedProof.name}`
      : '0x080 · BRAKE_CMD';

  return (
    <div className="min-h-screen bg-[#14171A] text-[#F4F6F8] flex flex-col">
      {/* Quiet anodized top bar */}
      <header className="border-b border-[rgba(244,246,248,0.08)] bg-[#14171A] sticky top-0 z-20">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <svg
              width="24"
              height="24"
              viewBox="0 0 32 32"
              className="shrink-0"
              aria-hidden="true"
            >
              <rect
                x="2"
                y="2"
                width="28"
                height="28"
                rx="6"
                fill="#1C2126"
                stroke="rgba(244,246,248,0.14)"
                strokeWidth="1.5"
              />
              <path
                d="M6 20h5l3-8 4 8 3-4h5"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-semibold text-base tracking-tight text-[#F4F6F8] truncate">
                QnxDriveBus
              </span>
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-mono text-[#9BA6B2] bg-[#1C2126] border border-[rgba(244,246,248,0.08)] px-2.5 py-1 rounded-md">
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: envMeta.dotColor }}
                />
                {signatureFrameBadge}
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateView('cockpit')}
              className={`inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                view === 'cockpit'
                  ? 'bg-[#262D34] text-[#F4F6F8] border-[rgba(56,189,248,0.4)]'
                  : 'bg-transparent text-[#9BA6B2] border-transparent hover:text-[#F4F6F8] hover:bg-[#1C2126]'
              }`}
            >
              <Activity className="w-4 h-4 text-[#9BA6B2]" strokeWidth={1.5} />
              <span>Cockpit</span>
            </button>
            <button
              type="button"
              onClick={() => navigateView('codelab')}
              className={`inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                view === 'codelab'
                  ? 'bg-[#262D34] text-[#F4F6F8] border-[rgba(56,189,248,0.4)]'
                  : 'bg-transparent text-[#9BA6B2] border-transparent hover:text-[#F4F6F8] hover:bg-[#1C2126]'
              }`}
            >
              <BookOpen className="w-4 h-4 text-[#9BA6B2]" strokeWidth={1.5} />
              <span>Codelab</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-2 ml-1 border-l border-[rgba(244,246,248,0.08)]">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `qnx-drivebus-audit-${scenario.id}.json`,
                    exportAsilAuditJson(scenario, evaluation),
                    'application/json',
                  )
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9BA6B2] hover:text-[#F4F6F8] bg-[#1C2126] hover:bg-[#262D34] border border-[rgba(244,246,248,0.08)] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={1.5} />
                <span>Audit JSON</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `qnx-drivebus-audit-${scenario.id}.md`,
                    exportAsilAuditMarkdown(scenario, evaluation),
                    'text/markdown',
                  )
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9BA6B2] hover:text-[#F4F6F8] bg-[#1C2126] hover:bg-[#262D34] border border-[rgba(244,246,248,0.08)] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" strokeWidth={1.5} />
                <span>Audit MD</span>
              </button>
            </div>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {view === 'codelab' ? (
          <CodelabView onBackToCockpit={() => navigateView('cockpit')} />
        ) : (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
            {/* Title + Scenario & Fault Injection Control Bar */}
            <section className="flex flex-col gap-4">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <h1 className="text-xl font-semibold text-[#F4F6F8] tracking-tight">
                    Brake-by-Wire CAN-FD Arbitration &amp; E2E Profile 5 Verifier
                  </h1>
                  <p className="text-sm text-[#9BA6B2] mt-1 max-w-3xl">
                    {scenario.description}
                  </p>
                </div>
                <div className="text-xs font-mono text-[#6B7684] bg-[#1C2126] border border-[rgba(244,246,248,0.08)] px-3 py-2 rounded-lg shrink-0">
                  Target: {scenario.qnxNodeConfig}
                </div>
              </div>

              {/* Scenarios & Fault Injectors */}
              <div className="bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#6B7684] mr-1">
                    Scenario
                  </span>
                  {AUTOMOTIVE_SCENARIOS.map((item) => {
                    const isActive = item.id === scenarioId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectScenario(item.id)}
                        className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#262D34] text-[#F4F6F8] border-[rgba(56,189,248,0.45)]'
                            : 'bg-[#14171A] text-[#9BA6B2] border-[rgba(244,246,248,0.08)] hover:text-[#F4F6F8]'
                        }`}
                      >
                        {item.shortLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 xl:pt-0 border-t xl:border-t-0 border-[rgba(244,246,248,0.08)]">
                  <span className="text-xs font-medium text-[#6B7684] mr-1">
                    Fault injection
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleFault('flood_infotainment_0x050')}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                      activeFaults.has('flood_infotainment_0x050')
                        ? 'bg-[#262D34] text-[#F59E0B] border-[#F59E0B]/50'
                        : 'bg-[#14171A] text-[#9BA6B2] border-[rgba(244,246,248,0.08)] hover:text-[#F4F6F8]'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4" strokeWidth={1.5} />
                    <span>Flood Infotainment 0x050</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFault('drop_alive_counter')}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                      activeFaults.has('drop_alive_counter')
                        ? 'bg-[#262D34] text-[#F43F5E] border-[#F43F5E]/50'
                        : 'bg-[#14171A] text-[#9BA6B2] border-[rgba(244,246,248,0.08)] hover:text-[#F4F6F8]'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4" strokeWidth={1.5} />
                    <span>Drop Alive Counter</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFault('corrupt_e2e_crc')}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                      activeFaults.has('corrupt_e2e_crc')
                        ? 'bg-[#262D34] text-[#F43F5E] border-[#F43F5E]/50'
                        : 'bg-[#14171A] text-[#9BA6B2] border-[rgba(244,246,248,0.08)] hover:text-[#F4F6F8]'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4" strokeWidth={1.5} />
                    <span>Corrupt E2E CRC</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFault('trigger_aeb_0x010')}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                      activeFaults.has('trigger_aeb_0x010')
                        ? 'bg-[#262D34] text-[#38BDF8] border-[#38BDF8]/50'
                        : 'bg-[#14171A] text-[#9BA6B2] border-[rgba(244,246,248,0.08)] hover:text-[#F4F6F8]'
                    }`}
                  >
                    <Zap className="w-4 h-4" strokeWidth={1.5} />
                    <span>Trigger AEB 0x010</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFault('reset_bus')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border bg-[#14171A] text-[#9BA6B2] border-[rgba(244,246,248,0.08)] hover:text-[#F4F6F8] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
                    <span>Reset Bus</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 4 Quiet Instrument Stat Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-[#9BA6B2]">
                  <span>Failsafe envelope</span>
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: envMeta.dotColor }}
                  />
                </div>
                <div
                  className="text-lg font-semibold font-mono mt-2 tracking-tight"
                  style={{ color: envMeta.textColor }}
                >
                  {evaluation.envelopeState}
                </div>
                <div className="text-xs text-[#6B7684] mt-1 tabular-nums">
                  Safe-stop decel {evaluation.safeStopDecelMps2.toFixed(1)} m/s^2
                </div>
              </div>

              <div className="bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-[#9BA6B2]">
                  <span>RMS bus utilization</span>
                  <Gauge className="w-4 h-4 text-[#6B7684]" strokeWidth={1.5} />
                </div>
                <div className="text-2xl font-semibold font-mono tabular-nums mt-2 text-[#F4F6F8]">
                  {evaluation.rms.totalUtilizationPct.toFixed(1)}%
                </div>
                <div className="text-xs text-[#6B7684] mt-1 tabular-nums">
                  {evaluation.rms.withinHeadroom
                    ? `Within ${evaluation.rms.realTimeHeadroomBoundPct.toFixed(0)}% RT headroom`
                    : `Exceeds ${evaluation.rms.realTimeHeadroomBoundPct.toFixed(0)}% RT headroom`}
                </div>
              </div>

              <div className="bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-[#9BA6B2]">
                  <span>AEB actuation latency</span>
                  <Cpu className="w-4 h-4 text-[#6B7684]" strokeWidth={1.5} />
                </div>
                <div
                  className={`text-2xl font-semibold font-mono tabular-nums mt-2 ${
                    evaluation.aebLatency.withinAsilDBudget
                      ? 'text-[#38BDF8]'
                      : 'text-[#F43F5E]'
                  }`}
                >
                  {evaluation.aebLatency.totalLatencyMs.toFixed(2)} ms
                </div>
                <div className="text-xs text-[#6B7684] mt-1 tabular-nums">
                  ASIL-D budget {evaluation.aebLatency.targetBudgetMs.toFixed(1)} ms · Arb{' '}
                  {evaluation.aebLatency.arbitrationDelayMs.toFixed(2)} ms
                </div>
              </div>

              <div className="bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-[#9BA6B2]">
                  <span>E2E Profile 5 integrity</span>
                  <ShieldCheck className="w-4 h-4 text-[#6B7684]" strokeWidth={1.5} />
                </div>
                <div className="text-2xl font-semibold font-mono tabular-nums mt-2 text-[#F4F6F8]">
                  {evaluation.crcFailureCount + evaluation.aliveGapCount} faults
                </div>
                <div className="text-xs text-[#6B7684] mt-1 tabular-nums">
                  {evaluation.crcFailureCount} CRC-16 · {evaluation.aliveGapCount} counter gap ·{' '}
                  {evaluation.blockedSafetyFrames} contended
                </div>
              </div>
            </section>

            {/* Focal Point 1: Asymmetric 8 + 4 Grid (Arbitration SVG + ASIL-D Latency Budget) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-medium text-[#F4F6F8]">
                      CAN-FD Arbitration Slot Matrix &amp; Preemption Waterfall
                    </h2>
                    <p className="text-xs text-[#9BA6B2] mt-0.5">
                      Physical bitwise arbitration order (0x001..0x7FF). Click any slot row to inspect its E2E Profile 5 payload and CRC.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-[#9BA6B2] shrink-0">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                      AEB
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                      Pass
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                      Contended
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />
                      Quarantined
                    </span>
                  </div>
                </div>

                <ArbitrationSvg
                  evaluation={evaluation}
                  selectedFrameId={selectedProof?.id ?? null}
                  onSelectFrame={(id) => setSelectedFrameId(id)}
                />
              </div>

              <div className="lg:col-span-4 bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-base font-medium text-[#F4F6F8]">
                    ASIL-D Latency Budget Matrix
                  </h2>
                  <p className="text-xs text-[#9BA6B2] mt-0.5">
                    {scenario.vehicleSpeedKph} km/h cruise · obstacle at {scenario.targetObstacleDistM} m
                  </p>
                </div>

                <div className="bg-[#14171A] border border-[rgba(244,246,248,0.08)] rounded-lg p-3.5 text-xs text-[#9BA6B2] leading-relaxed">
                  {evaluation.summaryReason}
                </div>

                <div className="space-y-2.5">
                  {[
                    {
                      stage: 'ADAS sensor fusion',
                      us: evaluation.aebLatency.sensorFusionUs,
                    },
                    {
                      stage: 'QNX devc-can TX queue',
                      us: evaluation.aebLatency.devcCanTxUs,
                    },
                    {
                      stage: 'CAN-FD arbitration wait',
                      us: evaluation.aebLatency.arbitrationWaitUs,
                    },
                    {
                      stage: 'E2E Profile 5 CRC-16 verify',
                      us: evaluation.aebLatency.e2eVerifyUs,
                    },
                    {
                      stage: 'Brake caliper ramp',
                      us: evaluation.aebLatency.actuatorRampUs,
                    },
                  ].map((row) => {
                    const pct = Math.min(
                      100,
                      (row.us / (evaluation.aebLatency.targetBudgetMs * 1000)) * 100,
                    );
                    return (
                      <div key={row.stage} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#9BA6B2]">{row.stage}</span>
                          <span className="font-mono tabular-nums text-[#F4F6F8]">
                            {(row.us / 1000).toFixed(2)} ms
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#262D34] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#38BDF8] rounded-full"
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-[rgba(244,246,248,0.08)] flex items-center justify-between text-xs">
                  <span className="text-[#9BA6B2]">Total sensor-to-caliper</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      evaluation.aebLatency.withinAsilDBudget
                        ? 'text-[#22C55E]'
                        : 'text-[#F43F5E]'
                    }`}
                  >
                    {evaluation.aebLatency.totalLatencyMs.toFixed(2)} /{' '}
                    {evaluation.aebLatency.targetBudgetMs.toFixed(1)} ms
                  </span>
                </div>
              </div>
            </section>

            {/* Focal Point 2: Frame-by-Frame E2E Proof Ledger + Inspector */}
            <section className="bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[rgba(244,246,248,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium text-[#F4F6F8]">
                    Frame-by-Frame AUTOSAR E2E Profile 5 Proof Ledger
                  </h2>
                  <p className="text-xs text-[#9BA6B2] mt-0.5">
                    CRC-16-CCITT (0x1021) verification and 8-bit alive-counter sequence guard (0..255 wraparound).
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#9BA6B2]">
                  {evaluation.arbitratedOrder.length} arbitrated frames · Liu-Layland bound{' '}
                  {evaluation.rms.liuLaylandBoundPct.toFixed(1)}%
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[rgba(244,246,248,0.08)] text-xs text-[#6B7684] bg-[#14171A]/50">
                      <th className="py-2.5 px-4 font-medium">Slot</th>
                      <th className="py-2.5 px-4 font-medium">CAN ID</th>
                      <th className="py-2.5 px-4 font-medium">Frame &amp; Node</th>
                      <th className="py-2.5 px-4 font-medium">ASIL</th>
                      <th className="py-2.5 px-4 font-medium text-right">Wire Time</th>
                      <th className="py-2.5 px-4 font-medium text-right">CRC-16 Exp / Rx</th>
                      <th className="py-2.5 px-4 font-medium text-right">Alive (0..255)</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(244,246,248,0.06)] text-xs">
                    {evaluation.arbitratedOrder.map((frame) => {
                      const isSelected = selectedProof?.id === frame.id;
                      const expectedHex = `0x${frame.expectedCrc16
                        .toString(16)
                        .toUpperCase()
                        .padStart(4, '0')}`;
                      const rxHex = `0x${frame.receivedCrc16
                        .toString(16)
                        .toUpperCase()
                        .padStart(4, '0')}`;

                      const statusBadgeColor =
                        frame.statusLabel === 'PASS'
                          ? 'text-[#22C55E]'
                          : frame.statusLabel === 'ACTUATED'
                            ? 'text-[#38BDF8]'
                            : frame.statusLabel === 'CONTENTION'
                              ? 'text-[#F59E0B]'
                              : 'text-[#F43F5E]';

                      return (
                        <tr
                          key={`${frame.id}-${frame.arbitrationSlot}`}
                          onClick={() => setSelectedFrameId(frame.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#262D34]' : 'hover:bg-[#22282E]'
                          }`}
                        >
                          <td className="py-2.5 px-4 font-mono tabular-nums text-[#6B7684]">
                            #{frame.arbitrationSlot}
                          </td>
                          <td className="py-2.5 px-4 font-mono font-medium text-[#F4F6F8]">
                            {frame.idHex}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-[#F4F6F8]">{frame.name}</div>
                            <div className="text-[#6B7684] font-mono">
                              {frame.sourceNode} · {frame.protocol}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[#9BA6B2]">
                            {frame.asil}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#F4F6F8]">
                            {frame.wireTimeUs.toFixed(1)} us
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                            <span
                              className={
                                frame.crcValid ? 'text-[#9BA6B2]' : 'text-[#F43F5E]'
                              }
                            >
                              {expectedHex} / {rxHex}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                            <span
                              className={
                                frame.aliveCheck.valid
                                  ? 'text-[#9BA6B2]'
                                  : 'text-[#F43F5E]'
                              }
                            >
                              {frame.aliveCounter} (d={frame.aliveCheck.delta})
                            </span>
                          </td>
                          <td className={`py-2.5 px-4 font-mono font-medium ${statusBadgeColor}`}>
                            {frame.statusLabel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {selectedProof && selectedRawFrame && (
                <div className="px-5 py-3.5 bg-[#14171A] border-t border-[rgba(244,246,248,0.08)] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3 font-mono">
                    <span className="text-[#38BDF8] font-medium">
                      {selectedProof.idHex} · {selectedProof.name}
                    </span>
                    <span className="text-[#6B7684]">
                      DataID 0x
                      {selectedRawFrame.dataId
                        .toString(16)
                        .toUpperCase()
                        .padStart(4, '0')}
                    </span>
                    <span className="text-[#9BA6B2]">
                      Payload [
                      {selectedRawFrame.payload
                        .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
                        .join(' ')}
                      ]
                    </span>
                  </div>
                  <div className="text-[#9BA6B2] font-mono">
                    {selectedProof.aliveCheck.reason}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
