"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { browserPublishingZone, normalizePublishingZone, publishingZones, readPublishingZone, writePublishingZone } from "../lib/publishing-time";

/**
 * Publishing time-zone picker shared by Calendar-style scheduling surfaces.
 * Defaults to the browser zone; an explicit choice is remembered per brand
 * (the same store Calendar uses), so every surface agrees.
 */
export function TimezoneSelect({ brandId, value, onChange, label = "Publishing time zone", disabled = false }: {
  brandId?: string;
  /** Controlled zone; when omitted the picker manages the stored choice. */
  value?: string;
  onChange?: (zone: string) => void;
  label?: string;
  disabled?: boolean;
}) {
  const [internal, setInternal] = useState<string>();
  const [selected, setSelected] = useState(false);
  const zone = value ?? internal;

  useEffect(() => {
    const preference = readPublishingZone(brandId);
    setInternal(preference.zone);
    setSelected(preference.selected);
    if (value === undefined) onChange?.(preference.zone);
    // Read once per brand; controlled parents own later changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandId]);

  // Browser and server ICU lists differ; only build options after hydration.
  const zones = useMemo(() => (zone ? publishingZones(zone) : []), [zone]);

  function choose(raw: string) {
    const picked = normalizePublishingZone(raw);
    const next = picked ?? browserPublishingZone();
    writePublishingZone(brandId, picked);
    setInternal(next);
    setSelected(Boolean(picked));
    onChange?.(next);
  }

  return <label className="timezone-select">
    <span>{label}</span>
    <span className="timezone-select-control">
      <select aria-label={label} value={selected && zone ? zone : ""} disabled={disabled || !zone} onChange={(event) => choose(event.target.value)}>
        <option value="">{zone ? `Browser time zone (${zone})` : "Loading time zone"}</option>
        {zones.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      <ChevronDown aria-hidden="true"/>
    </span>
  </label>;
}
