import { useState } from 'react';
import { BookOpen, CheckCircle2, Terminal, AlertCircle } from 'lucide-react';
import { CODELAB_MODULES, verifyCodelabAnswer } from '@shared/codelab';

interface CodelabViewProps {
  onBackToCockpit: () => void;
}

export function CodelabView({ onBackToCockpit }: CodelabViewProps) {
  const [activeId, setActiveId] = useState<string>(CODELAB_MODULES[0].id);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const activeModule =
    CODELAB_MODULES.find((m) => m.id === activeId) ?? CODELAB_MODULES[0];

  const completedCount = CODELAB_MODULES.filter(
    (m) => answers[m.id] !== undefined && verifyCodelabAnswer(m.id, answers[m.id]),
  ).length;

  const selectedOption = answers[activeModule.id];
  const hasAnswered = selectedOption !== undefined;
  const isCorrect =
    hasAnswered && verifyCodelabAnswer(activeModule.id, selectedOption);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-[rgba(244,246,248,0.08)]">
        <div>
          <h1 className="text-xl font-semibold text-[#F4F6F8] tracking-tight">
            QNX Automotive RTOS &amp; io-sock / devc-can Codelab
          </h1>
          <p className="text-sm text-[#9BA6B2] mt-1">
            Five hands-on modules linking CAN-FD arbitration, AUTOSAR E2E Profile 5 CRC-16, and QNX Neutrino 8.0 SCHED_FIFO deterministic preemption.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-[#9BA6B2] bg-[#1C2126] border border-[rgba(244,246,248,0.08)] px-3 py-1.5 rounded-lg">
            Completed {completedCount} / {CODELAB_MODULES.length}
          </span>
          <button
            type="button"
            onClick={onBackToCockpit}
            className="text-sm font-medium bg-[#262D34] hover:bg-[#2F3740] text-[#F4F6F8] border border-[rgba(244,246,248,0.1)] px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            Back to Cockpit
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Module rail */}
        <aside className="lg:col-span-4 space-y-2">
          {CODELAB_MODULES.map((mod) => {
            const modAnswered = answers[mod.id] !== undefined;
            const modPassed =
              modAnswered && verifyCodelabAnswer(mod.id, answers[mod.id]);
            const isActive = mod.id === activeModule.id;

            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setActiveId(mod.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#262D34] border-[rgba(56,189,248,0.45)]'
                    : 'bg-[#1C2126] border-[rgba(244,246,248,0.08)] hover:bg-[#22282E]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[#38BDF8] tabular-nums">
                    Module {mod.stepNumber} · {mod.durationMinutes} min
                  </span>
                  {modPassed ? (
                    <CheckCircle2 className="w-4 h-4 text-[#22C55E]" strokeWidth={1.5} />
                  ) : (
                    <BookOpen className="w-4 h-4 text-[#6B7684]" strokeWidth={1.5} />
                  )}
                </div>
                <div className="text-sm font-medium text-[#F4F6F8] mt-1.5">
                  {mod.title}
                </div>
                <div className="text-xs font-mono text-[#6B7684] mt-1">
                  {mod.qnxApiFocus}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Active module content */}
        <section className="lg:col-span-8 bg-[#1C2126] border border-[rgba(244,246,248,0.08)] rounded-xl p-5 sm:p-6 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#9BA6B2]">
              <span className="text-[#38BDF8]">Module {activeModule.stepNumber}</span>
              <span>·</span>
              <span>{activeModule.qnxApiFocus}</span>
              <span>·</span>
              <span>{activeModule.durationMinutes} min</span>
            </div>
            <h2 className="text-lg font-semibold text-[#F4F6F8] mt-2">
              {activeModule.title}
            </h2>
            <p className="text-sm text-[#9BA6B2] mt-2 leading-relaxed">
              {activeModule.summary}
            </p>
          </div>

          {/* Core concepts */}
          <div className="bg-[#14171A] border border-[rgba(244,246,248,0.08)] rounded-lg p-4 space-y-2.5">
            <h3 className="text-sm font-medium text-[#F4F6F8]">
              Architecture checkpoints
            </h3>
            <ul className="space-y-2">
              {activeModule.concepts.map((concept, idx) => (
                <li key={idx} className="text-sm text-[#9BA6B2] flex items-start gap-2.5">
                  <span className="font-mono text-xs text-[#38BDF8] mt-0.5 tabular-nums">
                    0{idx + 1}
                  </span>
                  <span>{concept}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* QNX Target CLI & Code */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-[#F4F6F8]">
              <Terminal className="w-4 h-4 text-[#9BA6B2]" strokeWidth={1.5} />
              <span>QNX SDP 8.0 target command &amp; C11 reference</span>
            </div>
            <div className="bg-[#14171A] border border-[rgba(244,246,248,0.08)] rounded-lg px-3.5 py-2.5 font-mono text-xs text-[#38BDF8] overflow-x-auto">
              $ {activeModule.qnxCommand}
            </div>
            <pre className="bg-[#14171A] border border-[rgba(244,246,248,0.08)] rounded-lg p-4 font-mono text-xs text-[#F4F6F8] overflow-x-auto leading-relaxed">
              <code>{activeModule.codeSnippet}</code>
            </pre>
          </div>

          {/* Interactive Knowledge Check */}
          <div className="bg-[#262D34] border border-[rgba(244,246,248,0.08)] rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-medium text-[#F4F6F8]">
              Verification question
            </h3>
            <p className="text-sm text-[#9BA6B2]">
              {activeModule.checkpoint.question}
            </p>
            <div className="space-y-2">
              {activeModule.checkpoint.options.map((opt, idx) => {
                const isSelected = selectedOption === idx;
                const isRightOption = idx === activeModule.checkpoint.correctIndex;
                let borderClass = 'border-[rgba(244,246,248,0.08)] bg-[#1C2126] hover:bg-[#181C20]';
                if (isSelected && isRightOption) {
                  borderClass = 'border-[#22C55E] bg-[#1C2126]';
                } else if (isSelected && !isRightOption) {
                  borderClass = 'border-[#F43F5E] bg-[#1C2126]';
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({ ...prev, [activeModule.id]: idx }))
                    }
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-sm text-[#F4F6F8] transition-colors cursor-pointer ${borderClass}`}
                  >
                    <span className="font-mono text-xs text-[#6B7684] mr-2.5">
                      [{String.fromCharCode(65 + idx)}]
                    </span>
                    {opt}
                  </button>
                );
              })}
            </div>

            {hasAnswered && (
              <div
                className={`mt-3 p-3 rounded-lg border text-xs leading-relaxed flex items-start gap-2.5 ${
                  isCorrect
                    ? 'bg-[#14171A] border-[#22C55E]/40 text-[#F4F6F8]'
                    : 'bg-[#14171A] border-[#F43F5E]/40 text-[#F4F6F8]'
                }`}
              >
                {isCorrect ? (
                  <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" strokeWidth={1.5} />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#F43F5E] shrink-0 mt-0.5" strokeWidth={1.5} />
                )}
                <div>
                  <span className="font-medium">
                    {isCorrect ? 'Verified. ' : 'Incorrect selection. '}
                  </span>
                  <span className="text-[#9BA6B2]">
                    {activeModule.checkpoint.explanation}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
