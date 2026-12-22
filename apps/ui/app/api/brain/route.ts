import { NextResponse } from "next/server";
import { BRAND_PALETTE_ERROR, BRAND_PALETTE_FIELD, normalizeBrandPalette } from "../../../lib/brand-kit";
import { addBrandBrainSource, getBrandBrainActivation, putBrandBrainField, refreshBrandBrainSource, saveBrandBrainField, saveBrandDiscoveryTopic, setBrandBrainSourceStatus } from "../../../lib/brand-brain-api";
import { isCleanSuggestion } from "../../../lib/brand-to-100";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = text(body?.action, 40);
  const brandId = text(body?.brandId, 200);
  if (!brandId) return NextResponse.json({ error: "Choose a Brand first." }, { status: 400 });

  try {
    if (action === "edit-field") {
      const fieldKey = text(body?.fieldKey, 100);
      const section = text(body?.section, 40);
      const value = text(body?.value, 10_000);
      if (!fieldKey || !section || !value) return NextResponse.json({ error: "Field, section and value are required." }, { status: 400 });
      const validated = fieldKey === BRAND_PALETTE_FIELD ? normalizeBrandPalette(value) : value;
      if (!validated) return NextResponse.json({ error: BRAND_PALETTE_ERROR }, { status: 400 });
      const expectedVersion = body?.expectedVersion === 0 ? 0 : positiveInteger(body?.expectedVersion);
      if (body?.expectedVersion !== undefined && expectedVersion === undefined) {
        return NextResponse.json({ error: "Field version must be a non-negative integer." }, { status: 400 });
      }
      // Residual-skip ack is PUT-only (fresh 5d3e78): coupling it to
      // a full activation GET let reload abort the skip write.
      if (fieldKey === "content.residual-skipped") {
        // Ack the ACTUAL stored value (server union + price/service
        // alias expansion, fresh 5abb322), same shape as before.
        // OLD PATH DISABLED: ack echoed the client-validated value,
        // so a union/expansion the client did not send was invisible
        // and a lost skip looked saved.
        const stored = await putBrandBrainField({ brandId, fieldKey, section, value: validated });
        return NextResponse.json({ saved: true, fieldKey, value: stored?.value ?? validated });
      }
      const activation = await saveBrandBrainField({ brandId, fieldKey, section, value: validated, ...(expectedVersion !== undefined ? { expectedVersion } : {}) });
      return NextResponse.json(activation);
    }

    if (action === "confirm-fields") {
      // 1-tap confirm-all clean suggestions: distinct fields save
      // concurrently, activation refreshes once at the end.
      const list = Array.isArray(body?.fields) ? body.fields.slice(0, 40) : [];
      if (!list.length) return NextResponse.json({ error: "No clean suggestions to confirm." }, { status: 400 });
      // Whole list as context: wrong-sector values are excluded even
      // when a stale client still offers them for confirm-all.
      const contextFields = (list as Array<Record<string, unknown>>).map((item) => ({
        fieldKey: text(item?.fieldKey, 100), section: text(item?.section, 40),
        value: text(item?.value, 10_000), state: "inferred",
      }));
      const byKey = new Map<string, { fieldKey: string; section: string; value: string; expectedVersion?: number }>();
      for (const item of list as Array<Record<string, unknown>>) {
        const fieldKey = text(item?.fieldKey, 100);
        const section = text(item?.section, 40);
        const value = text(item?.value, 10_000);
        if (!fieldKey || !section || !value) continue;
        // Confirm-all excludes junk even if a stale client sent it.
        if (!isCleanSuggestion({ fieldKey, section, value, state: "inferred" }, contextFields)) continue;
        const expectedVersion = item?.expectedVersion === 0 ? 0 : positiveInteger(item?.expectedVersion);
        byKey.set(fieldKey, { fieldKey, section, value, ...(expectedVersion !== undefined ? { expectedVersion } : {}) });
      }
      if (!byKey.size) return NextResponse.json({ error: "No clean suggestions to confirm." }, { status: 400 });
      await Promise.all([...byKey.values()].map((field) => putBrandBrainField({ brandId, ...field })));
      return NextResponse.json(await getBrandBrainActivation(brandId));
    }

    if (action === "add-source") {
      const url = publicHttpUrl(body?.url);
      if (!url) return NextResponse.json({ error: "Enter a valid public HTTP(S) URL." }, { status: 400 });
      const activation = await addBrandBrainSource({ brandId, url });
      return NextResponse.json(activation);
    }

    if (action === "refresh-source") {
      const sourceId = text(body?.sourceId, 200);
      if (!sourceId) return NextResponse.json({ error: "Select a saved source." }, { status: 400 });
      return NextResponse.json(await refreshBrandBrainSource({ brandId, sourceId }));
    }

    if (action === "set-source-status") {
      const sourceId = text(body?.sourceId, 200);
      const status = body?.status;
      if (!sourceId || (status !== "active" && status !== "disabled")) {
        return NextResponse.json({ error: "Source and a valid status are required." }, { status: 400 });
      }
      return NextResponse.json(await setBrandBrainSourceStatus({ brandId, sourceId, status }));
    }

    if (action === "edit-topic") {
      const topicId = text(body?.topicId, 100);
      const name = text(body?.name, 180);
      const audience = text(body?.audience, 240);
      const expectedRevision = positiveInteger(body?.expectedRevision);
      const entities = stringList(body?.entities, 12, 180);
      if (!topicId || !name || !audience || !expectedRevision || !entities.length) {
        return NextResponse.json({ error: "Topic, audience, search entities and current plan revision are required." }, { status: 400 });
      }
      const activation = await saveBrandDiscoveryTopic({ brandId, topicId, expectedRevision, name, audience, entities });
      return NextResponse.json(activation);
    }

    return NextResponse.json({ error: "That brand-details action is not supported." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kairo could not update your brand details." }, { status: 400 });
  }
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function positiveInteger(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : undefined;
}

function stringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  const output: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const normalized = text(item, maxLength);
    const key = normalized.toLowerCase();
    if (!normalized || seen.has(key)) continue;
    seen.add(key);
    output.push(normalized);
    if (output.length >= maxItems) break;
  }
  return output;
}

function publicHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.trim().length > 2_048) return undefined;
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
