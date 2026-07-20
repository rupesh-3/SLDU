export type LoadType = 'RESISTIVE' | 'INDUCTIVE' | 'ELECTRONIC';
export type LoadState = 'STARTING' | 'STEADY_STATE' | 'STOPPING' | 'IDLE';

export interface SCLDULoad {
  id: string;
  name: string;
  current_phase: 'L1' | 'L2' | 'L3';
  instantaneous_current: number; // A, sampled every 100ms
  rated_current: number; // A, nameplate rating
  load_type: LoadType;
  priority: number; // 1 (critical/unmovable) to 10 (freely movable)
  state: LoadState;
  last_switch_time: number; // timestamp in milliseconds
  switch_count_last_hour: number;
  energy_accumulator_kwh: number;
  switch_dead_time_ms: number; // break-before-make transition delay
  
  // Custom interactive simulation properties
  manualCurrentOverride: number | null; // lets user drag current slider
  faultState: 'NONE' | 'SENSOR_ERROR' | 'SSR_FAIL_CLOSED';
  isLocked: boolean; // manually locked to current phase by user
}

export interface PhaseLine {
  id: 'L1' | 'L2' | 'L3';
  instantaneous_current: number; // sum of active load currents
  rolling_avg_current_5min: number;
  rolling_avg_current_1hr: number;
  voltage: number; // e.g., 230V
  rated_capacity: number; // max A, e.g., 100A
}

export interface SubPanel {
  id: string;
  name: string;
  lines: Record<'L1' | 'L2' | 'L3', PhaseLine>;
  loads: SCLDULoad[];
  imbalance_score: number; // max(lines) - min(lines)
  local_switch_budget: number; // switches remaining in current window
  last_gateway_sync: number;
  soft_target: Record<'L1' | 'L2' | 'L3', number>; // bias from Gateway
  
  // Custom interactive simulation properties
  faultState: 'NONE' | 'GATEWAY_COMM_LOST' | 'CONTROLLER_FAULT';
  evaluation_offset_ms: number;
}

export interface Building {
  subpanels: SubPanel[];
  total_effective_load_kwh_today: number;
  total_effective_load_by_line: Record<'L1' | 'L2' | 'L3', number>;
  building_imbalance_score: number;
  demand_peak_kw_this_billing_window: number;
  max_allowed_peak_kw: number; // contract demand, e.g., 150 kW
  time_of_day_profile: Record<'L1' | 'L2' | 'L3', number[]>; // 24-hour load shape
}

export interface LogEntry {
  id: string;
  timestamp: number;
  type: 'INFO' | 'SWITCH' | 'FAULT' | 'RESOLVED' | 'SYSTEM';
  subpanelId: string;
  subpanelName: string;
  loadId?: string;
  loadName?: string;
  message: string;
  details?: {
    from_phase?: 'L1' | 'L2' | 'L3';
    to_phase?: 'L1' | 'L2' | 'L3';
    benefit?: number;
    cost?: number;
    current_draw?: number;
    imbalance_before?: number;
    imbalance_after?: number;
  };
}

export interface SimulationConfig {
  speedMultiplier: number; // 1x, 5x, 10x, 50x
  safety_margin_factor: number; // typical 1.2 - 1.5
  local_imbalance_threshold: number; // threshold in A before panel rebalances
  unbalanced_system_mode: boolean; // if true, simulates raw behavior without SCLDU
  billing_window_peak_limit: number; // kW limit for peak shaving
  electricity_tariff_per_kwh: number; // cost in USD/INR
  demand_charge_multiplier: number; // billing penalty per kW peak
}
