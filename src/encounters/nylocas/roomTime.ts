/** A time as the raid writes it: 3:54.6 for 391 ticks. */
export function formatRoomTime(ticks: number): string {
  const tenths = ticks * 6;
  const seconds = Math.floor(tenths / 10) % 60;
  return `${Math.floor(tenths / 600)}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
}
