import React, { useState } from 'react';
import { SubPanel, SCLDULoad, LoadType, SimulationConfig } from '../types';
import { Zap, Shield, ShieldAlert, Lock, Unlock, AlertTriangle, Play, Flame, Sliders, Settings, Radio, ChevronDown, ChevronUp } from 'lucide-react';
import { calculateSwitchCost } from '../algorithm';

interface SCLDUSubPanelCardProps {
  key?: any;
  subpanel: SubPanel;
  config: SimulationConfig;
  onUpdateLoad: (subpanelId: string, loadId: string, updates: Partial<SCLDULoad>) => void;
  onUpdateSubPanel: (subpanelId: string, updates: Partial<SubPanel>) => void;
  now: number;
}

export default function SCLDUSubPanelCard({
  subpanel,
  config,
  onUpdateLoad,
  onUpdateSubPanel,
  now
}: SCLDUSubPanelCardProps) {
  const [selectedLoadId, setSelectedLoadId] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState<boolean>(false);

  const getLoadTypeColor = (type: LoadType) => {
    switch (type) {
      case 'RESISTIVE':
        return 'bg-orange-500/10 text-orange-400 border-orange-500/20';
      case 'INDUCTIVE':
        return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
      case 'ELECTRONIC':
        return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      default:
        return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    }
  };

  const l1 = subpanel.lines.L1.instantaneous_current;
  const l2 = subpanel.lines.L2.instantaneous_current;
  const l3 = subpanel.lines.L3.instantaneous_current;
  const maxCap = subpanel.lines.L1.rated_capacity;

  const getPercentage = (current: number) => {
    return Math.min(100, (current / maxCap) * 100);
  };

  const getPhaseColor = (phase: 'L1' | 'L2' | 'L3', current: number) => {
    const isHigh = getPercentage(current) > 85;
    if (isHigh) return 'bg-rose-500 shadow-[0_0_10px_#ef4444]';
    if (phase === 'L1') return 'bg-orange-500 shadow-[0_0_8px_#f97316]';
    if (phase === 'L2') return 'bg-cyan-500 shadow-[0_0_8px_#06b6d4]';
    return 'bg-fuchsia-500 shadow-[0_0_8px_#d946ef]';
  };

  // Toggle SubPanel Fault states
  const togglePanelFault = (fault: 'NONE' | 'GATEWAY_COMM_LOST' | 'CONTROLLER_FAULT') => {
    onUpdateSubPanel(subpanel.id, {
      faultState: subpanel.faultState === fault ? 'NONE' : fault
    });
  };

  return (
    <div className={`rounded-sm border p-3 flex flex-col justify-between transition-all duration-300 ${
      subpanel.faultState === 'CONTROLLER_FAULT'
        ? 'border-rose-600 bg-rose-950/10'
        : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
    }`}>
      
      {/* 1. SubPanel Header */}
      <div className="flex items-start justify-between border-b border-slate-800/80 pb-3 mb-4">
        <div>
          <div className="flex items-center gap-1.5">
            <h3 className="font-bold text-slate-100 text-sm tracking-wide">{subpanel.name}</h3>
            {subpanel.faultState !== 'NONE' && (
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
              </span>
            )}
          </div>
          
          <div className="flex items-center gap-2 mt-1 text-[10px] font-mono text-slate-400">
            <span>Imbalance:</span>
            <span className={`font-bold px-1 rounded ${subpanel.imbalance_score > 15 ? 'text-rose-400 bg-rose-950/40' : 'text-emerald-400'}`}>
              {subpanel.imbalance_score.toFixed(1)} A
            </span>
            <span>&bull;</span>
            <span>Budget: {subpanel.local_switch_budget}</span>
          </div>
        </div>

        {/* Panel Config / Fault Toggle Button */}
        <button
          onClick={() => setShowConfig(!showConfig)}
          className={`p-1.5 rounded-lg border transition-all ${
            showConfig ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' : 'bg-slate-950/40 border-slate-800 text-slate-500 hover:text-slate-300'
          }`}
          title="Toggle Sub-panel Fault Injection and System Overrides"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* 2. Fault/Config Panel (when opened) */}
      {showConfig && (
        <div className="bg-slate-950 rounded-lg p-3 border border-slate-800 mb-4 text-[11px] text-slate-400 space-y-2.5 animate-fadeIn">
          <div className="font-semibold text-slate-200 uppercase tracking-wider text-[10px] flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-cyan-400" />
            <span>Fault & Telemetry Overrides</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => togglePanelFault('GATEWAY_COMM_LOST')}
              className={`px-2 py-1.5 rounded border text-left flex items-center gap-1.5 transition-colors ${
                subpanel.faultState === 'GATEWAY_COMM_LOST'
                  ? 'bg-amber-950/30 border-amber-500/40 text-amber-300'
                  : 'bg-slate-900 border-slate-850 hover:bg-slate-850 text-slate-400'
              }`}
            >
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>Gateway Lost</span>
            </button>

            <button
              onClick={() => togglePanelFault('CONTROLLER_FAULT')}
              className={`px-2 py-1.5 rounded border text-left flex items-center gap-1.5 transition-colors ${
                subpanel.faultState === 'CONTROLLER_FAULT'
                  ? 'bg-rose-950/40 border-rose-500/40 text-rose-300 font-semibold'
                  : 'bg-slate-900 border-slate-850 hover:bg-slate-850 text-slate-400'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Control Fault</span>
            </button>
          </div>

          <p className="text-[9px] text-slate-500 leading-tight">
            <strong>Gateway Lost</strong> tests decentralized control: panel falls back to pure local balancing. <strong>Control Fault</strong> halts all SSR switching entirely to protect system wiring.
          </p>
        </div>
      )}

      {/* 3. Three-Phase Meters */}
      <div className="grid grid-cols-3 gap-2 bg-slate-950 rounded-sm p-2 border border-slate-800/60 mb-4 relative overflow-hidden font-mono">
        {subpanel.faultState === 'CONTROLLER_FAULT' && (
          <div className="absolute inset-0 bg-rose-950/10 backdrop-blur-[1px] flex flex-col items-center justify-center text-center p-2">
            <AlertTriangle className="w-5 h-5 text-rose-500 animate-bounce" />
            <span className="text-[10px] font-bold text-rose-400 uppercase tracking-widest">Panel Offline</span>
            <span className="text-[8px] text-rose-500 font-sans mt-0.5">SSR Changeovers Frozen</span>
          </div>
        )}

        {(['L1', 'L2', 'L3'] as const).map(phase => {
          const current = phase === 'L1' ? l1 : phase === 'L2' ? l2 : l3;
          const percent = getPercentage(current);
          const bias = subpanel.soft_target[phase] || 0;

          return (
            <div key={phase} className="flex flex-col items-center">
              {/* Vertical Meter Channel */}
              <div className="w-full bg-slate-900/50 rounded-sm h-24 p-1 flex flex-col justify-end border border-slate-800 relative">
                
                {/* Gateway bias indicator arrows */}
                {bias !== 0 && (
                  <div className="absolute top-1 left-1.5 flex items-center gap-0.5" title={`Gateway bias indicator: ${bias > 0 ? 'Encourage' : 'Discourage'} load shift here`}>
                    <span className={`text-[8px] font-mono font-bold ${bias > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {bias > 0 ? '▲' : '▼'}
                    </span>
                    <span className="text-[7px] text-slate-600 font-mono">{Math.abs(bias).toFixed(1)}</span>
                  </div>
                )}

                {/* Meter Fill */}
                <div 
                  className={`w-full rounded-sm transition-all duration-500 ${getPhaseColor(phase, current)}`}
                  style={{ height: `${percent}%` }}
                />
              </div>

              {/* Phase labels */}
              <div className="text-center mt-2 space-y-0.5">
                <span className="text-[10px] font-bold text-slate-400 block">{phase}</span>
                <span className="text-xs font-bold text-slate-200 block">
                  {current.toFixed(1)}<span className="text-[9px] font-normal text-slate-500">A</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Connected Loads List */}
      <div className="space-y-2 max-h-[220px] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-800/80 pr-1">
        <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider block mb-1">Managed Line Loads</span>
        
        {subpanel.loads.map((load) => {
          const isSelected = selectedLoadId === load.id;
          const loadCurrent = load.manualCurrentOverride !== null ? load.manualCurrentOverride : load.instantaneous_current;
          const actualPhase = load.faultState === 'SSR_FAIL_CLOSED' ? 'L1' : load.current_phase;

          return (
            <div 
              key={load.id}
              className={`p-2 rounded-lg border transition-all ${
                isSelected
                  ? 'bg-slate-900 border-cyan-500/50 shadow-md'
                  : 'bg-slate-950/50 border-slate-800 hover:border-slate-750'
              }`}
            >
              <div className="flex items-center justify-between cursor-pointer" onClick={() => setSelectedLoadId(isSelected ? null : load.id)}>
                <div className="min-w-0 flex items-center gap-1.5">
                  <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold font-mono border ${getLoadTypeColor(load.load_type)}`}>
                    {load.load_type === 'INDUCTIVE' ? 'IND' : load.load_type === 'ELECTRONIC' ? 'ELEC' : 'RES'}
                  </span>
                  <div className="truncate">
                    <span className="text-[11px] font-semibold text-slate-300 block truncate leading-snug">{load.name}</span>
                    <span className="text-[9px] text-slate-500 font-mono">
                      Priority: {load.priority} &bull; P: <strong className="text-cyan-400">{actualPhase}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold font-mono text-slate-200 shrink-0">
                    {loadCurrent.toFixed(1)} A
                  </span>
                  
                  {load.isLocked && (
                    <Lock className="w-3 h-3 text-cyan-400 shrink-0" title="Locked to current phase" />
                  )}

                  {load.faultState !== 'NONE' && (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 animate-bounce" title={`Fault Active: ${load.faultState}`} />
                  )}
                </div>
              </div>

              {/* Slider Overrides / Details when selected */}
              {isSelected && (
                <div className="mt-3 pt-3 border-t border-slate-850 text-[10px] text-slate-400 space-y-2.5 animate-fadeIn">
                  
                  {/* Amperage Slider Slider */}
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono">
                      <span>Simulate Current Draw:</span>
                      <span className="font-bold text-slate-200">{loadCurrent.toFixed(1)} A / {load.rated_current}A</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max={Math.ceil(load.rated_current * 1.5)}
                      step="0.5"
                      value={loadCurrent}
                      onChange={(e) => onUpdateLoad(subpanel.id, load.id, { manualCurrentOverride: parseFloat(e.target.value) })}
                      className="w-full accent-cyan-500 h-1 bg-slate-800 rounded-lg appearance-none"
                    />
                    <div className="flex justify-between text-[8px] text-slate-500 font-mono">
                      <span>0A (Idle)</span>
                      <button 
                        onClick={() => onUpdateLoad(subpanel.id, load.id, { manualCurrentOverride: null })}
                        className="text-cyan-400 hover:underline"
                      >
                        Reset to default ({load.instantaneous_current}A)
                      </button>
                      <span>{Math.ceil(load.rated_current * 1.5)}A (Overload)</span>
                    </div>
                  </div>

                  {/* Lock and Fault Control Grids */}
                  <div className="grid grid-cols-2 gap-2">
                    {/* Locking control */}
                    <button
                      onClick={() => onUpdateLoad(subpanel.id, load.id, { isLocked: !load.isLocked })}
                      className={`px-2 py-1.5 rounded border text-left flex items-center justify-center gap-1.5 transition-colors ${
                        load.isLocked
                          ? 'bg-cyan-950/20 border-cyan-500/40 text-cyan-300'
                          : 'bg-slate-900 border-slate-850 hover:bg-slate-850 text-slate-400'
                      }`}
                    >
                      {load.isLocked ? <Lock className="w-3 h-3 text-cyan-400" /> : <Unlock className="w-3 h-3 text-slate-500" />}
                      <span>{load.isLocked ? 'Unlock Phase' : 'Lock Phase'}</span>
                    </button>

                    {/* SSR Fail closed toggle */}
                    <button
                      onClick={() => onUpdateLoad(subpanel.id, load.id, { 
                        faultState: load.faultState === 'SSR_FAIL_CLOSED' ? 'NONE' : 'SSR_FAIL_CLOSED' 
                      })}
                      className={`px-2 py-1.5 rounded border text-left flex items-center justify-center gap-1.5 transition-colors ${
                        load.faultState === 'SSR_FAIL_CLOSED'
                          ? 'bg-rose-950/30 border-rose-500/40 text-rose-300 font-semibold'
                          : 'bg-slate-900 border-slate-850 hover:bg-slate-850 text-slate-400'
                      }`}
                    >
                      <Flame className="w-3 h-3 text-rose-400" />
                      <span>{load.faultState === 'SSR_FAIL_CLOSED' ? 'Reset SSR' : 'Fail SSR Closed'}</span>
                    </button>
                  </div>

                  {/* Mathematical Cost Display */}
                  <div className="bg-slate-950 p-2 rounded border border-slate-850 font-mono text-[9px] text-slate-500 space-y-1">
                    <span className="font-semibold text-slate-400 block uppercase tracking-wider text-[8px]">Orchestrator Cost Metric:</span>
                    <div className="flex justify-between">
                      <span>Estimated Switch Cost:</span>
                      <span className="text-amber-500 font-bold">
                        {calculateSwitchCost(load, config).total.toFixed(2)} A
                      </span>
                    </div>
                    <p className="leading-tight text-slate-600">
                      Higher priorities and inductive states elevate cost. Switches are only executed when balancing benefits exceed this cost threshold.
                    </p>
                  </div>

                </div>
              )}
            </div>
          );
        })}
      </div>

    </div>
  );
}
