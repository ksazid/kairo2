"use client";

import { Check, ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ShellBrandOption } from "../lib/shell-data";

function stableBrandPath(pathname: string) {
  if (pathname === "/") return "/";
  for (const root of ["/discover", "/content", "/campaigns", "/calendar", "/insights", "/brand-kit", "/brand", "/settings"]) {
    if (pathname === root) return root;
    if (pathname.startsWith(`${root}/`)) return root;
  }
  return "/";
}

export function dedupeBrands(brands: ShellBrandOption[], currentId?: string): ShellBrandOption[] {
  const seen = new Set<string>(); const out: ShellBrandOption[] = [];
  for (const b of brands) {
    const key = b.name.trim().toLowerCase();
    if (seen.has(key) && b.id !== currentId) continue;
    seen.add(key); out.push(b);
  }
  return out;
}

export function BrandSwitcher({
  authenticated,
  brandId,
  brandName,
  brands,
}: {
  authenticated: boolean;
  brandId?: string;
  brandName: string;
  brands: ShellBrandOption[];
}) {
  const [open, setOpen] = useState(false);
  const visibleBrands = dedupeBrands(brands, brandId);
  const rootRef = useRef<HTMLDivElement>(null);
  // Openable even with no Brands so "Add Brand" is always discoverable here,
  // not only buried in the account menu.
  const canOpen = authenticated;

  useEffect(() => {
    function closeOnOutside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  function chooseBrand(nextBrandId: string) {
    setOpen(false);
    if (nextBrandId === "__add_brand__") { window.location.assign("/brands/new"); return; }
    if (!nextBrandId || nextBrandId === brandId) return;

    const url = new URL(window.location.href);
    url.pathname = stableBrandPath(url.pathname);
    url.searchParams.set("brand", nextBrandId);
    window.location.assign(`${url.pathname}?${url.searchParams.toString()}`);
  }

  return <div className="brand-switcher" ref={rootRef}>
    <button
      className="brand-select"
      type="button"
      aria-haspopup="listbox"
      aria-expanded={open}
      disabled={!canOpen}
      onClick={() => canOpen && setOpen((value) => !value)}
      aria-label={!authenticated ? "Sign in to switch Brands" : brands.length ? `Switch Brand, current ${brandName}` : "Add a Brand"}
      title={!authenticated ? "Sign in to switch Brands" : brands.length ? "Switch Brand" : "Add a Brand"}
    >
      <span className="brand-avatar">{brandName.slice(0, 1).toUpperCase()}</span>
      <strong>{brandName}</strong>
      {canOpen ? <ChevronDown aria-hidden="true" data-open={open}/> : null}
    </button>

    <select
      className="brand-mobile-select"
      aria-label="Choose Brand"
      value={brandId ?? ""}
      disabled={!authenticated}
      onFocus={() => setOpen(false)}
      onChange={(event) => chooseBrand(event.currentTarget.value)}
    >
      {!brandId ? <option value="" disabled>Choose Brand</option> : null}
      {visibleBrands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
      {authenticated ? <option value="__add_brand__">+ Add Brand</option> : null}
    </select>

    {open ? <div className="brand-menu" role="listbox" aria-label="Choose Brand">
      {visibleBrands.map((brand) => <button
        key={brand.id}
        type="button"
        role="option"
        aria-selected={brand.id === brandId}
        onClick={() => chooseBrand(brand.id)}
      >
        <span className="brand-avatar">{brand.name.slice(0, 1).toUpperCase()}</span>
        <strong>{brand.name}</strong>
        {brand.id === brandId ? <Check aria-hidden="true"/> : null}
      </button>)}
      <Link href="/brands/new" className="brand-menu-add" onClick={() => setOpen(false)}>
        <Plus aria-hidden="true"/><strong>Add Brand</strong>
      </Link>
    </div> : null}
  </div>;
}