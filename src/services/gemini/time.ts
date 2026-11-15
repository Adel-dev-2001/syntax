/**
 * Returns today's calendar date in America/Los_Angeles (Pacific Time) as YYYY-MM-DD,
 * matching Google AI Studio's daily RPD quota reset boundary.
 */
export function getPacificDateKey(now: number = Date.now()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(now));
  } catch {
    // Fallback to UTC date in environments missing ICU timezone data.
    return new Date(now).toISOString().slice(0, 10);
  }
}
