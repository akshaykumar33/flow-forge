import { expect, it } from 'vitest';
import { newId } from '../src/editing';

it('makes short, readable ids that the text does not use', () => {
  expect(newId('Azure SQL Database', '')).toBe('azure_sql_database');
  expect(newId('Step', 'flowchart LR\n  step --> step_2')).toBe('step_3');
  // Mermaid reads this word as the end of a group.
  expect(newId('End', '')).toBe('end_2');
  expect(newId('データ', '')).toBe('node');
});
