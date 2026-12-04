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
