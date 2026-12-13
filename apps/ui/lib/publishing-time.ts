const keyPrefix = "kairo:publishing-time-zone:";
const numeric = new Map<string, Intl.DateTimeFormat>();

export function normalizePublishingZone(zone: unknown): string | undefined {
  if (typeof zone !== "string" || !zone || zone.length > 100) return undefined;
  try { return new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone; }
  catch { return undefined; }
}

export function browserPublishingZone(): string {
  return normalizePublishingZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? "UTC";
}

export function readPublishingZone(brandId?: string): { zone: string; selected: boolean } {
  if (brandId) {
    try {
      const zone = normalizePublishingZone(window.localStorage.getItem(keyPrefix + brandId));
      if (zone) return { zone, selected: true };
    } catch { /* local storage can be disabled */ }
  }
  return { zone: browserPublishingZone(), selected: false };
}

export function writePublishingZone(brandId: string | undefined, zone: string | undefined): void {
  if (!brandId) return;
  try {
    if (zone) window.localStorage.setItem(keyPrefix + brandId, zone);
    else window.localStorage.removeItem(keyPrefix + brandId);
  } catch { /* still allow a session selection */ }
}

export function publishingZones(current: string): string[] {
  return [...new Set(["UTC", current, ...(Intl.supportedValuesOf?.("timeZone") ?? [])])].sort();
}

/**
 * Deterministic starter list, identical on server and browser, so the
 * Calendar time-zone selector is usable immediately instead of sitting
 * disabled until hydration. The full browser catalog replaces it after mount.
 */
export const initialPublishingZones = [
  "UTC", "Europe/Malta", "Europe/London", "Europe/Berlin", "Asia/Kolkata",
  "Asia/Dubai", "America/New_York", "America/Chicago", "America/Los_Angeles",
  "Australia/Sydney",
];

export function zonedWallTime(value: Date | string, zone: string): string {
  let formatter = numeric.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone, calendar: "iso8601", numberingSystem: "latn", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    });
    numeric.set(zone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(typeof value === "string" ? new Date(value) : value)
    .map(({ type, value: part }) => [type, part]));
  return `${parts.year!.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Calendar arithmetic uses UTC midnight containers for civil dates, not real instants. */
export function zonedCalendarDate(value: Date | string, zone: string): Date {
  return new Date(zonedWallTime(value, zone).slice(0, 10) + "T00:00:00Z");
}

export type PublishingInstant = { status: "ok"; iso: string } |
  { status: "invalid" | "gap" | "fold" };

export function fromWallTime(wall: string, zone: string): PublishingInstant {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall) || !normalizePublishingZone(zone))
    return { status: "invalid" };
  const naive = Date.parse(wall + ":00Z");
  if (!Number.isFinite(naive) || new Date(naive).toISOString().slice(0, 16) !== wall)
    return { status: "invalid" };
  // Sample both sides of the possible transition. Round-trip each distinct
  // offset rather than allowing Date to silently pick an occurrence.
  const day = 86_400_000;
  const offsets = new Set([-2, -1, 0, 1, 2].map(n => {
    const sample = naive + n * day;
    return Date.parse(zonedWallTime(new Date(sample), zone) + ":00Z") - sample;
  }));
  const matches = [...offsets].map(offset => naive - offset)
    .filter(candidate => zonedWallTime(new Date(candidate), zone) === wall);
  if (matches.length !== 1) return { status: matches.length ? "fold" : "gap" };
  return { status: "ok", iso: new Date(matches[0]!).toISOString() };
}

export function publishingTimeError(result: PublishingInstant, now = Date.now()): string | undefined {
  if (result.status === "gap") return "This time does not exist because the clocks change. Choose a different time.";
  if (result.status === "fold") return "This time occurs twice because the clocks change. Choose another time, or switch to UTC to select the exact occurrence.";
  if (result.status !== "ok" || Date.parse(result.iso) <= now) return "Choose a future date and time.";
  return undefined;
}

/** True only for a wall time that exists once in `zone` and is still ahead. */
export function isFutureWallSlot(date: string, time: string, zone: string, now = Date.now()): boolean {
  const result = fromWallTime(`${date}T${time}`, zone);
  return result.status === "ok" && Date.parse(result.iso) > now;
}

/**
 * Next sensible default slot: at least an hour ahead, rounded up to the
 * hour in the publishing zone. Never returns a past, nonexistent (DST gap)
 * or ambiguous (DST fold) wall time.
 */
export function nextFutureWallSlot(zone: string, now = Date.now()): { date: string; time: string } {
  let candidate = now + 60 * 60_000;
  for (let attempt = 0; attempt < 72; attempt += 1) {
    const wall = zonedWallTime(new Date(candidate), zone);
    const minutes = Number(wall.slice(14));
    const rounded = minutes === 0 ? wall : zonedWallTime(new Date(candidate + (60 - minutes) * 60_000), zone);
    const date = rounded.slice(0, 10);
    const time = `${rounded.slice(11, 13)}:00`;
    if (isFutureWallSlot(date, time, zone, now)) return { date, time };
    candidate += 60 * 60_000;
  }
  const fallback = zonedWallTime(new Date(now + 24 * 60 * 60_000), "UTC");
  return { date: fallback.slice(0, 10), time: "10:00" };
}
