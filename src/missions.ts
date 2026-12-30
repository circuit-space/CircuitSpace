import type { Project, RuleSet } from './types';
import { CATALOG_BY_ID } from './catalog';
import type { CheckReport } from './validation/rules';
import type { Mode } from './state/appStore';
import type { Solution } from './electrical/circuit';
import { ARC } from './rocket/config';

export interface MissionState {
  project: Project; report: CheckReport | null; mode: Mode; power: boolean; shell: string; flightCamera: string;
  sol: Solution | null; flightT: number;
}
export interface Step { title: string; text: string; done: (s: MissionState) => boolean; add?: string }
export interface Mission { id: string; name: string; blurb: string; ruleSet: RuleSet; steps: Step[] }

const parts = (s: MissionState) => s.project.sheets[0].components;
const has = (s: MissionState, ...ids: string[]) => parts(s).some(c => ids.includes(c.definitionId));
const batteries = (s: MissionState) => parts(s).filter(c => CATALOG_BY_ID[c.definitionId]?.isSource);
const noErrors = (s: MissionState) => !!s.report && s.report.analysis.errorCount === 0;

export const MISSIONS: Mission[] = [
  {
    id: 'first-light', name: 'Build your first circuit', ruleSet: 'sport', blurb: 'Connect a battery, a switch, a resistor and an LED while you learn how to place parts, draw wires and test a circuit.',
    steps: [
      { title: 'Add a 9 V battery', text: 'Find the 9 V alkaline battery under Power in the parts list and click it to place it on the sled.', add: 'alkaline_9v', done: s => batteries(s).length > 0 },
      { title: 'Add a screw switch', text: 'The switch keeps the electronics off until the rocket is on the launch pad. You can find it under Switches and connectors.', add: 'screw_switch', done: s => has(s, 'screw_switch', 'power_switch', 'pullpin_switch') },
      { title: 'Add a resistor and an LED', text: 'The resistor limits the current so that the LED does not burn out.', add: 'resistor,led_indicator', done: s => has(s, 'resistor') && has(s, 'led_indicator') },
      { title: 'Finish the wiring', text: 'The battery is already connected to the switch and the LED. Drag from the open end of the switch to the resistor, and then from the other end of the resistor to the long leg of the LED.', done: s => (s.report?.nets.filter(n => n.pins.length > 1).length ?? 0) >= 4 && noErrors(s) },
      { title: 'Turn on the power', text: 'Use the Power control at the bottom of the screen. The LED will stay dark for now because the screw switch is still off.', done: s => s.power },
      { title: 'Turn on the screw switch', text: 'Click the switch on the sled to light the LED. The moving dashes show where current is flowing.', done: s => !!s.sol && parts(s).some(c => c.definitionId === 'led_indicator' && (s.sol!.through.get(c.id) ?? 0) > 1) },
    ],
  },
  {
    id: 'first-arc', name: 'Fly the ARC 2027 mission', ruleSet: 'arc2027', blurb: 'Set up a rocket that carries two eggs to 800 feet, check it against the 2027 rules and run a complete simulated flight.',
    steps: [
      { title: 'Add a scoring altimeter', text: 'ARC approves four altimeter models for scoring. The PerfectFlite Pnut is a good choice for a first rocket.', add: 'pf_pnut', done: s => parts(s).some(c => CATALOG_BY_ID[c.definitionId]?.arcScoring) },
      { title: 'Open the Rocket view', text: 'This shows your electronics inside the rocket, in the bay just behind the eggs.', done: s => s.mode === 'rocket' },
      { title: 'Switch to the exploded view', text: 'Choose Exploded at the bottom of the screen to see how all of the sections fit together.', done: s => s.shell === 'open' },
      { title: 'Tune the rocket in the Flight view', text: `Tuning chooses the ballast, delay and parachute that bring the rocket to ${ARC.targetFt} feet and land it between ${ARC.minS} and ${ARC.maxS} seconds.`, done: s => s.mode === 'fly' && !!s.report?.flight && Math.abs(s.report.flight.reportedFt - ARC.targetFt) <= 6 && s.report.flight.durationS >= ARC.minS && s.report.flight.durationS <= ARC.maxS },
      { title: 'Launch the rocket', text: 'Press Launch to start the countdown and watch the flight from the ground.', done: s => s.mode === 'fly' && s.flightT > 0.4 },
      { title: 'Switch to the onboard camera', text: 'Choose Onboard to watch the rest of the flight from inside the rocket.', done: s => s.flightCamera === 'onboard' },
      { title: 'Finish the flight', text: 'Wait for the rocket to land, or click Landing on the timeline to skip ahead.', done: s => !!s.report?.flight && s.flightT >= s.report.flight.durationS - 0.3 },
    ],
  },
  {
    id: 'radio-link', name: 'Build a telemetry system', ruleSet: 'sport', blurb: 'Send live altitude from the rocket to the ground, and learn how to power several boards and connect them to each other.',
    steps: [
      { title: 'Add a battery and a switch', text: 'Use a 2S LiPo battery and a screw switch. CircuitSpace connects the wires it can when you add each part.', add: 'lipo_2s_300,screw_switch', done: s => batteries(s).length > 0 && has(s, 'screw_switch', 'pullpin_switch', 'power_switch') },
      { title: 'Add a 5 V supply', text: 'The battery supplies 7.4 V, but the radio needs 5 V. A buck converter lowers the voltage without wasting much energy.', add: 'buck_regulator', done: s => has(s, 'buck_regulator', 'ldo_5v') },
      { title: 'Add a 3.3 V supply', text: 'The sensors run at 3.3 V. This small regulator gives them a clean supply of their own.', add: 'ldo_3v3', done: s => has(s, 'ldo_3v3') },
      { title: 'Add a flight computer', text: 'The flight computer reads the sensors and decides what to send to the ground.', add: 'flight_computer', done: s => has(s, 'flight_computer', 'rp2040_mcu', 'esp32_mcu', 'arduino_nano') },
      { title: 'Add a barometer and a radio', text: 'Look at the data wires on the radio. The transmit pin (TX) on each board connects to the receive pin (RX) on the other.', add: 'baro_altimeter,telemetry_radio', done: s => has(s, 'baro_altimeter', 'pressure_sensor') && has(s, 'telemetry_radio') },
      { title: 'Resolve the checks', text: 'Open Checks on the right to see any remaining problems, and fix them yourself or with the suggested fixes.', done: s => noErrors(s) && !!s.report && s.report.analysis.warningCount === 0 && has(s, 'telemetry_radio') },
      { title: 'Test the finished system', text: 'Turn on the power, and then click the screw switch. The radio should show that it is powered.', done: s => s.power && !!s.sol && parts(s).some(c => c.definitionId === 'telemetry_radio' && s.sol!.powered.has(c.id)) },
    ],
  },
];
export const MISSION_BY_ID: Record<string, Mission> = Object.fromEntries(MISSIONS.map(m => [m.id, m]));
