import type { BusEvaluationResult, FrameProofRecord } from '@shared/automotiveBus';

interface ArbitrationSvgProps {
  evaluation: BusEvaluationResult;
  selectedFrameId: number | null;
  onSelectFrame: (id: number) => void;
}

const STATUS_COLORS: Record<FrameProofRecord['statusLabel'], string> = {
  PASS: '#22C55E',
  ACTUATED: '#38BDF8',
  CONTENTION: '#F59E0B',
  QUARANTINED: '#F43F5E',
};

export function ArbitrationSvg({
  evaluation,
  selectedFrameId,
  onSelectFrame,
}: ArbitrationSvgProps) {
  const frames = evaluation.arbitratedOrder;
  const width = 760;
  const rowHeight = 40;
  const topPad = 40;
  const bottomPad = 56;
  const height = topPad + Math.max(frames.length, 1) * rowHeight + bottomPad;

  const leftCol = 236;
  const rightPad = 112;
  const chartWidth = width - leftCol - rightPad;

  const maxEndUs = Math.max(
    600,
    ...frames.map((f) => f.arbitrationDelayUs + f.wireTimeUs),
  );

  const scaleX = (us: number) => leftCol + (us / maxEndUs) * chartWidth;

  const tickCount = 4;
  const ticks = Array.from({ length: tickCount + 1 }, (_, idx) => {
    const val = Math.round((maxEndUs / tickCount) * idx);
    return { val, x: scaleX(val) };
  });

  // RMS headroom bar positioned in bottom footer track
  const rmsBarY = topPad + frames.length * rowHeight + 24;
  const rmsFillRatio = Math.min(1, evaluation.rms.totalUtilizationPct / 100);
  const rmsBoundRatio = evaluation.rms.realTimeHeadroomBoundPct / 100;
  const rmsBarColor = evaluation.rms.withinHeadroom ? '#38BDF8' : '#F59E0B';

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="CAN-FD Arbitration Slot Matrix and AEB Preemption Waterfall"
      >
        <rect x={0} y={0} width={width} height={height} fill="#1C2126" rx={8} />

        {/* Vertical timing gridlines */}
        {ticks.map((t) => (
          <g key={t.val}>
            <line
              x1={t.x}
              y1={topPad - 12}
              x2={t.x}
              y2={topPad + frames.length * rowHeight}
              stroke="rgba(244,246,248,0.07)"
              strokeWidth={1}
            />
            <text
              x={t.x}
              y={20}
              textAnchor="middle"
              fill="#6B7684"
              fontSize={11}
              fontFamily="IBM Plex Mono, monospace"
            >
              {t.val} us
            </text>
          </g>
        ))}

        {/* Column headers */}
        <text
          x={16}
          y={20}
          fill="#9BA6B2"
          fontSize={11}
          fontFamily="IBM Plex Sans, sans-serif"
          fontWeight={500}
        >
          Slot · ID · Frame
        </text>
        <text
          x={width - 16}
          y={20}
          textAnchor="end"
          fill="#9BA6B2"
          fontSize={11}
          fontFamily="IBM Plex Sans, sans-serif"
          fontWeight={500}
        >
          Wait / State
        </text>

        {/* Frame rows */}
        {frames.map((frame, idx) => {
          const y = topPad + idx * rowHeight;
          const isSelected = selectedFrameId === frame.id;
          const barX = scaleX(frame.arbitrationDelayUs);
          const barW = Math.max(8, scaleX(frame.arbitrationDelayUs + frame.wireTimeUs) - barX);
          const waitW = Math.max(0, barX - leftCol);
          const statusColor = STATUS_COLORS[frame.statusLabel];

          return (
            <g
              key={`${frame.id}-${idx}`}
              onClick={() => onSelectFrame(frame.id)}
              className="cursor-pointer"
            >
              <rect
                x={8}
                y={y + 2}
                width={width - 16}
                height={rowHeight - 4}
                rx={6}
                fill={isSelected ? '#262D34' : 'transparent'}
                stroke={isSelected ? 'rgba(56,189,248,0.35)' : 'rgba(244,246,248,0.04)'}
                strokeWidth={1}
              />

              {/* Slot badge */}
              <text
                x={18}
                y={y + 24}
                fill="#6B7684"
                fontSize={11}
                fontFamily="IBM Plex Mono, monospace"
              >
                #{frame.arbitrationSlot}
              </text>

              {/* CAN ID */}
              <text
                x={42}
                y={y + 24}
                fill={frame.statusLabel === 'ACTUATED' ? '#38BDF8' : '#F4F6F8'}
                fontSize={12}
                fontWeight={500}
                fontFamily="IBM Plex Mono, monospace"
              >
                {frame.idHex}
              </text>

              {/* Frame name truncated cleanly */}
              <text
                x={92}
                y={y + 24}
                fill="#9BA6B2"
                fontSize={11}
                fontFamily="IBM Plex Sans, sans-serif"
              >
                {frame.name.length > 17 ? `${frame.name.slice(0, 16)}…` : frame.name}
              </text>

              {/* Arbitration wait guide */}
              {waitW > 2 && (
                <line
                  x1={leftCol}
                  y1={y + rowHeight / 2}
                  x2={barX}
                  y2={y + rowHeight / 2}
                  stroke="rgba(155,166,178,0.28)"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                />
              )}

              {/* Wire transmission slot bar */}
              <rect
                x={barX}
                y={y + 11}
                width={barW}
                height={18}
                rx={4}
                fill={statusColor}
                fillOpacity={0.85}
              />

              {/* Wire time readout inside or right of bar */}
              <text
                x={barW > 46 ? barX + 6 : barX + barW + 6}
                y={y + 23}
                fill={barW > 46 ? '#14171A' : '#9BA6B2'}
                fontSize={10}
                fontWeight={600}
                fontFamily="IBM Plex Mono, monospace"
              >
                {frame.wireTimeUs.toFixed(0)}us
              </text>

              {/* Right status label */}
              <circle cx={width - 82} cy={y + 20} r={3.5} fill={statusColor} />
              <text
                x={width - 16}
                y={y + 24}
                textAnchor="end"
                fill="#F4F6F8"
                fontSize={11}
                fontFamily="IBM Plex Mono, monospace"
              >
                {frame.arbitrationDelayUs.toFixed(0)} us
              </text>
            </g>
          );
        })}

        {/* RMS Bus Utilization & 70% Headroom Track */}
        <g>
          <text
            x={18}
            y={rmsBarY + 11}
            fill="#9BA6B2"
            fontSize={11}
            fontFamily="IBM Plex Sans, sans-serif"
          >
            RMS Load ({evaluation.rms.totalUtilizationPct.toFixed(1)}% / 70% max)
          </text>

          <rect
            x={leftCol}
            y={rmsBarY}
            width={chartWidth}
            height={14}
            rx={4}
            fill="#262D34"
            stroke="rgba(244,246,248,0.08)"
          />
          <rect
            x={leftCol}
            y={rmsBarY}
            width={Math.max(4, chartWidth * rmsFillRatio)}
            height={14}
            rx={4}
            fill={rmsBarColor}
          />
          {/* 70% threshold marker */}
          <line
            x1={leftCol + chartWidth * rmsBoundRatio}
            y1={rmsBarY - 4}
            x2={leftCol + chartWidth * rmsBoundRatio}
            y2={rmsBarY + 18}
            stroke="#F4F6F8"
            strokeOpacity={0.65}
            strokeWidth={1.5}
          />
          <text
            x={width - 16}
            y={rmsBarY + 11}
            textAnchor="end"
            fill={evaluation.rms.withinHeadroom ? '#22C55E' : '#F59E0B'}
            fontSize={11}
            fontWeight={500}
            fontFamily="IBM Plex Mono, monospace"
          >
            {evaluation.rms.withinHeadroom ? 'HEADROOM OK' : 'OVER BOUND'}
          </text>
        </g>
      </svg>
    </div>
  );
}
