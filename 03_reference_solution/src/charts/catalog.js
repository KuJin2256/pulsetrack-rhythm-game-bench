import neonPulse from './01_neon_pulse_105bpm.json';
import cyberDrift from './02_cyber_drift_128bpm.json';
import hyperRail from './03_hyper_rail_152bpm.json';

export const CHARTS = [neonPulse, cyberDrift, hyperRail];

export function getChartById(id) {
  return CHARTS.find((c) => c.id === id) || CHARTS[0];
}
