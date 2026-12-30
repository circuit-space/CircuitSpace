import type { PropertyDefinition } from '../types';

export function prop(
  key: string,
  label: string,
  type: PropertyDefinition['type'],
  defaultValue: string | number | boolean,
  unit?: string,
  extra?: Partial<PropertyDefinition>,
): PropertyDefinition {
  return { key, label, type, defaultValue, unit, ...extra };
}
