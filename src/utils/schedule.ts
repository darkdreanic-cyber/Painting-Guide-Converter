// Starting work at a time of day: "23:00" tonight, or tomorrow if that has passed.

/** The next moment the clock on this device reads `time` ("23:00"), as epoch ms. Null for anything that is not a time. */
export function nextTimeOfDay(time: string, now = new Date()): number | null {
  const [, hours, minutes] = /^(\d{1,2}):(\d{2})$/.exec(time.trim()) ?? [];
  if (hours === undefined || Number(hours) > 23 || Number(minutes) > 59) {return null;}
  const at = new Date(now);
  at.setHours(Number(hours), Number(minutes), 0, 0);
  // Already past, or this very minute: tomorrow.
  if (at.getTime() - now.getTime() < 30_000) {at.setDate(at.getDate() + 1);}
  return at.getTime();
}

/** "23:00", for saying when a held queue will start. */
export function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/**
 * "at about 08:01 tomorrow morning": when something set for `at` will happen, said as a
 * person would on this device's clock.
 */
export function aboutWhen(at: number, now = Date.now()): string {
  const then = new Date(at);
  const hour = then.getHours();
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const today = new Date(now);
  const sameDay = then.toDateString() === today.toDateString();
  const day = sameDay ? 'this' : 'tomorrow';
  return `at about ${clockTime(at)} ${day} ${part}`;
}
