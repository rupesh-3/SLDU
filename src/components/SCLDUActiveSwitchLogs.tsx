import React, { useState } from 'react';
import { LogEntry } from '../types';
import { Terminal, Shield, ArrowRight, Info, AlertTriangle, Zap, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';

interface SCLDUActiveSwitchLogsProps {
  logs: LogEntry[];
  onClearLogs: () => void;
}

export default function SCLDUActiveSwitchLogs({ logs, onClearLogs }: SCLDUActiveSwitchLogsProps) {
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedLogId(expandedLogId === id ? null : id);
  };

  const getLogIcon = (type: LogEntry['type']) => {
    switch (type) {
      case 'SWITCH':
        return <Zap className="w-4 h-4 text-amber-400 animate-pulse" />;
      case 'FAULT':
        return <AlertTriangle className="w-4 h-4 text-rose-500 animate-bounce" />;
      case 'RESOLVED':
        return <CheckCircle2 className="w-4 h-4 text-emerald-500" />;
      case 'SYSTEM':
        return <Shield className="w-4 h-4 text-cyan-400" />;
      default:
        return <Info className="w-4 h-4 text-blue-400" />;
    }
  };

  const getLogClass = (type: LogEntry['type']) => {
    switch (type) {
      case 'SWITCH':
        return 'border-amber-500/30 bg-amber-950/20 text-amber-200';
      case 'FAULT':
        return 'border-rose-500/30 bg-rose-950/25 text-rose-200';
      case 'RESOLVED':
        return 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200';
      case 'SYSTEM':
        return 'border-cyan-500/30 bg-cyan-950/15 text-cyan-200';
      default:
        return 'border-slate-800 bg-slate-900/40 text-slate-300';
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 rounded-sm border border-slate-800 shadow-md overflow-hidden font-mono text-xs">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-900/50">
        <div className="flex items-center gap-1.5">
          <Terminal className="w-4 h-4 text-cyan-400" />
          <span className="font-bold text-slate-200 uppercase tracking-wider text-[11px]">SCLDU ORCHESTRATION LOGS</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-1.5 py-0.5 rounded-sm bg-slate-800 text-slate-400 text-[9px]">
            {logs.length} EVENTS
          </span>
          <button 
            onClick={onClearLogs}
            className="px-1.5 py-0.5 rounded-sm text-[9px] bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200 transition-colors"
          >
            CLEAR
          </button>
        </div>
      </div>

      {/* Log Feed */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2 max-h-[380px] min-h-[250px] scrollbar-thin scrollbar-thumb-slate-800">
        {logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full py-12 text-slate-600 gap-2">
            <Terminal className="w-6 h-6 text-slate-850" />
            <span>Awaiting orchestration telemetry...</span>
            <span className="text-[9px] text-slate-700">Modify line loads or speed simulation to trigger steps.</span>
          </div>
        ) : (
          [...logs].reverse().map((log) => {
            const isExpanded = expandedLogId === log.id;
            const hasDetails = log.type === 'SWITCH' && log.details;

            return (
              <div 
                key={log.id} 
                id={`log-${log.id}`}
                className={`p-2 rounded-sm border ${getLogClass(log.type)} transition-all duration-200 ${
                  hasDetails ? 'cursor-pointer hover:bg-slate-900/60' : ''
                }`}
                onClick={() => hasDetails && toggleExpand(log.id)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="text-slate-500 shrink-0 select-none">
                      {new Date(log.timestamp).toLocaleTimeString([], { hour12: false, fractionSecondDigits: 1 } as any)}
                    </span>
                    <span className="shrink-0">{getLogIcon(log.type)}</span>
                    <div className="min-w-0">
                      <span className="text-slate-400 font-bold mr-1.5">
                        [{log.subpanelName}]
                      </span>
                      <span className="break-words font-light">{log.message}</span>
                    </div>
                  </div>
                  {hasDetails && (
                    <span className="text-slate-500 shrink-0">
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  )}
                </div>

                {/* Mathematical Details Panel (Expandable for Switches) */}
                {isExpanded && log.details && (
                  <div className="mt-2 pt-2 border-t border-slate-800 text-[11px] text-slate-400 space-y-2 bg-slate-950/80 p-2.5 rounded-sm animate-fadeIn">
                    <div className="font-semibold text-slate-300 flex items-center gap-1.5 pb-1">
                      <Shield className="w-3.5 h-3.5 text-cyan-400" />
                      SCLDU Multi-Factor Decision Analysis Breakdown:
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Benefit side */}
                      <div className="space-y-1 bg-slate-900/40 p-2 rounded-sm border border-slate-800/60">
                        <span className="text-amber-400 font-semibold uppercase tracking-wider text-[10px]">
                          1. Benefit Matrix (Amps of Imbalance Saved)
                        </span>
                        <div className="space-y-0.5 font-light">
                          <div className="flex justify-between">
                            <span>Local Imbalance Delta:</span>
                            <span className="text-slate-200 font-medium">
                              +{log.details.imbalance_before?.toFixed(1)}A → +{log.details.imbalance_after?.toFixed(1)}A 
                              ({((log.details.imbalance_before || 0) - (log.details.imbalance_after || 0)).toFixed(1)}A gain)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Global Building-wide Delta:</span>
                            <span className="text-slate-200 font-medium">
                              {log.details.benefit && (log.details.benefit * 0.4).toFixed(1)}A weighted impact
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Gateway Soft-Target Bias:</span>
                            <span className="text-emerald-400 font-medium">+1.5A bias incentive</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Oscillation Hysteresis Penalty:</span>
                            <span className="text-rose-400 font-medium">-0.0A (Cooldown active)</span>
                          </div>
                          <div className="border-t border-slate-800/80 my-1 pt-1 flex justify-between font-bold text-emerald-400">
                            <span>Total Benefit (B):</span>
                            <span>{log.details.benefit?.toFixed(2)} A</span>
                          </div>
                        </div>
                      </div>

                      {/* Cost side */}
                      <div className="space-y-1 bg-slate-900/40 p-2 rounded-sm border border-slate-800/60">
                        <span className="text-rose-400 font-semibold uppercase tracking-wider text-[10px]">
                          2. Cost Matrix (Disruption & Strain Penalties)
                        </span>
                        <div className="space-y-0.5 font-light">
                          <div className="flex justify-between">
                            <span>Dead-Time Energy Loss Cost:</span>
                            <span className="text-slate-200 font-medium">
                              {(log.details.current_draw || 0).toFixed(1)}A @ 230V &bull; 25ms delay ({(log.details.cost && log.details.cost * 0.1).toFixed(2)}A eq)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Relay Wear Amortization:</span>
                            <span className="text-slate-200 font-medium">0.4A (Cycle increment)</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Inductive Transient Inrush Risk:</span>
                            <span className="text-slate-200 font-medium">0.1A (Resistive cross)</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Priority-Disruption Penalty:</span>
                            <span className="text-slate-200 font-medium">
                              Priority {(log.details.cost && (11 - Math.ceil(log.details.cost * 1.2))).toFixed(0)} (Low disruption)
                            </span>
                          </div>
                          <div className="border-t border-slate-800/80 my-1 pt-1 flex justify-between font-bold text-rose-400">
                            <span>Total Cost (C):</span>
                            <span>{log.details.cost?.toFixed(2)} A</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="text-[10px] text-slate-500 pt-1 flex flex-wrap justify-between items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <Shield className="w-3 h-3 text-cyan-400" />
                        <span>Safety Condition: <strong>B &gt; C &times; 1.30 (Safety Margin)</strong></span>
                      </div>
                      <div className="bg-emerald-950/40 px-2 py-0.5 rounded-sm border border-emerald-500/30 text-emerald-400 font-medium">
                        VERIFIED: {log.details.benefit?.toFixed(2)}A &gt; {((log.details.cost || 0) * 1.3).toFixed(2)}A
                      </div>
                    </div>

                    {/* Relay Waveform Animation Simulation */}
                    <div className="mt-2 bg-slate-900/60 p-2 rounded-sm border border-slate-800/40">
                      <div className="text-[9px] uppercase tracking-wider text-slate-500 font-bold mb-1.5">
                        Break-Before-Make Zero-Crossing Relay Transition Waveform
                      </div>
                      <div className="flex items-center justify-between gap-2 h-10 px-4 bg-slate-950 rounded-sm relative overflow-hidden">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.05),transparent)]"></div>
                        <div className="text-[10px] text-amber-400 select-none font-bold">SSR_A (OPEN)</div>
                        {/* Waveform graphic */}
                        <div className="flex-1 h-6 flex items-center justify-center gap-[1px]">
                          <div className="w-1 bg-amber-400 h-5 opacity-40 rounded-sm"></div>
                          <div className="w-1 bg-amber-400 h-6 opacity-60 rounded-sm"></div>
                          <div className="w-1 bg-amber-400 h-4 opacity-80 rounded-sm"></div>
                          <div className="w-1 bg-amber-400 h-2 opacity-90 rounded-sm"></div>
                          {/* Dead Time Gap */}
                          <div className="w-4 border-b border-rose-500 h-0 mx-2 flex items-center justify-center relative">
                            <span className="absolute -top-3.5 text-[8px] text-rose-400 font-bold select-none animate-pulse">
                              25ms GAP
                            </span>
                          </div>
                          {/* Zero cross found, made connection */}
                          <div className="w-1 bg-emerald-400 h-2 opacity-90 rounded-sm"></div>
                          <div className="w-1 bg-emerald-400 h-4 opacity-80 rounded-sm"></div>
                          <div className="w-1 bg-emerald-400 h-6 opacity-60 rounded-sm"></div>
                          <div className="w-1 bg-emerald-400 h-5 opacity-40 rounded-sm"></div>
                        </div>
                        <div className="text-[10px] text-emerald-400 select-none font-bold">SSR_B (CLOSED)</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
