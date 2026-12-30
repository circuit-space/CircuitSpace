import { describe, expect, it } from 'vitest';
import { billOfMaterials, bomCsv } from '../../export';
import { TEMPLATES } from '../../templates';
import { analyzeCircuit } from '../analysisEngine';

describe('Mass reporting', () => {
  it.each(TEMPLATES)('gives the same total in the parts list and the analysis for $id', template => {
    const project = template.create(), result = analyzeCircuit(project.sheets[0], project.settings);
    expect(result.massByCategory.reduce((sum, c) => sum + c.massGrams, 0)).toBeCloseTo(result.totalMassGrams);
    expect(billOfMaterials(project).reduce((sum, b) => sum + b.totalMassGrams, 0)).toBeCloseTo(result.totalMassGrams);
  });

  it('leaves the mass of an unknown part blank instead of zero', () => {
    const project = TEMPLATES[0].create(), sheet = project.sheets[0];
    sheet.components = [{ ...sheet.components[0], definitionId: 'unknown', refDes: 'U1' }]; sheet.wires = [];
    expect(bomCsv(project)).toContain('"U1","unknown","","Not in the library","1","","","","",""');
  });

  it('counts repeated parts together and escapes names from imported files', () => {
    const project = TEMPLATES[0].create(), sheet = project.sheets[0];
    const part = { ...sheet.components[0], definitionId: 'lipo_1s' };
    sheet.components = [part, { ...part, id: 'duplicate', refDes: ' =A1,"test"' }]; sheet.wires = [];
    const [row] = billOfMaterials(project), text = bomCsv({ ...project, sheets: [{ ...sheet, components: [sheet.components[1]] }] });
    expect(row).toMatchObject({ quantity: 2, totalMassGrams: row.massGrams * 2 });
    expect(bomCsv(project).trim().split('\r\n')).toHaveLength(2);
    expect(text).toContain('"\' =A1,""test"""');
  });
});
