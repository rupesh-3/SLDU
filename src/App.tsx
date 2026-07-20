import React, { useState, useEffect, useRef } from 'react';
import { SubPanel, SCLDULoad, Building, LogEntry, SimulationConfig } from './types';
import { 
  generateResidentialPreset, 
  generateIndustrialPreset, 
  recalculateSubPanelCurrents, 
  runLocalControlLoop, 
  runBuildingCoordinationLoop,
  LINE_VOLTAGE
} from './algorithm';

// Import our sub-components
import SCLDUMetrics from './components/SCLDUMetrics';
import SCLDUSubPanelCard from './components/SCLDUSubPanelCard';
import SCLDUSimulationPresets from './components/SCLDUSimulationPresets';
import SCLDUBalanceChart from './components/SCLDUBalanceChart';
import SCLDUActiveSwitchLogs from './components/SCLDUActiveSwitchLogs';

// Import Lucide icons
import { Zap, Shield, HelpCircle, Server, Award, AlertTriangle, ListFilter, Activity } from 'lucide-react';

interface ChartDataPoint {
  tick: number;
  L1: number;
  L2: number;
  L3: number;
}

export default function App() {
  // 1. Simulation Config State
  const [config, setConfig] = useState<SimulationConfig>({
    speedMultiplier: 5, // default 5x acceleration
    safety_margin_factor: 1.30, // threshold bias
    local_imbalance_threshold: 4.5, // minimum unbalanced Amps before SCLDU acts
    unbalanced_system_mode: false, // SCLDU active by default
    billing_window_peak_limit: 80, // Contract peak limit in kW
    electricity_tariff_per_kwh: 0.16, // Typical USD Tariff
    demand_charge_multiplier: 14.50 // USD per peak kW charge
  });

  // 2. Preset & Panel Topology States
  const [currentPreset, setCurrentPreset] = useState<'RESIDENTIAL' | 'INDUSTRIAL'>('RESIDENTIAL');
  const [subpanels, setSubpanels] = useState<SubPanel[]>([]);
  const [building, setBuilding] = useState<Building>({
    subpanels: [],
    total_effective_load_kwh_today: 0,
    total_effective_load_by_line: { L1: 0, L2: 0, L3: 0 },
    building_imbalance_score: 0,
    demand_peak_kw_this_billing_window: 0,
    max_allowed_peak_kw: 80,
    time_of_day_profile: { L1: [], L2: [], L3: [] }
  });

  // 3. Execution Control & Telemetry History States
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [currentTick, setCurrentTick] = useState<number>(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [history, setHistory] = useState<ChartDataPoint[]>([]);

  // Keep a reference to the latest logs/states for safe async callback references
  const subpanelsRef = useRef<SubPanel[]>([]);
  const buildingRef = useRef<Building | null>(null);
  const logsRef = useRef<LogEntry[]>([]);

  // 4. Seeding/Reset Function
  const initializeSimulation = (preset: 'RESIDENTIAL' | 'INDUSTRIAL') => {
    const freshPanels = preset === 'RESIDENTIAL' ? generateResidentialPreset() : generateIndustrialPreset();
    
    // Force immediate recalculation of line-level currents
    freshPanels.forEach(p => recalculateSubPanelCurrents(p));

    const initialL1 = freshPanels.reduce((sum, p) => sum + p.lines.L1.instantaneous_current, 0);
    const initialL2 = freshPanels.reduce((sum, p) => sum + p.lines.L2.instantaneous_current, 0);
    const initialL3 = freshPanels.reduce((sum, p) => sum + p.lines.L3.instantaneous_current, 0);
    
    const initialBuilding: Building = {
      subpanels: freshPanels,
      total_effective_load_kwh_today: 0.15, // start with slight baseline
      total_effective_load_by_line: { L1: initialL1, L2: initialL2, L3: initialL3 },
      building_imbalance_score: Math.max(initialL1, initialL2, initialL3) - Math.min(initialL1, initialL2, initialL3),
      demand_peak_kw_this_billing_window: ((initialL1 + initialL2 + initialL3) * LINE_VOLTAGE) / 1000,
      max_allowed_peak_kw: preset === 'RESIDENTIAL' ? 80 : 150, // higher peak limit for industrial
      time_of_day_profile: { L1: [], L2: [], L3: [] }
    };

    setSubpanels(freshPanels);
    setBuilding(initialBuilding);
    setCurrentTick(0);
    setLogs([
      {
        id: 'init',
        timestamp: Date.now(),
        type: 'SYSTEM',
        subpanelId: 'GATEWAY',
        subpanelName: 'System Gateway',
        message: `SCLDU Micro-Controller initialized for ${preset === 'RESIDENTIAL' ? 'Apartment Complex Grid' : 'Precision Metal Works Floor'} topology.`
      }
    ]);

    // Pre-populate beautiful historical points so chart starts full of life
    const preHistory: ChartDataPoint[] = [];
    for (let i = 40; i >= 0; i--) {
      // Simulate historical packing close together (balanced) or drifted (unbalanced)
      const baseL1 = initialL1 + (Math.sin(i / 5) * 5);
      const baseL2 = initialL2 + (Math.cos(i / 4) * 4);
      const baseL3 = initialL3 + (Math.sin(i / 3) * 6);
      
      const isUnbalanced = config.unbalanced_system_mode;
      const driftL1 = isUnbalanced ? baseL1 * 1.3 : baseL1;
      const driftL2 = isUnbalanced ? baseL2 * 0.8 : baseL2;
      const driftL3 = isUnbalanced ? baseL3 * 0.95 : baseL3;

      preHistory.push({
        tick: -i,
        L1: Math.max(5, driftL1),
        L2: Math.max(5, driftL2),
        L3: Math.max(5, driftL3)
      });
    }
    setHistory(preHistory);
  };

  // Run initial setup on boot
  useEffect(() => {
    initializeSimulation('RESIDENTIAL');
  }, []);

  // Update refs on change to keep intervals safe from stale closures
  useEffect(() => {
    subpanelsRef.current = subpanels;
  }, [subpanels]);

  useEffect(() => {
    buildingRef.current = building;
  }, [building]);

  useEffect(() => {
    logsRef.current = logs;
  }, [logs]);

  // 5. Central Simulation Tick Loop
  useEffect(() => {
    if (isPaused) return;

    // Adjust real-world execution delay based on speed multiplier
    // e.g., 100ms base tick duration
    const intervalMs = Math.max(30, 100 / config.speedMultiplier);

    const timer = setInterval(() => {
      setCurrentTick(prev => prev + 1);

      // Create local deep copies of states to manipulate during this tick step
      const updatedSubpanels = JSON.parse(JSON.stringify(subpanelsRef.current)) as SubPanel[];
      const updatedBuilding = JSON.parse(JSON.stringify(buildingRef.current)) as Building;
      const newLogs: LogEntry[] = [];
      const nowMs = Date.now();

      // Step A: Fluctuuate load currents slightly to simulate physical reality
      updatedSubpanels.forEach((panel) => {
        // If controller fault is active, panel does not communicate or fluctuate
        if (panel.faultState === 'CONTROLLER_FAULT') return;

        panel.loads.forEach((load) => {
          // If load has a custom override or sensor error, skip random noise
          if (load.manualCurrentOverride !== null || load.faultState === 'SENSOR_ERROR') return;

          // Minor random walk noise (+/- 4% of original rated current)
          const baseNoise = (Math.random() - 0.5) * 0.08 * load.rated_current;
          let targetCurrent = load.instantaneous_current + baseNoise;

          // Keep within reasonable operational boundary
          targetCurrent = Math.max(0.2, Math.min(load.rated_current * 1.1, targetCurrent));
          load.instantaneous_current = parseFloat(targetCurrent.toFixed(2));
        });
      });

      // Step B: Calculate energy consumption (kWh) consumed during this 100ms step
      // Aggregate building loads
      let currentL1 = 0;
      let currentL2 = 0;
      let currentL3 = 0;

      updatedSubpanels.forEach((panel) => {
        // Enforce physical currents recalculation
        recalculateSubPanelCurrents(panel);

        currentL1 += panel.lines.L1.instantaneous_current;
        currentL2 += panel.lines.L2.instantaneous_current;
        currentL3 += panel.lines.L3.instantaneous_current;

        // Calculate energy per load
        panel.loads.forEach((load) => {
          if (load.state !== 'IDLE' && load.faultState !== 'SENSOR_ERROR') {
            const current = load.manualCurrentOverride !== null ? load.manualCurrentOverride : load.instantaneous_current;
            const powerKw = (current * LINE_VOLTAGE) / 1000;
            // 100ms is 0.1s. Energy (kWh) = Power(kW) * Time(hours)
            const hoursInTick = 0.1 / 3600;
            const energyKwh = powerKw * hoursInTick;
            
            load.energy_accumulator_kwh += energyKwh;
            updatedBuilding.total_effective_load_kwh_today += energyKwh;
          }
        });
      });

      updatedBuilding.total_effective_load_by_line.L1 = currentL1;
      updatedBuilding.total_effective_load_by_line.L2 = currentL2;
      updatedBuilding.total_effective_load_by_line.L3 = currentL3;
      updatedBuilding.building_imbalance_score = Math.max(currentL1, currentL2, currentL3) - Math.min(currentL1, currentL2, currentL3);

      const totalKw = ((currentL1 + currentL2 + currentL3) * LINE_VOLTAGE) / 1000;
      if (totalKw > updatedBuilding.demand_peak_kw_this_billing_window) {
        updatedBuilding.demand_peak_kw_this_billing_window = totalKw;
      }

      // Step C: Execute Gateway Coordination Loop (Every 40 ticks = 4.0 seconds of sim time)
      if (currentTick % 40 === 0) {
        const gatewayLog = runBuildingCoordinationLoop(updatedBuilding, config, nowMs);
        if (gatewayLog) {
          newLogs.push(gatewayLog);
        }
      }

      // Step D: Execute Local subpanel microprocessor loops with staggered tick offsets
      // Staggering prevents simultaneous conflicting shifts
      if (!config.unbalanced_system_mode) {
        updatedSubpanels.forEach((subpanel, index) => {
          // Stagger: Panel 0 at ticks ending in 0, Panel 1 at 10, Panel 2 at 20, Panel 3 at 30
          const evaluationOffset = index * 10;
          if ((currentTick + evaluationOffset) % 40 === 0) {
            const switchLog = runLocalControlLoop(subpanel, updatedBuilding, config, nowMs);
            if (switchLog) {
              newLogs.push(switchLog);
            }
          }
        });
      }

      // Step E: Store historical tick points for chart plotting (Every 10 ticks = 1 second)
      if (currentTick % 10 === 0) {
        setHistory(prev => {
          const updatedHistory = [...prev, {
            tick: currentTick,
            L1: currentL1,
            L2: currentL2,
            L3: currentL3
          }];
          // Keep sliding window size of 40 points
          if (updatedHistory.length > 40) {
            updatedHistory.shift();
          }
          return updatedHistory;
        });
      }

      // Apply updates to React states
      setSubpanels(updatedSubpanels);
      setBuilding(updatedBuilding);
      if (newLogs.length > 0) {
        setLogs(prev => [...prev, ...newLogs].slice(-100)); // keep last 100 logs
      }

    }, intervalMs);

    return () => clearInterval(timer);
  }, [isPaused, currentTick, config, currentPreset]);

  // 6. Interactive State Handlers
  const handleUpdateLoad = (subpanelId: string, loadId: string, updates: Partial<SCLDULoad>) => {
    setSubpanels(prev => prev.map(panel => {
      if (panel.id !== subpanelId) return panel;
      
      const newLoads = panel.loads.map(load => {
        if (load.id !== loadId) return load;

        // Create log entry for manual interactive triggers
        let logMessage = '';
        if (updates.manualCurrentOverride !== undefined && updates.manualCurrentOverride !== null) {
          logMessage = `User overrode current draw of ${load.name} to ${updates.manualCurrentOverride}A.`;
        } else if (updates.manualCurrentOverride === null) {
          logMessage = `User cleared manual slider override for ${load.name}. Reverting to baseline rating.`;
        } else if (updates.isLocked !== undefined) {
          logMessage = `User manually ${updates.isLocked ? 'LOCKED' : 'UNLOCKED'} phase mapping for ${load.name}.`;
        } else if (updates.faultState === 'SSR_FAIL_CLOSED') {
          logMessage = `ALERT: Dynamic simulation triggered physical SSR FAIL-CLOSED fault on ${load.name}. Load stuck on L1!`;
        } else if (updates.faultState === 'NONE') {
          logMessage = `SYSTEM: User repaired SSR fail-closed fault on ${load.name}. Zero-crossing recalibrated.`;
        }

        if (logMessage) {
          setLogs(prevLogs => [...prevLogs, {
            id: Math.random().toString(36).substr(2, 9),
            timestamp: Date.now(),
            type: updates.faultState && updates.faultState !== 'NONE' ? 'FAULT' : 'SYSTEM',
            subpanelId: panel.id,
            subpanelName: panel.name,
            loadId: load.id,
            loadName: load.name,
            message: logMessage
          }].slice(-100));
        }

        return { ...load, ...updates };
      });

      const updatedPanel = { ...panel, loads: newLoads };
      recalculateSubPanelCurrents(updatedPanel);
      return updatedPanel;
    }));
  };

  const handleUpdateSubPanel = (subpanelId: string, updates: Partial<SubPanel>) => {
    setSubpanels(prev => prev.map(panel => {
      if (panel.id !== subpanelId) return panel;

      let logMessage = '';
      if (updates.faultState === 'GATEWAY_COMM_LOST') {
        logMessage = `ALERT: Central gateway lost telemetry heartbeat from SCLDU sub-panel [${panel.name}]. Operating on isolated local balancing fallback.`;
      } else if (updates.faultState === 'CONTROLLER_FAULT') {
        logMessage = `CRITICAL EXTREME: Micro-controller fault detected on SCLDU [${panel.name}]. Halting all SSR changeovers and tripping mechanical backups!`;
      } else if (updates.faultState === 'NONE') {
        logMessage = `SYSTEM: Reset SCLDU panel [${panel.name}]. Micro-controller rebooted and gateway handshake established.`;
      }

      if (logMessage) {
        setLogs(prevLogs => [...prevLogs, {
          id: Math.random().toString(36).substr(2, 9),
          timestamp: Date.now(),
          type: updates.faultState && updates.faultState !== 'NONE' ? 'FAULT' : 'SYSTEM',
          subpanelId: panel.id,
          subpanelName: panel.name,
          message: logMessage
        }].slice(-100));
      }

      return { ...panel, ...updates };
    }));
  };

  // Stress-tester trigger: injects a heavy transient spike to make the algorithm re-balance
  const triggerRandomSpike = () => {
    if (subpanels.length === 0) return;
    
    // Choose a random subpanel and a random flexible load (priority > 6)
    const flexibleLoads: { panelId: string; load: SCLDULoad }[] = [];
    subpanels.forEach(p => {
      if (p.faultState === 'CONTROLLER_FAULT') return;
      p.loads.forEach(l => {
        if (l.priority >= 6 && l.faultState === 'NONE') {
          flexibleLoads.push({ panelId: p.id, load: l });
        }
      });
    });

    if (flexibleLoads.length === 0) return;
    const randomLoadIndex = Math.floor(Math.random() * flexibleLoads.length);
    const target = flexibleLoads[randomLoadIndex];

    // Spike the current up to 2.5x of rated current to simulate immediate appliance load spike
    const spikeCurrent = parseFloat((target.load.rated_current * (1.5 + Math.random() * 1.0)).toFixed(1));
    
    setLogs(prev => [...prev, {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: Date.now(),
      type: 'SWITCH',
      subpanelId: target.panelId,
      subpanelName: subpanels.find(p => p.id === target.panelId)?.name || 'Panel',
      loadId: target.load.id,
      loadName: target.load.name,
      message: `SIM_PERTURBATION: Dynamic load spike inprogress! User switched on heavy duty appliances on ${target.load.name} (${spikeCurrent}A draw).`
    }].slice(-100));

    handleUpdateLoad(target.panelId, target.load.id, { manualCurrentOverride: spikeCurrent });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-3 md:p-4 flex flex-col font-sans relative antialiased select-none">
      
      {/* Background glowing gradients for high-tech dashboard feel */}
      <div className="absolute top-0 left-1/4 w-[400px] h-[400px] bg-cyan-900/5 rounded-full filter blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-10 right-1/4 w-[300px] h-[300px] bg-amber-900/5 rounded-full filter blur-[120px] pointer-events-none"></div>

      {/* Header Panel */}
      <header className="flex flex-col md:flex-row items-start md:items-center justify-between border-b border-slate-800 pb-3 mb-4 gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="bg-cyan-500/10 border border-cyan-500/30 p-1.5 rounded-sm text-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.1)]">
              <Zap className="w-4 h-4 fill-cyan-400 stroke-none animate-pulse" />
            </div>
            <div>
              <h1 className="text-sm md:text-base font-black tracking-wider text-slate-100 font-mono uppercase">
                SCLDU REAL-TIME DYNAMIC PHASE BALANCER
              </h1>
              <p className="text-[10px] text-slate-400 font-medium font-mono uppercase mt-0.5">
                SMART PHASING &amp; LOAD ORCHESTRATION PLATFORM
              </p>
            </div>
          </div>
        </div>

        {/* Global status pill list */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="bg-slate-900/50 border border-slate-800 rounded-sm px-2 py-1 flex items-center gap-1.5 text-[10px] font-mono">
            <span className="text-slate-500 uppercase">TOPOLOGY:</span>
            <span className="text-cyan-400 font-bold">{currentPreset === 'RESIDENTIAL' ? 'APARTMENTS' : 'PRECISION SHOP'}</span>
          </div>

          <div className="bg-slate-900/50 border border-slate-800 rounded-sm px-2 py-1 flex items-center gap-1.5 text-[10px] font-mono">
            <span className="text-slate-500 uppercase">SCLDU BALANCER:</span>
            <span className={`font-bold ${config.unbalanced_system_mode ? 'text-rose-500' : 'text-emerald-400'}`}>
              {config.unbalanced_system_mode ? 'BYPASS' : 'NOMINAL'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Stats Row */}
      <section className="mb-4">
        <SCLDUMetrics building={building} config={config} />
      </section>

      {/* Main Grid: SubPanels and Control Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start mb-4">
        
        {/* Left Column (2/3 width on large screens): SubPanels Grid */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-850 pb-1">
            <div className="flex items-center gap-1.5">
              <ListFilter className="w-4 h-4 text-cyan-400" />
              <h2 className="text-slate-300 font-bold tracking-wider text-[11px] uppercase font-mono">SCLDU MICROPROCESSOR SUB-PANELS</h2>
            </div>
            <span className="text-[9px] text-slate-500 font-mono uppercase hidden sm:inline">
              Interactive load sliders, fault injectors &amp; phase locks
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {subpanels.map((panel) => (
              <SCLDUSubPanelCard
                key={panel.id}
                subpanel={panel}
                config={config}
                onUpdateLoad={handleUpdateLoad}
                onUpdateSubPanel={handleUpdateSubPanel}
                now={Date.now()}
              />
            ))}
          </div>
        </div>

        {/* Right Column (1/3 width on large screens): Presets & Visual Charts */}
        <div className="space-y-4">
          <SCLDUSimulationPresets
            currentPreset={currentPreset}
            onChangePreset={(preset) => {
              setCurrentPreset(preset);
              initializeSimulation(preset);
            }}
            config={config}
            onChangeConfig={setConfig}
            isPaused={isPaused}
            onTogglePause={() => setIsPaused(!isPaused)}
            onResetSimulation={() => initializeSimulation(currentPreset)}
            onTriggerRandomSpike={triggerRandomSpike}
          />

          <SCLDUBalanceChart
            history={history}
            config={config}
            maxPeakKw={building.max_allowed_peak_kw}
          />
        </div>

      </section>

      {/* Bottom Section: Active Logs and Explainer */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Logs Terminal (2/3 width) */}
        <div className="lg:col-span-2">
          <SCLDUActiveSwitchLogs 
            logs={logs} 
            onClearLogs={() => setLogs([])}
          />
        </div>

        {/* Dynamic Explainer Cards (1/3 width) */}
        <div className="bg-slate-900/50 border border-slate-800 rounded-sm p-4 shadow-md space-y-3 font-mono">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
            <Award className="w-4 h-4 text-cyan-400" />
            <h3 className="text-slate-200 font-bold tracking-wider text-[11px] uppercase">STAKEHOLDER BRIEFING DECK</h3>
          </div>

          <div className="space-y-3 text-[11px] text-slate-400">
            <div className="space-y-0.5">
              <span className="text-cyan-400 font-bold block">1. SCLDU PHYSICAL SYSTEM</span>
              <p className="leading-normal font-light">
                Installed at individual service meters. High-speed zero-cross solid-state relays shift loads in under 25ms, avoiding physical sparks, relays friction, or appliance dropouts.
              </p>
            </div>

            <div className="space-y-0.5">
              <span className="text-amber-400 font-bold block">2. BILLING EFFICIENCY</span>
              <p className="leading-normal font-light">
                Power companies assess massive demand peak charges based on the single highest-drawn phase. Dynamic SCLDU balancing flattens peak consumption across all phases, slashing utility overheads.
              </p>
            </div>

            <div className="space-y-0.5">
              <span className="text-emerald-400 font-bold block">3. STABILITY CONTROL</span>
              <p className="leading-normal font-light">
                To prevent rapid relay thrashing, SCLDU runs a multi-factor hysteresis equation where load transfers are locked out unless imbalance benefits strictly exceed disruption penalty thresholds.
              </p>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
}
