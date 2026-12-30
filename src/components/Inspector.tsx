import { useMemo } from 'react';
import { Count as Roll } from './motion';
import { Check, ChevronRight, CircleAlert, Copy, Download, ExternalLink, FlipVertical2, Info, RotateCw, Trash2, TriangleAlert, WandSparkles, Wand2 } from 'lucide-react';
import type { ComponentInstance, Project, ValidationIssue } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { autoWire, WIRE_COLORS, WIRE_NAMES, type PinRef } from '../electrical/autowire';
import { cutList, partIsOnBoard } from '../electrical/harness';
import { ARC, boardOf, FT_PER_M, massBudget, rocketLengthMm } from '../rocket/config';
import { arcScore } from '../rocket/sim';
import { MOTOR_BY_ID } from '../rocket/motors';
import { useApp, useSolution, type SideTab } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { billOfMaterials, exportBomCsv, exportCutListCsv, unknownParts } from '../export';
import { massLimit, massShare } from '../electrical/mass';
import { moodOf } from '../scene/mood';
import { amps, EggPair, feet, grams, hours, PartArt, plural, secs, Slider, Tabs } from './bits';

const volts = (v: number) => `${Number(v.toFixed(2))} V`;

/** Bring whatever a check is about into view. */
export const showIssue = (i: ValidationIssue) => { if (i.componentId) showPart(i.componentId); };
export function showPart(id: string) {
  const app = useApp.getState();
  if (app.mode === 'rocket' || app.mode === 'fly') app.setMode('bench');
  const c = useSession.getState().project!.sheets[0].components.find(x => x.id === id);
  if (!c) return;
  app.select([id], [], false);
  if (c.bench && partIsOnBoard(c, boardOf(useSession.getState().project!))) useApp.setState({ flipped: c.bench.side === -1 });
  window.setTimeout(() => useApp.getState().move('focus'), 30);
}

export function Issue({ issue }: { issue: ValidationIssue }) {
  const Icon = issue.severity === 'error' ? CircleAlert : issue.severity === 'warning' ? TriangleAlert : Info;
  return (
    <li className={`issue ${issue.severity}`}>
      <Icon aria-label={issue.severity === 'error' ? 'Problem' : issue.severity === 'warning' ? 'Warning' : 'Note'} />
      <div><h4>{issue.title}</h4><p>{issue.message}</p></div>
      {(issue.fix || issue.componentId) && (
        <div className="row">
          {issue.fix && <button className="btn small" onClick={() => { useSession.getState().fix(issue.fix!.action); useApp.getState().say('Fix applied', { label: 'Undo', run: () => useSession.getState().undo() }); }}><Wand2 />{issue.fix.label}</button>}
          {issue.componentId && <button className="btn small" onClick={() => showIssue(issue)}>Show</button>}
        </div>
      )}
    </li>
  );
}

function verdict(project: Project, errors: number, warnings: number): [string, string] {
  if (!project.sheets[0].components.length) return ['No parts yet', 'Add a part from the list on the left to start checking your design.'];
  if (errors) return [`${plural(errors, 'problem')} to fix`, warnings ? `There ${warnings === 1 ? 'is' : 'are'} also ${plural(warnings, 'warning')} to review.` : `Resolve ${errors === 1 ? 'it' : 'them'} before you build this circuit.`];
  if (warnings) return [plural(warnings, 'warning'), 'This design will work, but there is something you should review first.'];
  return ['Ready to build', 'Your design passed every check.'];
}

function Checks({ only }: { only?: string[] }) {
  const project = useSession(s => s.project)!, report = useSession(s => s.report);
  if (!report) return null;
  const issues = report.issues.filter(i => !only || only.includes(i.group)), passed = report.passed.filter(i => !only || only.includes(i.group));
  const errors = issues.filter(i => i.severity === 'error').length, warnings = issues.filter(i => i.severity === 'warning').length;
  const [title, text] = verdict(project, errors, warnings);
  const fixable = issues.filter(i => i.fix && i.severity !== 'info');
  return (
    <>
      <div className="verdict">
        <span className="hop" key={`${!!errors}${!!warnings}`}><EggPair mood={moodOf(errors, warnings, project.sheets[0].components.length, false)} size={44} /></span>
        <div><h2>{title}</h2><p>{text}</p></div>
      </div>
      {fixable.length > 1 && (
        <button className="btn wide" style={{ marginBottom: 12 }} onClick={() => {
          // Later fixes can depend on earlier ones, so apply what is still outstanding one at a time
          for (const i of fixable) useSession.getState().fix(i.fix!.action);
          useApp.getState().say(`${fixable.length} fixes applied`);
        }}><WandSparkles />Apply {fixable.length} suggested fixes</button>
      )}
      <ul>{issues.map(i => <Issue key={i.id} issue={i} />)}</ul>
      {!!passed.length && project.sheets[0].components.length > 0 && (
        <details open={!issues.length}>
          <summary><ChevronRight aria-hidden="true" />{plural(passed.length, 'check')} passed</summary>
          <ul className="passed">{passed.map(p => <li key={p.id}><Check aria-hidden="true" />{p.title}</li>)}</ul>
        </details>
      )}
    </>
  );
}

function PartPanel({ c }: { c: ComponentInstance }) {
  const project = useSession(s => s.project)!, issues = useSession(s => s.report?.issues), sol = useSolution();
  const flipped = useApp(s => s.flipped), wiring = useApp(s => s.wiring);
  const def = CATALOG_BY_ID[c.definitionId], sheet = project.sheets[0], S = useSession.getState();
  if (!def) return <div className="empty"><p>This part is no longer available in CircuitSpace.</p><button className="btn small" onClick={() => S.removeParts([c.id])}>Remove part</button></div>;
  const mine = issues?.filter(i => i.componentId === c.id && i.severity !== 'info') ?? [];
  const names = (pin: string) => sheet.wires.flatMap(w => {
    const other: PinRef | undefined = w.pinA?.componentId === c.id && w.pinA.pinId === pin ? w.pinB : w.pinB?.componentId === c.id && w.pinB.pinId === pin ? w.pinA : undefined;
    const oc = other && sheet.components.find(x => x.id === other.componentId);
    return oc ? [{ id: w.id, text: `${oc.refDes} ${CATALOG_BY_ID[oc.definitionId]?.pins.find(p => p.id === other!.pinId)?.label ?? ''}` }] : [];
  });
  const canWire = def.pins.length > 0 && autoWire(sheet, c.id).length > 0;
  const facts: [string, string][] = [];
  if (def.isSource) facts.push(['Voltage', volts(Number(c.properties.voltageV ?? def.outputVoltageV ?? 0))], ['Capacity', `${c.properties.capacityMah ?? def.capacityMah} mAh`]);
  if (def.isRegulator) facts.push(['Output', volts(def.regulatorOutputV ?? 0)], ['Input', `${def.regulatorInputMinV} to ${def.regulatorInputMaxV} V`]);
  if (!def.isSource && !def.isRegulator && def.maxVoltageV) facts.push(['Supply', def.minVoltageV && def.minVoltageV !== def.maxVoltageV ? `${def.minVoltageV} to ${def.maxVoltageV} V` : `${def.maxVoltageV} V`]);
  if (def.nominalCurrentMa) facts.push(['Typical current', amps(def.nominalCurrentMa)]);
  if (def.maxCurrentMa) facts.push([def.switchKind || def.through ? 'Current rating' : 'Peak current', amps(def.maxCurrentMa)]);
  facts.push(['Mass', grams(def.massGrams)]);
  if (def.costUsd) facts.push(['Typical price', `$${def.costUsd.toFixed(2)}`]);
  return (
    <>
      <div className="row" style={{ alignItems: 'flex-start', gap: 14, padding: '16px 0 12px' }}>
        <span style={{ display: 'grid', placeItems: 'center', width: 88, height: 72, borderRadius: 12, background: 'var(--sunk)', flex: 'none' }}><PartArt id={def.id} size={78} /></span>
        <div style={{ minWidth: 0 }}><h2 style={{ fontSize: 18 }}>{String(c.properties.label || def.name)}</h2><p className="muted" style={{ fontSize: 14 }}>{c.refDes}{c.properties.label ? `, ${def.name}` : ''}</p></div>
      </div>
      <div className="row" style={{ gap: 4, margin: '0 -6px 12px' }}>
        <button className="icon-btn" title="Rotate 90° (R)" aria-label="Rotate 90 degrees" onClick={() => rotate([c.id])}><RotateCw /></button>
        {c.bench && partIsOnBoard(c, boardOf(project)) && project.ruleSet !== 'ground' && <button className="icon-btn" title="Move to the other side of the sled" aria-label="Move to the other side of the sled" onClick={() => { S.place(c.id, { ...c.bench!, side: c.bench!.side === 1 ? -1 : 1 }); useApp.setState({ flipped: !flipped }); }}><FlipVertical2 /></button>}
        <button className="icon-btn" title="Duplicate (⌘D)" aria-label="Duplicate" onClick={() => useApp.getState().select(S.duplicate([c.id]))}><Copy /></button>
        <button className="icon-btn" title="Delete" aria-label="Delete" onClick={() => { S.removeParts([c.id]); useApp.getState().select([]); }}><Trash2 /></button>
        {canWire && <button className="btn small" style={{ marginLeft: 'auto' }} onClick={() => S.fix({ type: 'autowire', componentId: c.id })}><Wand2 />Connect wires</button>}
      </div>
      {!!mine.length && <ul>{mine.map(i => <Issue key={i.id} issue={i} />)}</ul>}
      <div className="group"><p>{def.description}</p></div>
      <div className="group">
        <dl className="kv">{facts.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>
          {def.specSource?.kind === 'published'
            ? <>Specifications from {def.specSource.url ? <a href={def.specSource.url} target="_blank" rel="noreferrer">{def.specSource.label}<ExternalLink size={12} style={{ display: 'inline', marginLeft: 3, verticalAlign: -1 }} /></a> : def.specSource.label}</>
            : 'These are typical specifications for this type of part. Check the datasheet for the one you buy.'}
        </p>
      </div>
      {def.editableProps.length > 0 && (
        <div className="group stack">
          <label className="field"><span>Name</span><input className="input" value={String(c.properties.label ?? '')} placeholder={def.name} onChange={e => S.setProp(c.id, 'label', e.target.value)} /></label>
          {def.editableProps.filter(p => p.key !== 'label').map(p => {
            const value = c.properties[p.key] ?? p.defaultValue;
            if (p.type === 'boolean') return <label key={p.key} className="row between" style={{ fontSize: 14 }}><span className="label">{p.label}</span><input type="checkbox" checked={!!value} onChange={e => S.setProp(c.id, p.key, e.target.checked)} /></label>;
            return (
              <label key={p.key} className="field"><span>{p.label}</span>
                {p.type === 'select'
                  ? <select className="input" value={String(value)} onChange={e => S.setProp(c.id, p.key, e.target.value)}>{[...new Set([...(p.options ?? []), String(value)])].map(o => <option key={o}>{o}</option>)}</select>
                  : <span className="unit-input"><input className="input" type={p.type} min={p.min} max={p.max} step={p.step} value={String(value)} onChange={e => S.setProp(c.id, p.key, p.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />{p.unit && <i>{p.unit}</i>}</span>}
              </label>
            );
          })}
        </div>
      )}
      {!!def.pins.length && (
        <div className="group">
          <h3>Pins</h3>
          <table className="table">
            <tbody>
              {def.pins.map(p => {
                const to = names(p.id), v = sol?.volts(c.id, p.id), on = wiring?.componentId === c.id && wiring.pinId === p.id;
                return (
                  <tr key={p.id} className={`pick${on ? ' on' : ''}`} title={on ? 'Select another pin to connect' : 'Start a wire from this pin'}
                    onMouseEnter={() => useApp.setState({ hoverPin: { componentId: c.id, pinId: p.id } })} onMouseLeave={() => useApp.setState({ hoverPin: null })}
                    onClick={() => { const a = useApp.getState(); a.set({ wiring: on ? null : { componentId: c.id, pinId: p.id } }); if (!on) a.say('Select another pin to connect the wire.'); }}>
                    <td><b style={{ fontWeight: 550 }}>{p.label}</b></td>
                    <td>{to.length ? to.map(t => t.text).join(', ') : <span className="muted">{p.required ? 'Not connected' : 'Unused'}</span>}</td>
                    {sol && <td className="r">{v == null ? '' : volts(v)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function rotate(ids: string[]) {
  const S = useSession.getState(), sheet = S.project?.sheets[0], schematic = useApp.getState().mode === 'schematic';
  for (const id of ids) {
    const c = sheet?.components.find(x => x.id === id);
    if (!c) continue;
    if (schematic) S.patchPart(id, { rotation: (c.rotation + 90) % 360 });
    else if (c.bench) S.place(id, { ...c.bench, rot: ((c.bench.rot + 90) % 360) as 0 | 90 | 180 | 270 }, `turn:${ids.join()}`);
  }
}

function Power() {
  const project = useSession(s => s.project)!, a = useSession(s => s.report?.analysis);
  if (!a) return null;
  if (!a.powerSources.length) return <div className="empty"><p>Add a battery to see how long it will last and how much current each part uses.</p><button className="btn small" onClick={() => useSession.getState().fix({ type: 'add-part', definitionId: project.ruleSet === 'ground' ? 'sla_12v' : 'lipo_2s_300' })}>Add a battery</button></div>;
  const most = Math.max(1, ...a.loads.map(l => l.nominalCurrentMa)), set = project.settings;
  const setting = (patch: Partial<typeof set>) => useSession.getState().edit(p => ({ ...p, settings: { ...p.settings, ...patch } }), `settings:${Object.keys(patch)}`);
  const short = a.estimatedRuntimeHours != null && a.estimatedRuntimeHours < set.targetRuntimeHours;
  return (
    <>
      <div className="score" style={short ? { background: 'var(--yolk-soft)' } : undefined}><span className="big">{hours(a.estimatedRuntimeHours)}</span><p>of battery life at typical current, with {set.batteryReservePercent}% held in reserve</p></div>
      <div className="group">
        <h3>Batteries</h3>
        <div className="stack">{a.powerSources.map(s => (
          <div key={s.componentId}><div className="row between" style={{ fontSize: 14, marginBottom: 4 }}><b style={{ fontWeight: 550 }}>{s.name}</b><span>{amps(s.nominalCurrentMa)}</span></div>
            <p className="muted" style={{ fontSize: 13 }}>{volts(s.voltageV)}, {s.capacityMah ?? '?'} mAh, {amps(s.peakCurrentMa)} peak</p></div>
        ))}</div>
      </div>
      {!!a.regulators.length && <div className="group"><h3>Regulators</h3><div className="stack">{a.regulators.map(r => (
        <div key={r.componentId}><div className="row between" style={{ fontSize: 14, marginBottom: 6 }}><b style={{ fontWeight: 550 }}>{r.name}</b><span>{Math.round(r.utilizationPercent)}% of its rating</span></div>
          <div className={`meter${r.isOverloaded ? ' bad' : r.utilizationPercent > 85 ? ' warn' : ''}`}><i style={{ width: `${Math.min(100, r.utilizationPercent)}%` }} /></div>
          <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>{r.inputVoltageV != null ? `${volts(r.inputVoltageV)} in, ` : ''}{volts(r.outputVoltageV)} out, {Math.round(r.efficiencyPercent)}% efficient</p></div>
      ))}</div></div>}
      {!!a.loads.length && <div className="group"><h3>Current by part</h3><ul className="stack tight">{[...a.loads].sort((x, y) => y.nominalCurrentMa - x.nominalCurrentMa).slice(0, 12).map(l => (
        <li key={l.componentId}><div className="row between" style={{ fontSize: 14, marginBottom: 4 }}><span>{l.name}</span><span>{amps(l.nominalCurrentMa)}</span></div><div className="meter"><i style={{ width: `${(l.nominalCurrentMa / most) * 100}%` }} /></div></li>
      ))}</ul></div>}
      <div className="group stack">
        <h3 style={{ marginBottom: 0 }}>Requirements</h3>
        <Slider label="Minimum battery life" value={set.targetRuntimeHours} min={0.5} max={12} step={0.5} format={v => hours(v)} onChange={v => setting({ targetRuntimeHours: v })} />
        <Slider label="Battery reserve" value={set.batteryReservePercent} min={0} max={50} step={5} format={v => `${v}%`} onChange={v => setting({ batteryReservePercent: v })} />
        <Slider label="Electronics mass limit" value={set.maxMassGrams} min={0} max={400} step={5} format={v => (v ? `${v} g` : 'None')} onChange={v => setting({ maxMassGrams: v })} />
      </div>
    </>
  );
}

function Wiring() {
  const project = useSession(s => s.project)!, picked = useApp(s => s.selection.wires), hover = useApp(s => s.hoverWire);
  const cuts = useMemo(() => cutList(project.sheets[0], boardOf(project)), [project]);
  if (!cuts.length) return <div className="empty"><p>You have not added any wires yet. Drag from one pin to another to connect them, or connect everything automatically.</p>{project.sheets[0].components.length > 1 && <button className="btn small" onClick={() => useSession.getState().edit(p => project.sheets[0].components.reduce((q, c) => ({ ...q, sheets: [{ ...q.sheets[0], wires: [...q.sheets[0].wires, ...autoWire(q.sheets[0], c.id)] }] }), p))}><Wand2 />Connect wires automatically</button>}</div>;
  const total = cuts.reduce((s, c) => s + c.cutMm, 0);
  return (
    <>
      <div className="row between" style={{ padding: '14px 0 6px' }}><div><h2 style={{ fontSize: 18 }}>{plural(cuts.length, 'wire')}</h2><p className="muted" style={{ fontSize: 13 }}>{(total / 1000).toFixed(2)} m of wire in total, including extra length for stripping</p></div>
        <button className="icon-btn" title="Download as CSV" aria-label="Download the wire list as CSV" onClick={() => exportCutListCsv(project)}><Download /></button></div>
      {!!picked.length && <button className="btn small" style={{ margin: '4px 0 8px' }} onClick={() => { useSession.getState().removeWires(picked); useApp.getState().select([]); }}><Trash2 />Remove {picked.length === 1 ? 'this wire' : `${picked.length} wires`}</button>}
      <table className="table">
        <thead><tr><th>Connection</th><th className="r">Length</th></tr></thead>
        <tbody>{cuts.map(c => (
          <tr key={c.id} className={`pick${picked.includes(c.id) || hover === c.id ? ' on' : ''}`} onMouseEnter={() => useApp.setState({ hoverWire: c.id })} onMouseLeave={() => useApp.setState({ hoverWire: null })} onClick={() => useApp.getState().select([], [c.id])}>
            <td><span className="swatch" style={{ background: WIRE_COLORS[c.role], marginRight: 8 }} />{c.from} to {c.to}<br /><small style={{ marginLeft: 18 }}>{WIRE_NAMES[c.role]}, {c.gauge}</small></td>
            <td className="r">{c.cutMm} mm</td>
          </tr>
        ))}</tbody>
      </table>
    </>
  );
}

const share = (v: number) => `${v < 1 ? v.toFixed(1) : Math.round(v)}%`;
function PartsList() {
  const project = useSession(s => s.project)!;
  const bom = useMemo(() => billOfMaterials(project), [project]);
  if (!bom.length) return <div className="empty"><p>The parts you add will be listed here with their mass and a typical price.</p></div>;
  const mass = bom.reduce((s, b) => s + b.totalMassGrams, 0), cost = bom.reduce((s, b) => s + (b.totalCostUsd ?? 0), 0), unpriced = bom.filter(b => b.totalCostUsd == null).length;
  const limit = massLimit(mass, project.settings.maxMassGrams), odd = unknownParts(project);
  return (
    <>
      <div className="row between" style={{ padding: '14px 0 6px' }}><div><h2 style={{ fontSize: 18 }}>About ${cost.toFixed(0)}, {grams(mass)}</h2><p className="muted" style={{ fontSize: 13 }}>Based on typical prices{unpriced ? `, not including ${plural(unpriced, 'part')} without a listed price` : ''}</p></div>
        <button className="icon-btn" title="Download as CSV" aria-label="Download the parts list as CSV" onClick={() => exportBomCsv(project)}><Download /></button></div>
      {limit && <div className="limit"><div className={`meter ${limit.exceeded ? 'bad' : limit.usedPercent > 90 ? 'warn' : ''}`}><i style={{ width: `${Math.min(100, limit.usedPercent)}%` }} /></div><p>{limit.exceeded ? `${grams(-limit.remaining)} over your ${project.settings.maxMassGrams} g limit` : `${grams(limit.remaining)} left of your ${project.settings.maxMassGrams} g limit`}</p></div>}
      {odd.length > 0 && <p className="limit bad">{odd.map(c => c.refDes).join(', ')} {odd.length === 1 ? 'is' : 'are'} not in the library, so {odd.length === 1 ? 'its mass and price are' : 'their masses and prices are'} not included.</p>}
      <table className="table">
        <thead><tr><th>Part</th><th className="r">Mass</th><th className="r">Price</th></tr></thead>
        <tbody>{bom.map(b => (
          <tr key={b.definitionId + b.value} className="pick" onClick={() => useApp.getState().select(project.sheets[0].components.filter(c => b.refDesignators.includes(c.refDes)).map(c => c.id), [], false)}>
            <td>{b.quantity > 1 ? `${b.quantity} × ` : ''}{b.name}<br /><small>{b.refDesignators.join(', ')}{b.value ? `, ${b.value}` : ''}</small></td>
            <td className="r">{grams(b.totalMassGrams)}<br /><small>{share(massShare(b.totalMassGrams, mass))}</small></td><td className="r">{b.totalCostUsd == null ? '' : `$${b.totalCostUsd.toFixed(2)}`}</td>
          </tr>
        ))}</tbody>
      </table>
    </>
  );
}

const MASS_COLORS = { Airframe: '#c79a6b', Eggs: '#f0dcb8', Electronics: '#1e7a63', Ballast: '#64736d', Motor: '#f2541b' };
function RocketSummary() {
  const project = useSession(s => s.project)!, report = useSession(s => s.report);
  const r = project.rocket, m = massBudget(r, report?.analysis.totalMassGrams ?? 0), arc = project.ruleSet === 'arc2027';
  const rows = [['Airframe', m.airframe], ['Eggs', m.eggs], ['Electronics', m.electronics], ['Ballast', m.ballast], ['Motor', m.motor]].filter(x => x[1]) as [keyof typeof MASS_COLORS, number][];
  const cal = report?.stable?.calibers ?? 0;
  return (
    <>
      <div className="score">
        <span className="big"><Roll still ms={450} to={m.liftoff} format={v => `${Math.round(v)} g`} /></span><p>at liftoff{arc ? `, ${m.liftoff <= ARC.maxMassG ? `${Math.floor(ARC.maxMassG - m.liftoff)} g under` : `${Math.ceil(m.liftoff - ARC.maxMassG)} g over`} the ${ARC.maxMassG} g limit` : ''}</p>
      </div>
      <div className="group">
        <div className="massbar" role="img" aria-label="Mass by part of the rocket">{rows.map(([k, v]) => <i key={k} style={{ flex: v, background: MASS_COLORS[k] }} title={`${k} ${grams(v)}`} />)}</div>
        <ul className="legend" style={{ marginTop: 12 }}>{rows.map(([k, v]) => <li key={k}><span className="swatch" style={{ background: MASS_COLORS[k] }} />{k}<b>{grams(v)}</b></li>)}</ul>
      </div>
      <div className="group">
        <h3>Stability</h3>
        <div className="row between" style={{ alignItems: 'baseline' }}><b style={{ font: '600 24px/1 var(--display)' }}>{cal.toFixed(1)} calibers</b><span style={{ fontSize: 14 }}>{cal < 1 ? 'Unstable' : cal < 1.5 ? 'Marginal' : cal <= 4.2 ? 'Stable' : 'Overstable'}</span></div>
        <div style={{ position: 'relative', height: 8, margin: '14px 0 6px', borderRadius: 4, background: `linear-gradient(to right, var(--bad) 0 16.6%, var(--yolk) 16.6% 25%, var(--good) 25% 70%, var(--yolk) 70%)`, opacity: 0.9 }}>
          <i style={{ position: 'absolute', left: `${Math.max(1, Math.min(99, (cal / 6) * 100))}%`, top: -4, width: 4, height: 16, marginLeft: -2, borderRadius: 2, background: 'var(--ink)', boxShadow: '0 0 0 2px var(--surface)' }} />
        </div>
        <div className="row between muted" style={{ fontSize: 13 }}><span>0</span><span>6</span></div>
        <dl className="kv" style={{ marginTop: 12 }}><dt>Center of gravity from nose</dt><dd>{Math.round(report?.stable?.cgMm ?? 0)} mm</dd><dt>Center of pressure from nose</dt><dd>{Math.round(report?.stable?.cpMm ?? 0)} mm</dd><dt>Length</dt><dd>{Math.round(rocketLengthMm(r))} mm</dd></dl>
      </div>
      <div className="group"><Checks only={['Fit', 'Rules']} /></div>
    </>
  );
}

function FlightResult() {
  const project = useSession(s => s.project)!, f = useSession(s => s.report?.flight);
  if (!f) return null;
  const arc = project.ruleSet === 'arc2027', s = arcScore(f.reportedFt, f.durationS, project.site.targetFt), motor = MOTOR_BY_ID[project.rocket.motorId];
  const early = f.idealDelayS - project.rocket.motorDelayS;
  return (
    <>
      <div className="score">
        {arc ? <><span className="big"><Roll still ms={600} to={s.total} format={v => v.toFixed(v < 100 ? 1 : 0)} /></span><p>predicted score (lower is better, and zero is perfect)</p></> : <><span className="big"><Roll still ms={600} to={f.reportedFt} format={feet} /></span><p>predicted altitude</p></>}
        <div className="pair">
          {arc && <div><b>{feet(f.reportedFt)}</b><span>{s.altitude ? `${s.altitude} ft too ${f.reportedFt < project.site.targetFt ? 'low' : 'high'}` : 'On target'}</span></div>}
          <div><b>{secs(f.durationS)}</b><span>{arc ? (s.duration ? `${(s.duration / 4).toFixed(1)} s too ${f.durationS < 37 ? 'short' : 'long'}` : 'Within the time window') : 'flight duration'}</span></div>
          {!arc && <div><b>{Math.round(f.maxSpeedMs * 2.23694)} mph</b><span>top speed</span></div>}
        </div>
      </div>
      <div className="group">
        <h3>Flight details</h3>
        <dl className="kv">
          <dt>Rail exit speed</dt><dd>{Math.round(f.railExitMs * FT_PER_M)} ft/s</dd>
          <dt>Thrust-to-weight ratio</dt><dd>{f.thrustToWeight.toFixed(1)} to 1</dd>
          <dt>Top speed</dt><dd>{Math.round(f.maxSpeedMs * 2.23694)} mph</dd>
          <dt>Peak acceleration</dt><dd>{f.maxAccelG.toFixed(1)} g</dd>
          <dt>Speed at ejection</dt><dd>{Math.round(f.ejectionSpeedMs * FT_PER_M)} ft/s</dd>
          <dt>Descent speed</dt><dd>{Math.round(f.descentMs * FT_PER_M)} ft/s</dd>
          <dt>Landing distance</dt><dd>{Math.round(Math.abs(f.driftM) * FT_PER_M)} ft</dd>
        </dl>
        {motor && Math.abs(early) > 0.6 && <p style={{ marginTop: 12 }}>The ideal ejection delay for this flight is {f.idealDelayS.toFixed(1)} seconds. With the current {project.rocket.motorDelayS} second delay, the parachute opens {early > 0 ? 'before' : 'after'} the rocket reaches its highest point.</p>}
      </div>
      <div className="group"><Checks only={['Rules', 'Safety']} /></div>
      <p className="muted" style={{ fontSize: 13, paddingBottom: 8 }}>These results are estimates. After a real flight, add it to the log and use it to calibrate the simulation.</p>
    </>
  );
}

const Count = ({ errors, warnings }: { errors: number; warnings: number }) => errors || warnings ? <span className={`n${errors ? '' : ' warn'}`}>{errors || warnings}</span> : null;

export default function Inspector() {
  const mode = useApp(s => s.mode), tab = useApp(s => s.tab), selection = useApp(s => s.selection), up = useApp(s => s.sheet === 'right');
  const parts = useSession(s => s.project!.sheets[0].components), a = useSession(s => s.report?.analysis);
  const chosen = parts.filter(c => selection.parts.includes(c.id));
  const [errors, warnings] = [a?.errorCount ?? 0, a?.warningCount ?? 0];
  const items: { id: SideTab; label: string; badge?: React.ReactNode }[] = [
    ...(chosen.length ? [{ id: 'part' as const, label: 'Part' }] : []),
    { id: 'checks', label: 'Checks', badge: <Count errors={errors} warnings={warnings} /> }, { id: 'power', label: 'Power' }, { id: 'wiring', label: 'Wires' }, { id: 'list', label: 'Parts' },
  ];
  const at = tab === 'part' && !chosen.length ? 'checks' : tab;
  return (
    <aside className={`panel right${up ? ' up' : ''}`} aria-label={mode === 'fly' ? 'Flight result' : mode === 'rocket' ? 'Rocket summary' : 'Details'}>
      {mode === 'rocket' || mode === 'fly' ? (
        <><div className="panel-head"><h2>{mode === 'rocket' ? 'Rocket summary' : 'Predicted flight'}</h2></div><div className="panel-body" key={mode}>{mode === 'rocket' ? <RocketSummary /> : <FlightResult />}</div></>
      ) : (
        <>
          <Tabs label="Details" items={items} value={at} onChange={id => useApp.setState({ tab: id })} />
          <div className="panel-body" role="tabpanel" key={at}>
            {at === 'part' && (chosen.length === 1 ? <PartPanel key={chosen[0].id} c={chosen[0]} /> : <Several list={chosen} />)}
            {at === 'checks' && <Checks />}
            {at === 'power' && <Power />}
            {at === 'wiring' && <Wiring />}
            {at === 'list' && <PartsList />}
          </div>
        </>
      )}
    </aside>
  );
}

const Several = ({ list }: { list: ComponentInstance[] }) => (
  <div className="stack" style={{ paddingTop: 16 }}>
    <h2 style={{ fontSize: 18 }}>{list.length} parts selected</h2>
    <p style={{ fontSize: 14 }}>Total mass of {grams(list.reduce((s, c) => s + (CATALOG_BY_ID[c.definitionId]?.massGrams ?? 0), 0))}</p>
    <div className="row"><button className="btn small" onClick={() => rotate(list.map(c => c.id))}><RotateCw />Rotate</button><button className="btn small" onClick={() => useApp.getState().select(useSession.getState().duplicate(list.map(c => c.id)))}><Copy />Duplicate</button><button className="btn small" onClick={() => { useSession.getState().removeParts(list.map(c => c.id)); useApp.getState().select([]); }}><Trash2 />Delete</button></div>
  </div>
);
