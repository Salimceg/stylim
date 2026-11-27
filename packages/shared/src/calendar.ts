/** Offset is minutes east of UTC (the opposite sign of Date#getTimezoneOffset). */
export function calendarDateAt(instant: string | number | Date, utcOffsetMinutes = 0): string {
  if (!Number.isInteger(utcOffsetMinutes) || Math.abs(utcOffsetMinutes) > 840)
    throw new Error('Geçersiz saat dilimi farkı.');
  const date = new Date(new Date(instant).getTime() + utcOffsetMinutes * 60_000);
  if (!Number.isFinite(date.getTime())) throw new Error('Geçersiz tarih.');
  return date.toISOString().slice(0, 10);
}

export function localCalendarDate(date = new Date()): string {
  return calendarDateAt(date, -date.getTimezoneOffset());
}

/** New records keep the day where they were worn; legacy instants use the caller's offset. */
export function wearCalendarDate(
  log: { wornAt: string; wornOn?: string },
  utcOffsetMinutes = 0,
): string | null {
  if (log.wornOn) return log.wornOn;
  if (!Number.isFinite(Date.parse(log.wornAt))) return null;
  return calendarDateAt(log.wornAt, utcOffsetMinutes);
}
