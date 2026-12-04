import { describe, expect, it } from 'vitest';
import { inr, label, monthLabel } from '../lib/format';
import { qs } from '../lib/api';

describe('formatting', () => {
  it('formats paise as rupees with Indian grouping', () => expect(inr(1234500)).toBe('₹12,345'));
  it('keeps real paise', () => expect(inr(12350)).toBe('₹123.50'));
  it('labels enum values', () => expect(label('NOTICE_PERIOD')).toBe('Notice period'));
  it('formats a month', () => expect(monthLabel('2030-02')).toContain('2030'));
  it('builds query strings without empty values', () => expect(qs({ a: 1, b: '', c: undefined, d: 'x y' })).toBe('?a=1&d=x+y'));
});
