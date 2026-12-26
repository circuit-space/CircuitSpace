import type { AnalysisResult } from '../types';
import { massShare } from '../electrical/mass';

function csvText(value: string): string {
  // References can originate in imported projects. Keep spreadsheet formulas inert.
  const text = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function massCsv(analysis: AnalysisResult): string {
  const rows = analysis.massByComponent.map(part => [
    csvText(part.refDes),
    csvText(part.name),
    csvText(part.category),
    part.massGrams,
    massShare(part.massGrams, analysis.totalMassGrams).toFixed(4),
  ].join(','));
  for (const part of analysis.missingMass) {
    rows.push([csvText(part.refDes), csvText(part.definitionId), 'Missing catalog entry', '', ''].join(','));
  }
  return ['Reference,Component,Category,Mass (g),Share of known mass (%)', ...rows].join('\r\n') + '\r\n';
}
