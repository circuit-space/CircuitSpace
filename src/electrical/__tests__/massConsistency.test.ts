// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TEMPLATES } from '../../templates';
import { generateBomData } from '../../export';
import { massCsv } from '../../export/massCsv';
import { analyzeCircuit } from '../analysisEngine';

describe('Mass reporting', () => {
  it.each(TEMPLATES)('reconciles BOM, category and individual masses for $id', template => {
    const project = template.create();
    const bom = generateBomData(project);
    const totals = project.sheets.map(sheet => {
      const result = analyzeCircuit(sheet, project.settings);
      expect(result.massByComponent.length + result.missingMass.length).toBe(sheet.components.length);
      expect(result.massByComponent.reduce((sum, p) => sum + p.massGrams, 0)).toBeCloseTo(result.totalMassGrams);
      expect(result.massByCategory.reduce((sum, c) => sum + c.massGrams, 0)).toBeCloseTo(result.totalMassGrams);
      return result.totalMassGrams;
    });
    expect(bom.reduce((sum, item) => sum + item.totalMassGrams, 0))
      .toBeCloseTo(totals.reduce((sum, mass) => sum + mass, 0));
  });

  it('exports uncatalogued components with blank mass instead of zero', () => {
    const project = TEMPLATES.find(t => t.id === 'tpl-baro-flight')!.create();
    const sheet = project.sheets[0];
    sheet.components = [{ ...sheet.components[0], definitionId: 'unknown', refDes: 'U1' }];
    const result = analyzeCircuit(sheet, project.settings);
    expect(result.missingMass).toEqual([{ refDes: 'U1', definitionId: 'unknown' }]);
    expect(massCsv(result)).toContain('"U1","unknown",Missing catalog entry,,');
  });

  it('keeps duplicate parts separate and escapes imported reference names', () => {
    const project = TEMPLATES.find(t => t.id === 'tpl-baro-flight')!.create();
    const sheet = project.sheets[0];
    const part = { ...sheet.components[0], definitionId: 'lipo_1s' };
    sheet.components = [part, { ...part, id: 'duplicate', refDes: '=A1,"test"' }];
    sheet.wires = [];
    const result = analyzeCircuit(sheet, project.settings);
    expect(result.massByComponent).toHaveLength(2);
    const csv = massCsv(result);
    expect(csv).toContain('"\'=A1,""test"""');
    expect(csv.trim().split('\r\n')).toHaveLength(3);
    expect(csv.match(/,50\.0000/g)).toHaveLength(2);
  });
});
