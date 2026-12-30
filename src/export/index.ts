import { createElement } from 'react';
import type { BOMEntry, Project } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { WIRE_NAMES } from '../electrical/autowire';
import { massShare } from '../electrical/mass';
import { cutList } from '../electrical/harness';
import { buildNetGraph } from '../electrical/netGraph';
import { boardOf, massBudget, rocketLengthMm } from '../rocket/config';
import { preflight } from '../rocket/preflight';
import { arcScore } from '../rocket/sim';
import { MOTOR_BY_ID } from '../rocket/motors';
import { migrateProject } from '../projects/migrate';
import { copyProject } from '../state/sessionStore';
import { runChecks } from '../validation/rules';

const fileName = (p: Project, suffix: string) => `${p.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'project'}${suffix}`;

function download(data: Blob | string, name: string, type = 'text/plain') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: `${type};charset=utf-8` }) : data);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Quote every cell, and stop a name that starts like a formula from running as one. */
const csv = (rows: (string | number | null)[][]) =>
  rows.map(r => r.map(c => { const s = String(c ?? ''); return `"${(/^\s*[=+@\t\r]|^\s*-(?![\d.]+$)/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; }).join(',')).join('\r\n');

const VALUE_KEYS = ['resistance', 'resistanceOhm', 'value', 'capacitance', 'capacitanceUf', 'ratingA', 'capacityMah'];
export function billOfMaterials(project: Project): BOMEntry[] {
  const rows = new Map<string, BOMEntry>();
  for (const c of project.sheets.flatMap(s => s.components)) {
    const def = CATALOG_BY_ID[c.definitionId];
    if (!def) continue;
    const k = VALUE_KEYS.find(key => def.editableProps.some(p => p.key === key)), prop = def.editableProps.find(p => p.key === k);
    const value = prop && !def.isSource ? `${c.properties[prop.key] ?? prop.defaultValue}${prop.unit ? ` ${prop.unit}` : ''}` : '';
    const key = `${def.id}|${value}`;
    const row = rows.get(key) ?? { definitionId: def.id, refDesignators: [], name: def.name, category: def.category, description: def.description, quantity: 0, massGrams: def.massGrams, totalMassGrams: 0, unitCostUsd: def.costUsd ?? null, totalCostUsd: def.costUsd != null ? 0 : null, value };
    row.quantity++; row.refDesignators.push(c.refDes); row.totalMassGrams += def.massGrams;
    if (row.totalCostUsd != null) row.totalCostUsd += def.costUsd!;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.totalMassGrams - a.totalMassGrams);
}

/** Parts from an imported file that are not in the library, so their mass and price are unknown. */
export const unknownParts = (p: Project) => p.sheets.flatMap(s => s.components).filter(c => !CATALOG_BY_ID[c.definitionId]);

export const exportProjectJson = (p: Project) => download(JSON.stringify({ ...p, thumb: undefined }, null, 2), fileName(p, '.cspace.json'), 'application/json');

export const bomCsv = (p: Project) => { const list = billOfMaterials(p), all = list.reduce((g, b) => g + b.totalMassGrams, 0); return csv([
  ['Reference', 'Part', 'Value', 'Category', 'Quantity', 'Mass each (g)', 'Total mass (g)', 'Share of mass (%)', 'Typical price each (USD)', 'Total price (USD)'],
  ...list.map(b => [b.refDesignators.join(' '), b.name, b.value, b.category, b.quantity, b.massGrams, Number(b.totalMassGrams.toFixed(2)), Number(massShare(b.totalMassGrams, all).toFixed(1)), b.unitCostUsd, b.totalCostUsd != null ? Number(b.totalCostUsd.toFixed(2)) : null]),
  ...unknownParts(p).map(c => [c.refDes, c.definitionId, '', 'Not in the library', 1, null, null, null, null, null]),
]); };
export const exportBomCsv = (p: Project) => download(bomCsv(p), fileName(p, '-parts.csv'), 'text/csv');

export const exportCutListCsv = (p: Project) => download(csv([
  ['From', 'To', 'Color', 'Gauge', 'Cut length (mm)'], ...cutList(p.sheets[0], boardOf(p)).map(c => [c.from, c.to, WIRE_NAMES[c.role], c.gauge, c.cutMm]),
]), fileName(p, '-wires.csv'), 'text/csv');

export function netlistCsv(p: Project) {
  const sheet = p.sheets[0];
  const name = (id: string, pin: string) => { const c = sheet.components.find(x => x.id === id); return `${c?.refDes}.${CATALOG_BY_ID[c?.definitionId ?? '']?.pins.find(q => q.id === pin)?.label ?? pin}`; };
  return csv([['Net', 'Voltage', 'Pins', 'Connections'], ...[...buildNetGraph(sheet).values()].filter(n => n.pins.length > 1).map(n => [n.name, n.inferredVoltageV != null ? Number(n.inferredVoltageV.toFixed(2)) : null, n.pins.length, n.pins.map(q => name(q.componentId, q.pinId)).join(' ')])]);
}
export const exportNetlistCsv = (p: Project) => download(netlistCsv(p), fileName(p, '-netlist.csv'), 'text/csv');

async function schematicSvg(p: Project) {
  const [{ renderToStaticMarkup }, { SchematicDrawing }] = await Promise.all([import('react-dom/server'), import('../editor/drawing')]);
  return renderToStaticMarkup(createElement(SchematicDrawing, { sheet: p.sheets[0] }));
}
export async function exportSchematicSvg(p: Project) {
  if (!p.sheets[0].components.length) throw new Error('Add at least one part before you export the schematic.');
  download(await schematicSvg(p), fileName(p, '-schematic.svg'), 'image/svg+xml');
}

/** How much of the picture has anything drawn on it. */
function drawnArea(view: HTMLCanvasElement) {
  const c = document.createElement('canvas'), w = (c.width = 200), h = (c.height = Math.round((200 * view.height) / view.width)), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(view, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < w * h; i++) if (px[i * 4 + 3] > 12) { const x = i % w, y = Math.floor(i / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  if (x1 <= x0) return { x: 0, y: 0, w: view.width, h: view.height };
  const k = view.width / w, pad = 3;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(h, y1 + pad);
  return { x: x0 * k, y: y0 * k, w: (x1 - x0) * k, h: (y1 - y0) * k };
}

/** The 3D view as it stands, on a plain background. */
function sceneImage(background: string, trim = false): HTMLCanvasElement | null {
  const view = document.querySelector<HTMLCanvasElement>('.view canvas');
  if (!view || !view.width) return null;
  const c = document.createElement('canvas');
  const a = trim ? drawnArea(view) : { x: 0, y: 0, w: view.width, h: view.height };
  c.width = a.w; c.height = a.h;
  const g = c.getContext('2d')!;
  g.fillStyle = background; g.fillRect(0, 0, c.width, c.height); g.drawImage(view, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
  return c;
}
export async function exportScenePng(p: Project) {
  const c = sceneImage(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#eaf0ed');
  if (!c) throw new Error('Open the Build, Rocket or Flight view before you export an image.');
  const blob = await new Promise<Blob | null>(done => c.toBlob(done, 'image/png'));
  if (blob) download(blob, fileName(p, '.png'));
}

async function rasterize(svg: string, width: number): Promise<{ data: string; ratio: number }> {
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    const c = document.createElement('canvas');
    c.width = width; c.height = Math.round((width * img.height) / img.width);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/png'), ratio: c.height / c.width };
  } finally { URL.revokeObjectURL(url); }
}

/** The middle of the bench, small enough to keep with the project. */
export function benchThumb(): string | null {
  const view = document.querySelector<HTMLCanvasElement>('.view canvas');
  // Not while a design is still putting itself together
  if (!view || view.width < 300 || view.dataset.building) return null;
  const c = document.createElement('canvas'), w = view.width * (view.clientWidth > 1020 ? 0.64 : 1), h = w * 0.6;
  c.width = 480; c.height = 288;
  c.getContext('2d')!.drawImage(view, (view.width - w) / 2, Math.max(0, view.height * 0.43 - h / 2), w, h, 0, 0, 480, 288);
  return c.toDataURL('image/webp', 0.82);
}

/** Built-in PDF fonts cover Latin-1 only. */
const plain = (s: string) => s.replace(/Ω/g, ' ohm').replace(/µ/g, 'u').replace(/[−–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\xff]/g, '');

/** Everything a team needs at the bench and on the field, on paper. */
export async function exportPdf(p: Project) {
  if (!p.sheets[0].components.length) throw new Error('Add at least one part before you export the build sheet.');
  const [{ jsPDF }, table] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = table.default;
  const doc = new jsPDF({ unit: 'mm', format: 'letter', compress: true }), W = 215.9, L = 16, R = W - L, report = runChecks(p), a = report.analysis;
  let y = 20;
  const end = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const room = (mm: number) => { if (y + mm > 262) { doc.addPage(); y = 20; } };
  const heading = (t: string, need = 40) => { room(need); doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(20, 32, 28).text(t, L, y); y += 5; };
  const grid = (head: string[], body: (string | number)[][], right: number[] = []) => {
    autoTable(doc, {
      startY: y, showHead: head.some(Boolean) ? 'everyPage' : 'never', margin: { left: L, right: L, bottom: 18 }, head: [head.map(plain)], body: body.map(r => r.map(c => plain(String(c)))), theme: 'plain',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 1.5, bottom: 1.5, left: 0, right: 3 }, textColor: [20, 32, 28], lineColor: [214, 222, 218], lineWidth: { bottom: 0.2 } as unknown as number },
      headStyles: { textColor: [100, 115, 109], fontStyle: 'normal' }, columnStyles: Object.fromEntries(right.map(i => [i, { halign: 'right' as const }])),
      didParseCell: d => { if (d.section === 'head' && right.includes(d.column.index)) d.cell.styles.halign = 'right'; },
    });
    y = end() + 11;
  };

  doc.setFont('helvetica', 'bold').setFontSize(22).setTextColor(20, 32, 28);
  const title = doc.splitTextToSize(plain(p.name) || 'Build sheet', R - L);
  doc.text(title, L, y); y += title.length * 8.5;
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(74, 90, 84);
  const m = p.ruleSet !== 'ground' ? massBudget(p.rocket, a.totalMassGrams) : null, f = report.flight;
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`, hours = a.estimatedRuntimeHours;
  const state = a.errorCount ? `It has ${count(a.errorCount, 'problem')} to fix before you build it.` : a.warningCount ? `It passed every required check and has ${count(a.warningCount, 'warning')}.` : 'It passed every check.';
  const about = doc.splitTextToSize(`This design has ${count(a.componentCount, 'part')} with a total mass of ${a.totalMassGrams.toFixed(0)} g${hours != null ? ` and runs for about ${hours < 10 ? hours.toFixed(1) : hours.toFixed(0)} hours on its battery` : ''}. ${state}`, R - L);
  doc.text(about, L, y); y += about.length * 4.6 + 0.6;
  doc.text(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), L, y); y += 8;

  const picture = sceneImage('#ffffff', true);
  if (picture && picture.width > 300) { const h = Math.min(92, ((R - L) * picture.height) / picture.width), w = (h * picture.width) / picture.height; doc.addImage(picture.toDataURL('image/jpeg', 0.9), 'JPEG', (W - w) / 2, y, w, h); y += h + 8; }

  if (f && m) {
    const s = arcScore(f.reportedFt, f.durationS, p.site.targetFt), motor = MOTOR_BY_ID[p.rocket.motorId];
    heading('Predicted flight', 70);
    grid(['', ''], [
      ['Motor', `${motor?.maker ?? ''} ${p.rocket.motorId}, ${p.rocket.motorDelayS} s delay`], ['Liftoff mass', `${m.liftoff.toFixed(0)} g, with ${p.rocket.ballastG} g of ballast`], ['Length', `${rocketLengthMm(p.rocket).toFixed(0)} mm`],
      ['Altitude', `${f.reportedFt.toFixed(0)} ft`], ['Flight time', `${f.durationS.toFixed(1)} s`], ['Rail exit speed', `${(f.railExitMs * 3.28084).toFixed(0)} ft/s`], ['Stability', `${report.stable!.calibers.toFixed(1)} calibers`], ['Parachute', `${p.rocket.chuteDiameterCm} cm`],
      ...(p.ruleSet === 'arc2027' ? [['ARC score', s.total.toFixed(1)]] : []),
    ]);
  }

  const issues = report.issues.filter(i => i.severity !== 'info');
  if (issues.length) { heading('Problems to fix'); grid(['Problem', 'Details'], issues.map(i => [i.title, i.message])); }

  const art = await rasterize(await schematicSvg(p), 2400), sw = Math.min(R - L, 165 / art.ratio), sh = sw * art.ratio;
  heading('Schematic', sh + 8); doc.addImage(art.data, 'PNG', L, y, sw, sh, undefined, 'MEDIUM'); y += sh + 11;

  const cuts = cutList(p.sheets[0], boardOf(p));
  if (cuts.length) { heading('Wire cutting list'); grid(['From', 'To', 'Color', 'Gauge', 'Length'], cuts.map(c => [c.from, c.to, WIRE_NAMES[c.role], c.gauge, `${c.cutMm} mm`]), [4]); }
  heading('Parts list'); grid(['Quantity', 'Part', 'Labels', 'Mass'], billOfMaterials(p).map(b => [b.quantity, `${b.name}${b.value ? `, ${b.value}` : ''}`, b.refDesignators.join(', '), `${b.totalMassGrams.toFixed(1)} g`]), [3]);

  doc.addPage(); y = 20;
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(20, 32, 28).text('Launch checklist', L, y); y += 10;
  for (const g of preflight(p)) {
    room(20); doc.setFont('helvetica', 'bold').setFontSize(11).text(g.title, L, y); y += 6;
    doc.setFont('helvetica', 'normal').setFontSize(10);
    for (const i of g.items) {
      const lines = doc.splitTextToSize(plain(i.text), R - L - 9);
      room(lines.length * 5 + 3); doc.setDrawColor(100, 115, 109).roundedRect(L, y - 3.4, 4, 4, 0.7, 0.7); doc.text(lines, L + 8, y); y += lines.length * 4.6 + 2.6;
    }
    y += 4;
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) { doc.setPage(i); doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(100, 115, 109).text(`${plain(p.name)}, page ${i} of ${doc.getNumberOfPages()}`, L, 271); doc.text('Made with CircuitSpace', R, 271, { align: 'right' }); }
  doc.save(fileName(p, '-build-sheet.pdf'));
}

export async function readProjectFile(file: File): Promise<Project> {
  let raw: unknown;
  try { raw = JSON.parse(await file.text()); } catch { throw new Error('That file is not a CircuitSpace design.'); }
  const p = migrateProject(raw as Partial<Project>);
  // A fresh id, so importing never replaces a project you already have
  return copyProject(p, p.name);
}
