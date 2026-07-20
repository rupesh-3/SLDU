import React from 'react';
import { Building, SimulationConfig } from '../types';

interface ChartDataPoint {
  tick: number;
  L1: number;
  L2: number;
  L3: number;
}

interface SCLDUBalanceChartProps {
  history: ChartDataPoint[];
  config: SimulationConfig;
  maxPeakKw: number;
}

export default function SCLDUBalanceChart({ history, config, maxPeakKw }: SCLDUBalanceChartProps) {
  // Convert current draws (Amps) to aggregate Power (kW) to show demand charges
  // Power (kW) = (L1 + L2 + L3) * 230V / 1000
  const maxVal = Math.max(
    ...history.flatMap(d => [d.L1, d.L2, d.L3]),
    75 // baseline minimum for axis
  );

  const padding = 40;
  const chartHeight = 200;
  const chartWidth = 500;

  // Generate SVG points string
  const getPointsStr = (phase: 'L1' | 'L2' | 'L3') => {
    if (history.length === 0) return '';
    return history
      .map((d, index) => {
        const val = d[phase];
        const x = padding + (index / Math.max(1, history.length - 1)) * (chartWidth - padding * 2);
        // Inverse y-axis for SVG coordinate system
        const y = chartHeight - padding - (val / maxVal) * (chartHeight - padding * 2);
        return `${x},${y}`;
      })
      .join(' ');
  };

  const l1Points = getPointsStr('L1');
  const l2Points = getPointsStr('L2');
  const l3Points = getPointsStr('L3');

  // Convert the max peak kW limit to aggregate Amps to draw reference line
  // Total Amps = (maxPeakKw * 1000) / 230
  const limitAmps = (maxPeakKw * 1000) / 230;
  // Since we graph per-phase aggregate current on this chart, let's divide the peak kW limit by 3 to get the per-phase threshold line
  const perPhaseLimitAmps = limitAmps / 3;
  const limitY = chartHeight - padding - (perPhaseLimitAmps / maxVal) * (chartHeight - padding * 2);

  return (
    <div className="bg-slate-900/50 border border-slate-800 rounded-sm p-3 shadow-md flex flex-col justify-between font-mono">
      
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-3">
        <div>
          <h2 className="text-slate-200 font-bold tracking-wide text-xs">DYNAMIC LOAD BALANCE HISTORY</h2>
          <p className="text-[9px] text-slate-500 mt-0.5 leading-none">
            Rolling real-time aggregate current per phase (Amperes)
          </p>
        </div>
        
        {/* Legend */}
        <div className="flex items-center gap-3 font-mono text-[9px]">
          <div className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-amber-500 inline-block"></span>
            <span className="text-amber-400 font-bold">L1</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-cyan-400 inline-block"></span>
            <span className="text-cyan-400 font-bold">L2</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-fuchsia-400 inline-block"></span>
            <span className="text-fuchsia-400 font-bold">L3</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 border-t border-rose-500/50 border-dashed inline-block"></span>
            <span className="text-rose-400">Peak Threshold</span>
          </div>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative w-full overflow-hidden flex-1 min-h-[160px]">
        {history.length < 2 ? (
          <div className="absolute inset-0 flex items-center justify-center text-slate-600 text-[11px] font-mono">
            Awaiting rolling buffer simulation steps...
          </div>
        ) : (
          <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-full overflow-visible">
            {/* Grid Lines */}
            <line 
              x1={padding} 
              y1={padding} 
              x2={chartWidth - padding} 
              y2={padding} 
              className="stroke-slate-800/60" 
              strokeWidth="1" 
            />
            <line 
              x1={padding} 
              y1={chartHeight / 2} 
              x2={chartWidth - padding} 
              y2={chartHeight / 2} 
              className="stroke-slate-800/30" 
              strokeWidth="1" 
              strokeDasharray="4"
            />
            <line 
              x1={padding} 
              y1={chartHeight - padding} 
              x2={chartWidth - padding} 
              y2={chartHeight - padding} 
              className="stroke-slate-800/80" 
              strokeWidth="1" 
            />

            {/* Contract Limit Line */}
            {limitY > padding && limitY < chartHeight - padding && (
              <>
                <line 
                  x1={padding} 
                  y1={limitY} 
                  x2={chartWidth - padding} 
                  y2={limitY} 
                  className="stroke-rose-500/50" 
                  strokeWidth="1.5" 
                  strokeDasharray="4 4"
                />
                <text 
                  x={chartWidth - padding - 80} 
                  y={limitY - 5} 
                  className="fill-rose-400/80 text-[8px] font-mono font-bold"
                >
                  Limit Surcharge Zone
                </text>
              </>
            )}

            {/* Phase Lines */}
            <polyline
              fill="none"
              stroke="#f59e0b" // L1 Amber
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={l1Points}
              className="transition-all duration-300 drop-shadow-[0_2px_4px_rgba(245,158,11,0.2)]"
            />
            <polyline
              fill="none"
              stroke="#22d3ee" // L2 Cyan
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={l2Points}
              className="transition-all duration-300 drop-shadow-[0_2px_4px_rgba(34,211,238,0.2)]"
            />
            <polyline
              fill="none"
              stroke="#e879f9" // L3 Fuchsia
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={l3Points}
              className="transition-all duration-300 drop-shadow-[0_2px_4px_rgba(232,121,249,0.2)]"
            />

            {/* Labels */}
            {/* Max Axis */}
            <text 
              x={padding - 8} 
              y={padding + 4} 
              className="fill-slate-500 text-[8px] font-mono text-right" 
              textAnchor="end"
            >
              {maxVal.toFixed(0)}A
            </text>
            {/* Mid Axis */}
            <text 
              x={padding - 8} 
              y={chartHeight / 2 + 3} 
              className="fill-slate-500 text-[8px] font-mono text-right" 
              textAnchor="end"
            >
              {(maxVal / 2).toFixed(0)}A
            </text>
            {/* Zero Axis */}
            <text 
              x={padding - 8} 
              y={chartHeight - padding + 3} 
              className="fill-slate-500 text-[8px] font-mono text-right" 
              textAnchor="end"
            >
              0A
            </text>

            {/* X-Axis labels for ticks */}
            <text 
              x={padding} 
              y={chartHeight - padding + 15} 
              className="fill-slate-550 text-[8px] font-mono"
            >
              History start
            </text>
            <text 
              x={chartWidth - padding} 
              y={chartHeight - padding + 15} 
              className="fill-slate-550 text-[8px] font-mono text-right" 
              textAnchor="end"
            >
              Real-time
            </text>
          </svg>
        )}
      </div>

      {/* Explanatory annotation */}
      <div className="mt-2 text-[9px] text-slate-500 leading-normal bg-slate-950/40 p-2 rounded-sm border border-slate-800/50">
        {config.unbalanced_system_mode ? (
          <span className="text-rose-400 font-semibold">
            &bull; Notice phase curve divergence. Bypassed mechanical state allows static imbalances to overload lines, risking voltage sags and maximum peak demand charges.
          </span>
        ) : (
          <span className="text-emerald-400">
            &bull; SCLDU active. Notice bound L1, L2, and L3 curves. The solid-state orchestrator reassigns flexible loads dynamically to suppress peak divergence.
          </span>
        )}
      </div>

    </div>
  );
}
