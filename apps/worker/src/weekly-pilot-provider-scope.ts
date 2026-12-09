import { AsyncLocalStorage } from "node:async_hooks";

const weeklyPilotScope = new AsyncLocalStorage<true>();

/** Scope the pilot's transport rules to this job and its awaited work. */
export function runWithWeeklyPilotProviderLimits<T>(work: () => T): T {
  return weeklyPilotScope.run(true, work);
}

export function weeklyPilotProviderLimitsActive(): boolean {
  return weeklyPilotScope.getStore() === true;
}
