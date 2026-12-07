import { readWeeklyPilot } from "@kairo/contracts/weekly-pilot";

export const weeklyFixture = () => process.env.KAIRO_E2E === "1" &&
  process.env.KAIRO_WEEKLY_INSTAGRAM_PREVIEW === "1" &&
  process.env.KAIRO_API_URL === "http://127.0.0.1:4189";
export const weeklyPilot = () => readWeeklyPilot(process.env);
export function weeklyBrandVisible(brandId: string | undefined | null) {
  return !!brandId && (weeklyFixture() || weeklyPilot()?.brandId === brandId);
}
export function weeklyRequestAllowed(brand: string | null, week: string | null) {
  if (weeklyFixture()) return true;
  const pilot = weeklyPilot();
  return !!pilot && brand === pilot.brandId && week === pilot.weekOf;
}
