import React from 'react';
import { Building, SimulationConfig } from '../types';
import { Shield, Zap, TrendingUp, AlertTriangle, Coins, DollarSign } from 'lucide-react';

interface SCLDUMetricsProps {
  building: Building;
  config: SimulationConfig;
}

export default function SCLDUMetrics({ building, config }: SCLDUMetricsProps) {
  // Compute metrics
  const l1 = building.total_effective_load_by_line.L1;
  const l2 = building.total_effective_load_by_line.L2;
  const l3 = building.total_effective_load_by_line.L3;
  const maxPhase = Math.max(l1, l2, l3);
  const minPhase = Math.min(l1, l2, l3);
  const imbalance = building.building_imbalance_score;

  // Real-time Power draws in kW
  const totalAmps = l1 + l2 + l3;
  const realTimePowerKw = (totalAmps * 230) / 1000;
  
  // Peak demand
  const peakKw = building.demand_peak_kw_this_billing_window;
  const limitKw = building.max_allowed_peak_kw;
  const peakUtilizationPercent = (peakKw / limitKw) * 100;

  // Let's calculate the simulation's comparative metrics
  // In an UNBALANCED system, peak kW is significantly higher because the peak phase sets the thermal load
  // and the building utility uses the highest drawn phase to size the service breaker and demand charge.
  // We model: Unbalanced Peak kW is roughly 25-40% higher than the SCLDU balanced Peak kW.
  const simulatedUnbalancedPeakKw = peakKw * (config.unbalanced_system_mode ? 1.0 : 1.35);
  
  // Cumulative Costing
  const energyConsumedKwh = building.total_effective_load_kwh_today;
  const activeTariff = config.electricity_tariff_per_kwh; // e.g. $0.15 / kWh
  const baseEnergyCost = energyConsumedKwh * activeTariff;

  // Demand charges are assessed based on peak kW
  // Penalty for exceeding limit is heavy
  const demandChargeRate = config.demand_charge_multiplier; // e.g., $12.00 per kW
  const sclduDemandCharge = peakKw * demandChargeRate;
  const unbalancedDemandCharge = simulatedUnbalancedPeakKw * demandChargeRate;

  // Savings
  const savedDemandCharge = unbalancedDemandCharge - sclduDemandCharge;
  const savingsPercent = simulatedUnbalancedPeakKw > 0 ? (savedDemandCharge / unbalancedDemandCharge) * 100 : 0;

  // Determine alert status
  const isOverPeakLimit = peakKw > limitKw;
  const isNearPeakLimit = peakKw > limitKw * 0.85;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
      
      {/* 1. Real-time Imbalance Card */}
      <div className="bg-slate-900/50 border border-slate-800 rounded-sm p-3 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-slate-500 tracking-wider">BUILDING IMBALANCE</span>
          <Shield className={`w-4 h-4 ${imbalance < 10 ? 'text-emerald-400' : imbalance < 25 ? 'text-amber-400' : 'text-rose-500'}`} />
        </div>
        <div className="mt-2">
          <div className="flex items-end gap-1.5">
            <span className="text-3xl font-bold text-white tracking-tight leading-none">{imbalance.toFixed(1)}</span>
            <span className="text-xs text-slate-400 font-normal pb-0.5">A</span>
          </div>
          {/* Custom Glowing Progress Indicator */}
          <div className="w-full h-1 bg-slate-800 mt-2">
            <div 
              className={`h-full transition-all duration-500 ${
                imbalance < 10 ? 'bg-emerald-500 shadow-[0_0_10px_#10b981]' : imbalance < 25 ? 'bg-amber-500 shadow-[0_0_10px_#f59e0b]' : 'bg-rose-500 shadow-[0_0_10px_#ef4444]'
              }`}
              style={{ width: `${Math.min(100, (imbalance / 30) * 100)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center gap-1">
            <div className={`w-1.5 h-1.5 rounded-sm ${
              imbalance < 10 ? 'bg-emerald-500 animate-pulse' : imbalance < 25 ? 'bg-amber-500' : 'bg-rose-500 animate-ping'
            }`} />
            <span className="text-[9px] text-slate-400 uppercase tracking-tight">
              {imbalance < 10 ? 'OPTIMAL BALANCED' : imbalance < 25 ? 'MINOR DIVERG' : 'SEVERE UNBALANCED'}
            </span>
          </div>
        </div>
        <div className="mt-2.5 pt-2 border-t border-slate-800 text-[9px] text-slate-500 leading-normal">
          Δ max phase <span className="text-slate-300">{maxPhase.toFixed(0)}A</span> to min phase <span className="text-slate-300">{minPhase.toFixed(0)}A</span>.
        </div>
      </div>

      {/* 2. Active Power & Demand Peak */}
      <div className="bg-slate-900/50 border border-slate-800 rounded-sm p-3 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-slate-500 tracking-wider">REAL-TIME DRAW</span>
          <Zap className="w-4 h-4 text-amber-400" />
        </div>
        <div className="mt-2">
          <div className="flex items-end gap-1.5">
            <span className="text-3xl font-bold text-white tracking-tight leading-none">{realTimePowerKw.toFixed(1)}</span>
            <span className="text-xs text-slate-400 font-normal pb-0.5">kW</span>
          </div>
          <div className="mt-2 text-[9px] text-slate-400 flex justify-between">
            <span className="text-slate-500">PEAK DEMAND:</span>
            <span className="text-slate-200 font-bold">{peakKw.toFixed(1)} kW</span>
          </div>
        </div>
        <div className="mt-2.5 pt-2 border-t border-slate-800">
          <div className="flex justify-between text-[9px] text-slate-500 mb-1">
            <span>LIMIT: {limitKw} kW</span>
            <span className={isOverPeakLimit ? 'text-rose-400 font-bold' : isNearPeakLimit ? 'text-amber-400 font-bold' : 'text-slate-400'}>
              {peakUtilizationPercent.toFixed(0)}%
            </span>
          </div>
          <div className="w-full bg-slate-800 h-1 overflow-hidden">
            <div 
              className={`h-full transition-all duration-300 ${
                isOverPeakLimit ? 'bg-rose-500 shadow-[0_0_8px_#ef4444]' : isNearPeakLimit ? 'bg-amber-500 shadow-[0_0_8px_#f59e0b]' : 'bg-cyan-500 shadow-[0_0_8px_#06b6d4]'
              }`}
              style={{ width: `${Math.min(100, peakUtilizationPercent)}%` }}
            />
          </div>
        </div>
      </div>

      {/* 3. Cumulative Billing & Savings */}
      <div className="bg-slate-900/50 border border-slate-800 rounded-sm p-3 flex flex-col justify-between col-span-1 md:col-span-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-slate-500 tracking-wider">FINANCIAL PERFORMANCE PROJECTION</span>
          <Coins className="w-4 h-4 text-emerald-400" />
        </div>
        
        <div className="grid grid-cols-2 gap-3 mt-2">
          <div>
            <span className="text-[9px] text-slate-500 block uppercase">Energy Consumed</span>
            <div className="flex items-end gap-1">
              <span className="text-xl font-bold text-white leading-none">{energyConsumedKwh.toFixed(2)}</span>
              <span className="text-[10px] text-slate-500">kWh</span>
            </div>
            <span className="text-[8px] text-slate-400 block mt-1">
              Tariff: <span className="text-slate-200">${activeTariff.toFixed(2)}/kWh</span>
            </span>
          </div>

          <div>
            <span className="text-[9px] text-emerald-500 flex items-center gap-0.5 font-bold uppercase">
              <TrendingUp className="w-3 h-3" /> Demand Savings
            </span>
            <div className="flex items-end gap-1">
              <span className="text-xl font-bold text-emerald-400 leading-none">
                ${(config.unbalanced_system_mode ? 0 : savedDemandCharge).toFixed(2)}
              </span>
            </div>
            <span className="text-[8px] text-slate-400 block mt-1">
              {config.unbalanced_system_mode ? (
                <span className="text-rose-400 font-semibold">SCLDU Bypassed</span>
              ) : (
                <span>Peak surcharge reduced by <strong className="text-emerald-400">{savingsPercent.toFixed(0)}%</strong></span>
              )}
            </span>
          </div>
        </div>

        {/* Dynamic breakdown footer */}
        <div className="mt-2.5 pt-2 border-t border-slate-800 grid grid-cols-2 gap-2 text-[9px] text-slate-500">
          <div className="flex justify-between pr-2 border-r border-slate-800">
            <span>SCLDU SURCHARGE:</span>
            <span className="text-emerald-400 font-bold">${sclduDemandCharge.toFixed(1)}</span>
          </div>
          <div className="flex justify-between pl-2">
            <span>RAW SURCHARGE:</span>
            <span className="text-rose-400 font-bold">${unbalancedDemandCharge.toFixed(1)}</span>
          </div>
        </div>

      </div>

    </div>
  );
}
