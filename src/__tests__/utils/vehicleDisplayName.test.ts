import { describe, expect, it } from 'vitest';
import { vehicleDisplayName, vehicleIdentity } from '../../utils/vehicleDisplayName';

describe('vehicle identity without a separate title', () => {
  it('uses brand and model rather than a legacy brand-only title', () => {
    expect(vehicleDisplayName({title: 'Toyota', brand: 'Toyota', model: 'ISIS'})).toBe('Toyota ISIS');
    expect(vehicleIdentity('  Toyota ', '  Land  Cruiser  ')).toBe('Toyota Land Cruiser');
  });
  it('does not duplicate a make already included in a model', () => {
    expect(vehicleIdentity('Toyota', 'Toyota Noah')).toBe('Toyota Noah');
  });
  it('preserves usable legacy labels if a historical projection lacks the model', () => {
    expect(vehicleDisplayName({title: '2017 Golf TSI', brand: 'VW'})).toBe('2017 Golf TSI');
  });
});
