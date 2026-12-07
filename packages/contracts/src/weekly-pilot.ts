export type WeeklyPilot = { workspaceId: string; brandId: string; channelAccountId: string;
  weekOf: string; timeZone: string };

export function readWeeklyPilot(env: Record<string, string | undefined>): WeeklyPilot | null {
  if (env.KAIRO_WEEKLY_INSTAGRAM_PREVIEW !== "1") return null;
  const [workspaceId = "", brandId = "", channelAccountId = "", weekOf = "", timeZone = "", ...extra] =
    (env.KAIRO_WEEKLY_INSTAGRAM_PILOT ?? "").split(",");
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (extra.length || ![workspaceId, brandId, channelAccountId].every(v => uuid.test(v ?? "")) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(weekOf ?? "") || !timeZone) return null;
  const monday = new Date(`${weekOf}T00:00:00Z`);
  if (weekOf.startsWith("0000") || monday.getUTCDay() !== 1 || monday.toISOString().slice(0, 10) !== weekOf) return null;
  try {
    if (new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone !== timeZone) return null;
  } catch { return null; }
  return { workspaceId, brandId, channelAccountId, weekOf, timeZone };
}
