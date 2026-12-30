import { expect, it } from 'vitest';
import { copyName } from './copyName';

it('keeps repeated and nested project copies distinguishable', () => {
  expect(copyName('Logger', [])).toBe('Logger (copy)');
  const projects = [{ name: 'Logger (copy)' }, { name: 'LOGGER (COPY 2)' }];
  expect(copyName('Logger', projects)).toBe('Logger (copy 3)');
  expect(copyName('Logger (copy)', projects)).toBe('Logger (copy 3)');
});
