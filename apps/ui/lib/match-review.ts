type Row = { fieldKey: string; section: string; value: string; state: string; version?: number };

// Eligibility is computed from authenticated activation data before selection.
export function matchReview(requested: readonly unknown[], eligible: readonly Row[]) {
  if (!requested.length || requested.length > 40) return null;
  const seen = new Set<string>();
  const writes: Array<{fieldKey: string; section: string; value: string; expectedVersion: number}> = [];
  for (const raw of requested) {
    if (!raw || typeof raw !== "object") return null;
    const input = raw as Record<string, unknown>;
    const matches = eligible.filter(row => row.fieldKey === input.fieldKey);
    const row = matches[0];
    if (!row || matches.length !== 1 || seen.has(row.fieldKey) ||
        row.state !== "inferred" || row.section !== input.section || row.value !== input.value ||
        typeof row.version !== "number" || !Number.isSafeInteger(row.version) || row.version < 0 ||
        row.version !== (input.expectedVersion === undefined ? 0 : input.expectedVersion)) return null;
    seen.add(row.fieldKey);
    writes.push({ fieldKey: row.fieldKey, section: row.section, value: row.value, expectedVersion: row.version });
  }
  return writes;
}
