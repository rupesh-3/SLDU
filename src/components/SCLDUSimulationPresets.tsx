import React from 'react';
import { Play, Pause, Zap, ZapOff, RefreshCw, Award, Home, Factory, Clock, AlertOctagon } from 'lucide-react';
import { SimulationConfig } from '../types';

interface SCLDUSimulationPresetsProps {
  currentPreset: 'RESIDENTIAL' | 'INDUSTRIAL';
  onChangePreset: (preset: 'RESIDENTIAL' | 'INDUSTRIAL') => void;
  config: SimulationConfig;
  onChangeConfig: (config: SimulationConfig) => void;
  isPaused: boolean;
  onTogglePause: () => void;
  onResetSimulation: () => void;
  onTriggerRandomSpike: () => void;
}

export default function SCLDUSimulationPresets({
  currentPreset,
  onChangePreset,
  config,
  onChangeConfig,
  isPaused,
  onTogglePause,
  onResetSimulation,
  onTriggerRandomSpike
}: SCLDUSimulationPresetsProps) {
  
  const toggleSCLDU = () => {
    onChangeConfig({
      ...config,
      unbalanced_system_mode: !config.unbalanced_system_mode
    });
  };

  const setSpeedMultiplier = (speed: number) => {
    onChangeConfig({
      ...config,
      speedMultiplier: speed
    });
  };

  return (
    <div className="bg-slate-900/50 border border-slate-800 rounded-sm p-3 shadow-md space-y-3 font-mono">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-1.5">
          <Award className="w-4 h-4 text-amber-400" />
          <h2 className="text-slate-200 font-bold tracking-wide text-xs">SIMULATION CONTROL SYSTEM</h2>
        </div>
        <div className="flex items-center gap-1">
          <span className="relative flex h-1.5 w-1.5">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isPaused ? 'bg-amber-400' : 'bg-emerald-400'}`}></span>
            <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${isPaused ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
          </span>
          <span className="text-[9px] text-slate-400 uppercase tracking-wider">
            {isPaused ? 'PAUSED' : 'LIVE'}
          </span>
        </div>
      </div>

      {/* Preset Target Sites */}
      <div className="space-y-1">
        <span className="text-[9px] text-slate-500 uppercase tracking-wider block">FACILITY TARGET TOPOLOGY</span>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => onChangePreset('RESIDENTIAL')}
            className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-sm text-[10px] font-bold tracking-wide border transition-all ${
              currentPreset === 'RESIDENTIAL'
                ? 'bg-cyan-500/10 border-cyan-500/50 text-cyan-300'
                : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <Home className="w-3.5 h-3.5 shrink-0" />
            <span>APARTMENT GRID</span>
          </button>
          
          <button
            onClick={() => onChangePreset('INDUSTRIAL')}
            className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-sm text-[10px] font-bold tracking-wide border transition-all ${
              currentPreset === 'INDUSTRIAL'
                ? 'bg-amber-500/10 border-amber-500/50 text-amber-300'
                : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <Factory className="w-3.5 h-3.5 shrink-0" />
            <span>PRECISION WORKS</span>
          </button>
        </div>
      </div>

      {/* Main Orchestration Toggle: SCLDU Enabled vs Disabled */}
      <div className="bg-slate-950/50 rounded-sm p-2.5 border border-slate-800/80">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5 min-w-0 pr-2">
            <span className="text-[10px] font-bold text-slate-200 block">SCLDU REAL-TIME BALANCER</span>
            <p className="text-[9px] text-slate-500 leading-tight">
              Toggles micro-relay re-assignment logic.
            </p>
          </div>
          <button
            onClick={toggleSCLDU}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-sm text-[10px] font-black tracking-wider transition-all ${
              !config.unbalanced_system_mode
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                : 'bg-rose-500 text-white hover:bg-rose-400'
            }`}
          >
            {!config.unbalanced_system_mode ? (
              <>
                <Zap className="w-3 h-3" />
                <span>ACTIVE</span>
              </>
            ) : (
              <>
                <ZapOff className="w-3 h-3" />
                <span>BYPASS</span>
              </>
            )}
          </button>
        </div>
        
        {config.unbalanced_system_mode && (
          <div className="mt-2 px-2 py-1 bg-rose-950/20 border border-rose-500/20 rounded-sm flex items-start gap-1">
            <AlertOctagon className="w-3 h-3 text-rose-400 shrink-0 mt-0.5" />
            <span className="text-[9px] text-rose-300 leading-tight">
              SCLDU bypassed. Hardwired static line connections active. Phase imbalance drift warning.
            </span>
          </div>
        )}
      </div>

      {/* Sim Controls */}
      <div className="space-y-1.5">
        <span className="text-[9px] text-slate-500 uppercase tracking-wider block">ENGINE SPEED & CLOCK CONTROLS</span>
        
        <div className="flex gap-2">
          {/* Pause/Play */}
          <button
            onClick={onTogglePause}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-sm text-[10px] font-bold transition-all ${
              isPaused
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{isPaused ? 'RUN SIM' : 'PAUSE'}</span>
          </button>

          {/* Reset */}
          <button
            onClick={onResetSimulation}
            className="px-2.5 py-1.5 rounded-sm text-[10px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
            title="Reset simulation to initial values"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Speed multiplier selection */}
        <div className="flex items-center justify-between bg-slate-950/40 p-1.5 rounded-sm border border-slate-800">
          <span className="text-[9px] text-slate-400">ACCELERATION STATE:</span>
          <div className="flex gap-1">
            {([1, 5, 10, 25] as const).map((speed) => (
              <button
                key={speed}
                onClick={() => setSpeedMultiplier(speed)}
                className={`px-1.5 py-0.5 text-[9px] font-mono font-bold rounded-sm transition-colors ${
                  config.speedMultiplier === speed
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {speed}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dynamic Grid Perturbation triggers */}
      <div className="space-y-1.5 pt-0.5">
        <span className="text-[9px] text-slate-500 uppercase tracking-wider block">GRID STRESS INJECTION</span>
        <div className="flex flex-col gap-1.5">
          <button
            onClick={onTriggerRandomSpike}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm text-[10px] font-bold bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
          >
            <Clock className="w-3.5 h-3.5 animate-spin" />
            <span>SIMULATE INRUSH TRANSIENT</span>
          </button>
          
          <p className="text-[8px] text-slate-500 leading-normal text-center">
            Simulates dynamic reactive load steps (e.g. induction furnace or compressor motor inrush) to evaluate zero-cross switching response.
          </p>
        </div>
      </div>
    </div>
  );
}
