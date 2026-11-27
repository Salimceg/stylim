import { afterEach, describe, expect, it, vi } from 'vitest';
import { calendarDateAt, localCalendarDate, wearCalendarDate } from '../src';
afterEach(() => vi.restoreAllMocks());
describe('calendar days independent of server timezone', () => {
  it('handles both sides of midnight and fractional-hour timezone offsets', () => {
    expect(calendarDateAt('2026-10-01T22:00:00Z', 180)).toBe('2026-10-02');
    expect(calendarDateAt('2026-10-02T02:00:00Z', -420)).toBe('2026-10-01');
    expect(calendarDateAt('2026-12-31T23:00:00Z', 345)).toBe('2027-01-01');
    expect(calendarDateAt('2026-03-01T00:00:00Z', -60)).toBe('2026-02-28');
  });
  it('derives quick-planner defaults from the device calendar', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-180);
    expect(localCalendarDate(new Date('2026-10-01T22:00:00Z'))).toBe('2026-10-02');
  });
  it('preserves a recorded wear day when the user travels and supports legacy timestamps', () => {
    expect(wearCalendarDate({ wornAt: '2026-10-01T22:00:00Z', wornOn: '2026-10-02' }, -420)).toBe(
      '2026-10-02',
    );
    expect(wearCalendarDate({ wornAt: '2026-10-01T22:00:00Z' }, 180)).toBe('2026-10-02');
    expect(wearCalendarDate({ wornAt: 'invalid' }, 180)).toBeNull();
  });
  it('rejects invalid instants and timezone offsets', () => {
    expect(() => calendarDateAt('invalid', 0)).toThrow();
    for (const offset of [841, -841, 1.5, NaN, Infinity]) expect(() => calendarDateAt(0, offset)).toThrow();
  });
});
