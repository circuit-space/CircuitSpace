import type { Project } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { ARC, massBudget } from './config';
import { MOTOR_BY_ID } from './motors';

export interface PreflightGroup { title: string; items: { id: string; text: string }[] }

/**
 * The checklist for this build. Steps come from the ARC 2027 rules and team
 * handbook, the NAR model rocket safety code and what is on the sled.
 */
export function preflight(project: Project): PreflightGroup[] {
  const parts = project.sheets[0].components.map(c => ({ c, def: CATALOG_BY_ID[c.definitionId] })).filter(p => p.def);
  const has = (id: string) => parts.some(p => p.def.id === id);
  const i = (id: string, text: string, when = true) => (when ? [{ id, text }] : []);

  if (project.ruleSet === 'ground') {
    return [
      { title: 'Before you leave', items: [
        ...i('g-batt', 'Charge the battery and check its voltage'),
        ...i('g-fuse', 'Check that the fuse is installed close to the battery', has('polyfuse')),
        ...i('g-lamp', 'Check that the lamp turns on and off with the switch', has('panel_lamp')),
        ...i('g-link', 'Test the radio link with the rocket from a distance'),
        ...i('g-card', 'Insert a memory card with enough free space', has('data_logger')),
      ] },
      { title: 'At the launch site', items: [
        ...i('g-aerial', 'Point both antennas upward and keep them away from metal and people'),
        ...i('g-place', 'Set up the station outside the launch area and in the shade'),
        ...i('g-first', 'Turn on the station and confirm that it receives data before the countdown'),
        ...i('g-last', 'Write down the last known position before you turn off the station'),
      ] },
    ];
  }

  const arc = project.ruleSet === 'arc2027', r = project.rocket, motor = MOTOR_BY_ID[r.motorId];
  const electronics = parts.reduce((g, p) => g + p.def.massGrams, 0), liftoff = Math.round(massBudget(r, electronics).liftoff);
  const switches = parts.filter(p => p.def.switchKind === 'latching' || p.def.switchKind === 'pull-pin');
  return [
    { title: 'The night before', items: [
      ...i('batt', `Charge or replace the batteries and check their voltage${has('pf_pnut') ? ' (the Pnut needs at least 3.7 V)' : ''}`),
      ...i('erase', 'Erase earlier flights from the Jolly Logic altimeter', has('jl_alt1') || has('jl_alt2')),
      ...i('mass', `Weigh the complete rocket and check that it is close to ${liftoff} g${arc ? ` and no more than ${ARC.maxMassG} g` : ''}`),
      ...i('charges', 'Confirm that the only charge in the rocket is the one built into the motor (rule 4.3)', arc),
      ...i('number', 'Write your team entry number on the outside of the rocket', arc),
      ...i('vents', `Seal both ends of the electronics bay and clear the ${r.ventCount} vent ${r.ventCount === 1 ? 'hole' : 'holes'}`),
      ...i('tether', 'Check that every section is tied to the parachute and that the shock cord has no burns'),
      ...i('tug', 'Pull gently on each wire and shake the sled to check that nothing is loose', parts.some(p => p.def.pins.length > 0)),
    ] },
    { title: 'Preparing the rocket', items: [
      ...i('eggs', `Check that ${r.eggCount === 2 ? 'both eggs weigh' : 'the egg weighs'} between 55 and 63 g and ${r.eggCount === 2 ? 'have' : 'has'} no cracks`, arc && r.eggCount > 0),
      ...i('wad', 'Add recovery wadding and fold the parachute so that it slides out easily'),
      ...i('motor', `Install the ${motor?.maker ?? ''} ${r.motorId} motor with a ${r.motorDelayS} second delay and secure it with a retainer`),
      ...i('release', `Turn on the Chute Release and set it to ${r.releaseAltFt} ft`, has('jl_chute_release')),
      ...i('safe', `Keep ${switches.length === 1 ? 'the switch' : 'all switches'} off until the rocket is on the launch pad`, switches.length > 0),
    ] },
    { title: 'On the launch pad', items: [
      ...i('on', `Turn on the ${switches.length ? 'electronics' : 'altimeter'} and wait about 25 seconds for the ready signal`),
      ...i('igniter', 'Install the motor starter according to the motor’s instructions'),
      ...i('wind', 'Check that the wind is below 20 mph and the rail is within 30 degrees of vertical'),
      ...i('back', 'Move everyone at least 30 feet away and count down out loud'),
      ...i('misfire', 'If the motor does not ignite, remove the safety key and wait 60 seconds'),
    ] },
    { title: 'After landing', items: [
      ...i('official', 'Bring the unopened rocket to the NAR official, who will read the altimeter and check the eggs', arc),
      ...i('log', 'Record the altitude, flight duration, wind and temperature'),
    ] },
  ];
}
