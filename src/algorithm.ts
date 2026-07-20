import { SCLDULoad, PhaseLine, SubPanel, Building, LogEntry, SimulationConfig, LoadType } from './types';

// Enforce standard line voltage
export const LINE_VOLTAGE = 230;

/**
 * Calculates the cost of switching a specific load to a different phase.
 * Expressed in equivalent amperes of balancing penalty to allow direct comparison.
 */
export function calculateSwitchCost(
  load: SCLDULoad, 
  config: SimulationConfig
): {
  total: number;
  deadTimeCost: number;
  relayWearCost: number;
  transientRiskCost: number;
  disruptionCost: number;
} {
  const current = load.instantaneous_current;

  // 1. Dead-time energy loss cost
  // Energy "lost" during break-before-make. Scaled to equivalent imbalance impact.
  // Larger currents and longer dead times create more physical disruption and power sag.
  const deadTimeCost = (current * LINE_VOLTAGE * (load.switch_dead_time_ms / 1000)) * 0.05;

  // 2. Relay wear cost
  // Amortized cost of switching, increases exponentially if switched too frequently in the last hour
  const relayWearBase = 0.4;
  const relayWearCost = relayWearBase + Math.pow(load.switch_count_last_hour, 1.5) * 0.15;

  // 3. Transient risk penalty
  // Inductive loads have high inrush currents (up to 5-7x) which strain the relays and cause sags.
  // Electronic loads have inrush charging currents. Resistive loads have minimal transient risk.
  let transientRiskCost = 0.1;
  if (load.load_type === 'INDUCTIVE') {
    transientRiskCost = 2.5; // High risk of arcing and sags
  } else if (load.load_type === 'ELECTRONIC') {
    transientRiskCost = 1.0; // Moderate risk due to capacitor inrush
  }

  // 4. Disruption penalty based on load priority
  // Priority 1: Critical (e.g., servers, medical, high safety). Penalty is huge to prevent switching.
  // Priority 10: Highly flexible (e.g., water heater, EV charger, resistive loads). Penalty is tiny.
  const disruptionCost = Math.max(0, (11 - load.priority) * 1.5);

  const total = deadTimeCost + relayWearCost + transientRiskCost + disruptionCost;

  return {
    total,
    deadTimeCost,
    relayWearCost,
    transientRiskCost,
    disruptionCost
  };
}

/**
 * Calculates the benefit of shifting a load to a target line.
 * Expressed in Amperes of imbalance reduction.
 */
export function calculateSwitchBenefit(
  load: SCLDULoad,
  targetPhase: 'L1' | 'L2' | 'L3',
  subpanel: SubPanel,
  building: Building,
  now: number
): {
  total: number;
  localReduction: number;
  globalReduction: number;
  oscillationPenalty: number;
  gatewayBiasBenefit: number;
} {
  const current = load.instantaneous_current;
  const currentPhase = load.current_phase;

  if (currentPhase === targetPhase) {
    return { total: 0, localReduction: 0, globalReduction: 0, oscillationPenalty: 0, gatewayBiasBenefit: 0 };
  }

  // 1. Local Imbalance Reduction
  const oldLocalImbalance = subpanel.imbalance_score;
  
  // Simulate local move
  const localL1 = subpanel.lines.L1.instantaneous_current;
  const localL2 = subpanel.lines.L2.instantaneous_current;
  const localL3 = subpanel.lines.L3.instantaneous_current;

  let newL1 = localL1;
  let newL2 = localL2;
  let newL3 = localL3;

  // Remove from current phase
  if (currentPhase === 'L1') newL1 -= current;
  else if (currentPhase === 'L2') newL2 -= current;
  else if (currentPhase === 'L3') newL3 -= current;

  // Add to target phase
  if (targetPhase === 'L1') newL1 += current;
  else if (targetPhase === 'L2') newL2 += current;
  else if (targetPhase === 'L3') newL3 += current;

  const newLocalImbalance = Math.max(newL1, newL2, newL3) - Math.min(newL1, newL2, newL3);
  const localReduction = oldLocalImbalance - newLocalImbalance;

  // 2. Global (Building-wide) Imbalance Reduction
  const oldGlobalImbalance = building.building_imbalance_score;

  const globL1 = building.total_effective_load_by_line.L1;
  const globL2 = building.total_effective_load_by_line.L2;
  const globL3 = building.total_effective_load_by_line.L3;

  let newGlobL1 = globL1;
  let newGlobL2 = globL2;
  let newGlobL3 = globL3;

  if (currentPhase === 'L1') newGlobL1 -= current;
  else if (currentPhase === 'L2') newGlobL2 -= current;
  else if (currentPhase === 'L3') newGlobL3 -= current;

  if (targetPhase === 'L1') newGlobL1 += current;
  else if (targetPhase === 'L2') newGlobL2 += current;
  else if (targetPhase === 'L3') newGlobL3 += current;

  const newGlobalImbalance = Math.max(newGlobL1, newGlobL2, newGlobL3) - Math.min(newGlobL1, newGlobL2, newGlobL3);
  const globalReduction = oldGlobalImbalance - newGlobalImbalance;

  // 3. Oscillation Penalty
  // Prevent thrashing. If a load switched very recently, penalize it heavily.
  const timeSinceSwitch = now - load.last_switch_time;
  const hysteresisPeriod = (11 - load.priority) * 8000 + 10000; // Priority 1 has massive hysteresis, Priority 10 has less.
  let oscillationPenalty = 0;
  if (timeSinceSwitch < hysteresisPeriod) {
    // Huge exponential penalty to block rapid double-switching
    oscillationPenalty = Math.max(10, (1 - timeSinceSwitch / hysteresisPeriod) * 25);
  }

  // 4. Gateway Bias Benefit
  // Pushed down from the Gateway coordination loop. If Gateway is trying to unload current phase
  // and load target phase, add the soft-target bias to the benefit score.
  const sourceBias = subpanel.soft_target[currentPhase] || 0; // Negative means overloaded at gateway level
  const targetBias = subpanel.soft_target[targetPhase] || 0; // Positive means underloaded/encouraged
  
  // High current loads get a higher bias bonus since they move more bulk energy
  const gatewayBiasBenefit = (targetBias - sourceBias) * (current / 5.0);

  // Weighted total benefit
  // benefit = LocalImbalanceWeight * LocalReduction + GlobalImbalanceWeight * GlobalReduction + GatewayBias - OscillationPenalty
  const total = (localReduction * 1.0) + (globalReduction * 0.4) + gatewayBiasBenefit - oscillationPenalty;

  return {
    total,
    localReduction,
    globalReduction,
    oscillationPenalty,
    gatewayBiasBenefit
  };
}

/**
 * Recalculates real-time phase currents for a SubPanel based on active loads.
 */
export function recalculateSubPanelCurrents(subpanel: SubPanel): void {
  // Clear instantaneous current
  subpanel.lines.L1.instantaneous_current = 0;
  subpanel.lines.L2.instantaneous_current = 0;
  subpanel.lines.L3.instantaneous_current = 0;

  subpanel.loads.forEach(load => {
    // If load is not idle and has no sensor error, add its current to its phase
    if (load.state !== 'IDLE' && load.faultState !== 'SENSOR_ERROR') {
      const current = load.manualCurrentOverride !== null ? load.manualCurrentOverride : load.instantaneous_current;
      
      // Handle the SSR Fail-Closed fault: if an SSR fails closed, even if the algorithm
      // commands the load to shift to another phase, it remains electrically stuck on the failed phase.
      const actualPhase = load.faultState === 'SSR_FAIL_CLOSED' ? 'L1' : load.current_phase; // say stuck on L1 for default
      subpanel.lines[actualPhase].instantaneous_current += current;
    }
  });

  // Calculate new local imbalance
  const c1 = subpanel.lines.L1.instantaneous_current;
  const c2 = subpanel.lines.L2.instantaneous_current;
  const c3 = subpanel.lines.L3.instantaneous_current;

  subpanel.imbalance_score = Math.max(c1, c2, c3) - Math.min(c1, c2, c3);

  // Update rolling averages
  // In a simulated tick, we merge current into rolling averages
  (['L1', 'L2', 'L3'] as const).forEach(phase => {
    const line = subpanel.lines[phase];
    line.rolling_avg_current_5min = line.rolling_avg_current_5min * 0.95 + line.instantaneous_current * 0.05;
    line.rolling_avg_current_1hr = line.rolling_avg_current_1hr * 0.99 + line.instantaneous_current * 0.01;
  });
}

/**
 * Runs the 100ms local SCLDU control loop on a single subpanel.
 * Returns a log entry if a switch was executed, otherwise null.
 */
export function runLocalControlLoop(
  subpanel: SubPanel,
  building: Building,
  config: SimulationConfig,
  now: number
): LogEntry | null {
  // If the controller has failed, do not operate
  if (subpanel.faultState === 'CONTROLLER_FAULT') {
    return null;
  }

  // Recalculate currents to make sure we are operating on fresh telemetry
  recalculateSubPanelCurrents(subpanel);

  // Check if imbalance score exceeds local threshold
  if (subpanel.imbalance_score <= config.local_imbalance_threshold) {
    return null;
  }

  // Check if we have depleted our control switch budget for this interval
  if (subpanel.local_switch_budget <= 0) {
    return null;
  }

  // Find overloaded and underloaded lines
  const currents = [
    { phase: 'L1' as const, val: subpanel.lines.L1.instantaneous_current },
    { phase: 'L2' as const, val: subpanel.lines.L2.instantaneous_current },
    { phase: 'L3' as const, val: subpanel.lines.L3.instantaneous_current }
  ];
  
  currents.sort((a, b) => b.val - a.val);
  const overloadedLine = currents[0].phase;
  const underloadedLine = currents[2].phase;

  // Filter candidates from the overloaded line
  // - Must be currently residing on the overloaded line
  // - Cannot be locked by user
  // - Cannot be in fault state
  // - Cannot be starting/stopping (only STEADY_STATE is eligible for switching)
  // - Must meet hysteresis timing (priorities 1-10 have different cooling windows)
  const candidates = subpanel.loads.filter(load => {
    const loadPhase = load.faultState === 'SSR_FAIL_CLOSED' ? 'L1' : load.current_phase;
    if (loadPhase !== overloadedLine) return false;
    if (load.isLocked) return false;
    if (load.faultState !== 'NONE') return false;
    if (load.state !== 'STEADY_STATE') return false;
    
    const timeSinceLastSwitch = now - load.last_switch_time;
    const priorityHysteresis = (11 - load.priority) * 8000 + 10000; // 10s to 90s based on priority
    if (timeSinceLastSwitch < priorityHysteresis) return false;

    if (load.switch_count_last_hour >= 10) return false; // hard hour budget per load

    return true;
  });

  // Sort candidates by priority ascending (prefer moving low priority (e.g. 10) first),
  // then by rated current descending (bigger single impact first)
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) {
      return b.priority - a.priority; // larger priority number (e.g., 10) first
    }
    const aCurrent = a.manualCurrentOverride !== null ? a.manualCurrentOverride : a.instantaneous_current;
    const bCurrent = b.manualCurrentOverride !== null ? b.manualCurrentOverride : b.instantaneous_current;
    return bCurrent - aCurrent; // larger current first
  });

  // Evaluate candidate switching
  for (const load of candidates) {
    // We want to move to the underloaded line
    const targetPhase = underloadedLine;

    const benefit = calculateSwitchBenefit(load, targetPhase, subpanel, building, now);
    const cost = calculateSwitchCost(load, config);

    // Apply the core safety decision formula: Benefit must exceed Cost * safety_margin_factor
    if (benefit.total > cost.total * config.safety_margin_factor) {
      // Execute local switch!
      const oldPhase = load.current_phase;
      
      // Perform the transition logic:
      load.current_phase = targetPhase;
      load.last_switch_time = now;
      load.switch_count_last_hour += 1;
      subpanel.local_switch_budget -= 1;

      // Recalculate immediate currents to capture new state
      const imbalanceBefore = subpanel.imbalance_score;
      recalculateSubPanelCurrents(subpanel);
      const imbalanceAfter = subpanel.imbalance_score;

      // Return a structured SCLDU switch event log
      return {
        id: Math.random().toString(36).substr(2, 9),
        timestamp: now,
        type: 'SWITCH',
        subpanelId: subpanel.id,
        subpanelName: subpanel.name,
        loadId: load.id,
        loadName: load.name,
        message: `SCLDU shifted ${load.name} from ${oldPhase} to ${targetPhase} (Benefit: ${benefit.total.toFixed(2)}A > Cost: ${(cost.total * config.safety_margin_factor).toFixed(2)}A)`,
        details: {
          from_phase: oldPhase,
          to_phase: targetPhase,
          benefit: benefit.total,
          cost: cost.total,
          current_draw: load.manualCurrentOverride !== null ? load.manualCurrentOverride : load.instantaneous_current,
          imbalance_before: imbalanceBefore,
          imbalance_after: imbalanceAfter
        }
      };
    }
  }

  return null;
}

/**
 * Runs the 3-5 seconds Building-Level Coordination Loop on the Gateway.
 * It computes total building imbalance and pushes bias "soft targets" down to each SubPanel
 * to keep the building balanced as a whole.
 */
export function runBuildingCoordinationLoop(
  building: Building,
  config: SimulationConfig,
  now: number
): LogEntry | null {
  // 1. Calculate aggregated line currents across all subpanels
  building.total_effective_load_by_line.L1 = 0;
  building.total_effective_load_by_line.L2 = 0;
  building.total_effective_load_by_line.L3 = 0;

  let totalBuildingCurrent = 0;

  building.subpanels.forEach(subpanel => {
    // Force recalculate of subpanel
    recalculateSubPanelCurrents(subpanel);
    
    // Add to total only if panel comms are active
    if (subpanel.faultState !== 'GATEWAY_COMM_LOST') {
      building.total_effective_load_by_line.L1 += subpanel.lines.L1.instantaneous_current;
      building.total_effective_load_by_line.L2 += subpanel.lines.L2.instantaneous_current;
      building.total_effective_load_by_line.L3 += subpanel.lines.L3.instantaneous_current;
    }
  });

  const l1 = building.total_effective_load_by_line.L1;
  const l2 = building.total_effective_load_by_line.L2;
  const l3 = building.total_effective_load_by_line.L3;

  totalBuildingCurrent = l1 + l2 + l3;
  building.building_imbalance_score = Math.max(l1, l2, l3) - Math.min(l1, l2, l3);

  // 2. Track peak demand
  const totalKw = (totalBuildingCurrent * LINE_VOLTAGE) / 1000;
  if (totalKw > building.demand_peak_kw_this_billing_window) {
    building.demand_peak_kw_this_billing_window = totalKw;
  }

  // 3. Compute Soft Target Bias vectors
  // If the building is heavy on L1, bias vector for L1 will be negative (unload L1), 
  // and bias vector for underloaded lines will be positive (encourage shifts there).
  const targetShare = totalBuildingCurrent / 3;
  
  const bias = {
    L1: targetShare === 0 ? 0 : (targetShare - l1) / 10, // scaled bias factor
    L2: targetShare === 0 ? 0 : (targetShare - l2) / 10,
    L3: targetShare === 0 ? 0 : (targetShare - l3) / 10
  };

  // Push soft targets and staggered evaluation offsets to sub-panels
  building.subpanels.forEach((subpanel, index) => {
    subpanel.last_gateway_sync = now;
    
    if (subpanel.faultState !== 'GATEWAY_COMM_LOST') {
      // Direct assignment of soft target biases
      subpanel.soft_target.L1 = bias.L1;
      subpanel.soft_target.L2 = bias.L2;
      subpanel.soft_target.L3 = bias.L3;

      // Stagger evaluation window (offsets in ms) so they don't switch all at once
      subpanel.evaluation_offset_ms = index * (4000 / Math.max(1, building.subpanels.length));
    } else {
      // If gateway comm lost, the subpanel slowly decays its soft target bias
      subpanel.soft_target.L1 *= 0.8;
      subpanel.soft_target.L2 *= 0.8;
      subpanel.soft_target.L3 *= 0.8;
    }
  });

  // Re-arm local switch budgets for each subpanel in this window
  building.subpanels.forEach(subpanel => {
    subpanel.local_switch_budget = 3; // reset budget for the new window
  });

  // Log of gateway sync
  return {
    id: Math.random().toString(36).substr(2, 9),
    timestamp: now,
    type: 'SYSTEM',
    subpanelId: 'GATEWAY',
    subpanelName: 'Building Central Gateway',
    message: `Gateway Sync: Calculated building imbalance (${building.building_imbalance_score.toFixed(1)}A). Pushed balancing biases: L1(${bias.L1.toFixed(2)}), L2(${bias.L2.toFixed(2)}), L3(${bias.L3.toFixed(2)})`
  };
}

/**
 * Generates initial seed data for Residential site preset.
 */
export function generateResidentialPreset(): SubPanel[] {
  return [
    {
      id: 'apt_a',
      name: 'Apartment 301 (Resistive Heavy)',
      imbalance_score: 0,
      local_switch_budget: 3,
      last_gateway_sync: 0,
      soft_target: { L1: 0, L2: 0, L3: 0 },
      faultState: 'NONE',
      evaluation_offset_ms: 0,
      lines: createEmptyLines(),
      loads: [
        {
          id: 'apt_a_stove',
          name: 'Induction Range & Oven',
          current_phase: 'L1',
          instantaneous_current: 16.0,
          rated_current: 18.0,
          load_type: 'RESISTIVE',
          priority: 8, // freely movable resistive
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 25,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_a_geyser',
          name: 'Water Geyser Heater',
          current_phase: 'L1',
          instantaneous_current: 12.0,
          rated_current: 15.0,
          load_type: 'RESISTIVE',
          priority: 9, // low priority heater
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 20,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_a_ac',
          name: 'Inverter Climate Control AC',
          current_phase: 'L2',
          instantaneous_current: 8.5,
          rated_current: 10.0,
          load_type: 'ELECTRONIC',
          priority: 5,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 40,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_a_fridge',
          name: 'Refrigerator Compressor',
          current_phase: 'L3',
          instantaneous_current: 1.8,
          rated_current: 3.0,
          load_type: 'INDUCTIVE',
          priority: 2, // high priority (prevent motor interruption sags)
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 80,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_a_general',
          name: 'Lighting Grid & Outlets',
          current_phase: 'L3',
          instantaneous_current: 4.2,
          rated_current: 6.0,
          load_type: 'ELECTRONIC',
          priority: 4,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 30,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        }
      ]
    },
    {
      id: 'apt_b',
      name: 'Apartment 302 (IT Professional)',
      imbalance_score: 0,
      local_switch_budget: 3,
      last_gateway_sync: 0,
      soft_target: { L1: 0, L2: 0, L3: 0 },
      faultState: 'NONE',
      evaluation_offset_ms: 0,
      lines: createEmptyLines(),
      loads: [
        {
          id: 'apt_b_server',
          name: 'Home Laboratory Server Rack',
          current_phase: 'L2',
          instantaneous_current: 6.2,
          rated_current: 8.0,
          load_type: 'ELECTRONIC',
          priority: 1, // CRITICAL: absolute minimum switches allowed
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 50,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_b_ac',
          name: 'Living Room Air Conditioner',
          current_phase: 'L2',
          instantaneous_current: 9.0,
          rated_current: 12.0,
          load_type: 'ELECTRONIC',
          priority: 6,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 45,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_b_dryer',
          name: 'Inductive Dryer & Washer',
          current_phase: 'L1',
          instantaneous_current: 11.5,
          rated_current: 14.0,
          load_type: 'INDUCTIVE',
          priority: 7, // flexible washer
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 90,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_b_pc',
          name: 'Workstation High-End PC Cluster',
          current_phase: 'L3',
          instantaneous_current: 4.8,
          rated_current: 6.0,
          load_type: 'ELECTRONIC',
          priority: 3, // medium-high priority to protect screens
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 35,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        }
      ]
    },
    {
      id: 'apt_c',
      name: 'Apartment 401 (Energy Efficient)',
      imbalance_score: 0,
      local_switch_budget: 3,
      last_gateway_sync: 0,
      soft_target: { L1: 0, L2: 0, L3: 0 },
      faultState: 'NONE',
      evaluation_offset_ms: 0,
      lines: createEmptyLines(),
      loads: [
        {
          id: 'apt_c_led',
          name: 'Eco LED Lights & Router',
          current_phase: 'L3',
          instantaneous_current: 0.8,
          rated_current: 1.5,
          load_type: 'ELECTRONIC',
          priority: 3,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 30,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_c_fridge',
          name: 'Inverter Fridge (5-star)',
          current_phase: 'L3',
          instantaneous_current: 1.1,
          rated_current: 2.0,
          load_type: 'INDUCTIVE',
          priority: 2,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 80,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_c_kettle',
          name: 'Fast Water Kettle',
          current_phase: 'L3',
          instantaneous_current: 9.5,
          rated_current: 10.0,
          load_type: 'RESISTIVE',
          priority: 10, // highest flexibility
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 20,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        }
      ]
    },
    {
      id: 'apt_d',
      name: 'Apartment 402 (Luxury Penthouse)',
      imbalance_score: 0,
      local_switch_budget: 3,
      last_gateway_sync: 0,
      soft_target: { L1: 0, L2: 0, L3: 0 },
      faultState: 'NONE',
      evaluation_offset_ms: 0,
      lines: createEmptyLines(),
      loads: [
        {
          id: 'apt_d_ev',
          name: 'Fast EV Charger Level 2',
          current_phase: 'L1',
          instantaneous_current: 31.2,
          rated_current: 32.0,
          load_type: 'ELECTRONIC',
          priority: 10, // totally movable bulk load! Extremely good for balancing
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 50,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_d_hvac',
          name: 'Multi-Zone HVAC Compressor',
          current_phase: 'L1',
          instantaneous_current: 14.5,
          rated_current: 18.0,
          load_type: 'INDUCTIVE',
          priority: 4,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 70,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_d_sauna',
          name: 'Steam Sauna Element',
          current_phase: 'L2',
          instantaneous_current: 18.0,
          rated_current: 20.0,
          load_type: 'RESISTIVE',
          priority: 8,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 20,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'apt_d_kitchen',
          name: 'Luxury Kitchen Core Hub',
          current_phase: 'L3',
          instantaneous_current: 5.5,
          rated_current: 8.0,
          load_type: 'ELECTRONIC',
          priority: 5,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 30,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        }
      ]
    }
  ];
}

/**
 * Generates initial seed data for Industrial site preset.
 */
export function generateIndustrialPreset(): SubPanel[] {
  return [
    {
      id: 'ind_cnc',
      name: 'Workshop Floor (Inductive Heavy)',
      imbalance_score: 0,
      local_switch_budget: 3,
      last_gateway_sync: 0,
      soft_target: { L1: 0, L2: 0, L3: 0 },
      faultState: 'NONE',
      evaluation_offset_ms: 0,
      lines: createEmptyLines(200), // higher rating for industrial
      loads: [
        {
          id: 'ind_cnc_1',
          name: 'Heavy Duty CNC Mill Machine',
          current_phase: 'L1',
          instantaneous_current: 42.0,
          rated_current: 50.0,
          load_type: 'INDUCTIVE',
          priority: 3, // medium-critical
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 100, // slower transition due to massive inductor coils
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'ind_fan_array',
          name: 'Exhaust & Intake Fan Array',
          current_phase: 'L1',
          instantaneous_current: 18.5,
          rated_current: 25.0,
          load_type: 'INDUCTIVE',
          priority: 7, // fans are flexible
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 80,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'ind_welder',
          name: 'Robotic Arc Welder Unit',
          current_phase: 'L2',
          instantaneous_current: 35.0,
          rated_current: 45.0,
          load_type: 'RESISTIVE', // treated as high resistive heat element with transient sparks
          priority: 6,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 30,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'ind_heater',
          name: 'Curing Oven Heating Filament',
          current_phase: 'L3',
          instantaneous_current: 28.0,
          rated_current: 30.0,
          load_type: 'RESISTIVE',
          priority: 9, // highly movable heating load
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 25,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        }
      ]
    },
    {
      id: 'ind_servers',
      name: 'Operations & IT Server Room',
      imbalance_score: 0,
      local_switch_budget: 3,
      last_gateway_sync: 0,
      soft_target: { L1: 0, L2: 0, L3: 0 },
      faultState: 'NONE',
      evaluation_offset_ms: 0,
      lines: createEmptyLines(150),
      loads: [
        {
          id: 'ind_server_a',
          name: 'Main Server Racks A',
          current_phase: 'L2',
          instantaneous_current: 24.0,
          rated_current: 30.0,
          load_type: 'ELECTRONIC',
          priority: 1, // CRITICAL NO-SWITCH (protect with UPS, switching banned)
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 45,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: true // default locked
        },
        {
          id: 'ind_server_b',
          name: 'Main Server Racks B',
          current_phase: 'L3',
          instantaneous_current: 22.5,
          rated_current: 30.0,
          load_type: 'ELECTRONIC',
          priority: 1, // CRITICAL NO-SWITCH
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 45,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: true // default locked
        },
        {
          id: 'ind_chiller_1',
          name: 'Precision HVAC Server Chiller',
          current_phase: 'L2',
          instantaneous_current: 19.0,
          rated_current: 25.0,
          load_type: 'INDUCTIVE',
          priority: 4,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 90,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        }
      ]
    },
    {
      id: 'ind_facility',
      name: 'Office Grid & Administration',
      imbalance_score: 0,
      local_switch_budget: 3,
      last_gateway_sync: 0,
      soft_target: { L1: 0, L2: 0, L3: 0 },
      faultState: 'NONE',
      evaluation_offset_ms: 0,
      lines: createEmptyLines(100),
      loads: [
        {
          id: 'ind_off_lights',
          name: 'LED Office Grid & Signage',
          current_phase: 'L3',
          instantaneous_current: 12.0,
          rated_current: 15.0,
          load_type: 'ELECTRONIC',
          priority: 5,
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 30,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'ind_off_ac',
          name: 'Office Comfort Split ACs',
          current_phase: 'L3',
          instantaneous_current: 26.5,
          rated_current: 30.0,
          load_type: 'ELECTRONIC',
          priority: 8, // Split comfort units can easily switch
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 40,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        },
        {
          id: 'ind_canteen',
          name: 'Canteen Kitchen Microwave & Heaters',
          current_phase: 'L1',
          instantaneous_current: 14.0,
          rated_current: 20.0,
          load_type: 'RESISTIVE',
          priority: 9, // highly flexible
          state: 'STEADY_STATE',
          last_switch_time: 0,
          switch_count_last_hour: 0,
          energy_accumulator_kwh: 0,
          switch_dead_time_ms: 20,
          manualCurrentOverride: null,
          faultState: 'NONE',
          isLocked: false
        }
      ]
    }
  ];
}

function createEmptyLines(capacity: number = 100): Record<'L1' | 'L2' | 'L3', PhaseLine> {
  return {
    L1: { id: 'L1', instantaneous_current: 0, rolling_avg_current_5min: 0, rolling_avg_current_1hr: 0, voltage: LINE_VOLTAGE, rated_capacity: capacity },
    L2: { id: 'L2', instantaneous_current: 0, rolling_avg_current_5min: 0, rolling_avg_current_1hr: 0, voltage: LINE_VOLTAGE, rated_capacity: capacity },
    L3: { id: 'L3', instantaneous_current: 0, rolling_avg_current_5min: 0, rolling_avg_current_1hr: 0, voltage: LINE_VOLTAGE, rated_capacity: capacity }
  };
}
