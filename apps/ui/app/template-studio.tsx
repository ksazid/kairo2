"use client";
import "./template-studio.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { STYLE_PRESETS, steerVariant, type Steering, type StylePresetId } from "../lib/value-first";
import {
  BADGE_SHAPES, DEFAULT_LAYERS, FONT_PAIRS, GOALS, SECTORS, STICKERS,
  brandTemplateKey, filterTemplates, monogram, moveLayer, parseBrandTemplates,
  recommendedTemplates, stockSearchPhrases, studioCaption, studioIntent, studioThumbnail, upsertBrandTemplate,
  type BadgeShape, type FontPairId, type LayerId, type SavedBrandTemplate,
  type StickerId, type StudioDesign, type StudioLayer,
} from "../lib/template-studio";
import { useStockPhotos } from "../lib/stock-photos";

export interface StudioSavePayload {
  title: string; caption: string; format: string; intent: string;
  template: { id: string; brandName: string; headline: string; body?: string; cta?: string; price?: string; imageSource?: string; photoMediaId?: string; palette: { bg: string; fg: string; accent: string } };
}
export interface StudioPhoto { id: string; name: string; previewRef?: string }
/** A specific post's design seeded from a first-week card (Change design /
 *  Replace image), so Studio opens on that post — never a generic design. */
export interface StudioInitial {
  templateId?: string; headline?: string; body?: string; cta?: string;
  styleId?: string; replaceImage?: boolean;
}

export function TemplateStudio({ brandId, brand, photos, onSave, initial, dnaFields }: {
  brandId?: string; brand: string; photos: StudioPhoto[];
  onSave: (payload: StudioSavePayload) => Promise<void>;
  initial?: StudioInitial;
  dnaFields?: Array<{ fieldKey: string; value: string; state: string }>;
}) {
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("");
  const [goal, setGoal] = useState("");
  const [formatFilter, setFormatFilter] = useState(() => initial?.templateId ? (filterTemplates("", "", "", "").find((x) => x.id === initial.templateId)?.format ?? "") : "");
  const [templateId, setTemplateId] = useState(initial?.templateId ?? "hero-dish");
  const [style, setStyle] = useState<StylePresetId>(() => STYLE_PRESETS.some((x) => x.id === initial?.styleId) ? initial!.styleId as StylePresetId : "clean");
  const [headline, setHeadline] = useState(initial?.headline ?? `Hero product at ${brand}`);
  const [history, setHistory] = useState<string[]>([]);
  const [body, setBody] = useState(initial?.body ?? "");
  const [cta, setCta] = useState(initial?.cta ?? "Visit us");
  const [price, setPrice] = useState("");
  const [badgeText, setBadgeText] = useState("");
  const [badgeShape, setBadgeShape] = useState<BadgeShape>("pill");
  const [sticker, setSticker] = useState<StickerId>("none");
  const [fontPair, setFontPair] = useState<FontPairId>("clean");
  const [logoMode, setLogoMode] = useState<StudioDesign["logoMode"]>("monogram");
  const [focalX, setFocalX] = useState(50);
  const [focalY, setFocalY] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [layers, setLayers] = useState<StudioLayer[]>(DEFAULT_LAYERS);
  const [photoId, setPhotoId] = useState("");
  const [stockQuery, setStockQuery] = useState(""); const stock=useStockPhotos(brandId); const [stockId,setStockId]=useState(""); const stockPhoto=stock.assets.find(a=>a.id===stockId)??stock.assets[0];
  const [savedName, setSavedName] = useState("");
  const [brandTemplates, setBrandTemplates] = useState<SavedBrandTemplate[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);

  const gallery = useMemo(() => filterTemplates(query, sector, goal, formatFilter), [query, sector, goal, formatFilter]);
  const recommended = useMemo(
    () => recommendedTemplates(brand, dnaFields ?? [], photos.length > 0, 6),
    [brand, dnaFields, photos.length],
  );
  const template = gallery.find((x) => x.id === templateId) ?? filterTemplates("", "", "", "").find((x) => x.id === templateId)!;
  const preset = STYLE_PRESETS.find((s) => s.id === style)!;
  const fonts = FONT_PAIRS.find((f) => f.id === fontPair)!;
  const stickerGlyph = STICKERS.find((s) => s.id === sticker)?.glyph ?? "";
  const photo = photos.find((p) => p.id === photoId);
  const design: StudioDesign = {
    templateId, styleId: style, headline, body, cta, price, badgeText, badgeShape,
    sticker, fontPair, logoMode, focalX, focalY, zoom, layers,
  };

  useEffect(() => { if (!photoId && photos.length) setPhotoId(photos[0]!.id); }, [photos, photoId]);
  const replaceRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (initial?.replaceImage) replaceRef.current?.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!brandId) { setBrandTemplates([]); return; }
    try { setBrandTemplates(parseBrandTemplates(window.localStorage.getItem(brandTemplateKey(brandId)))); } catch { setBrandTemplates([]); }
  }, [brandId]);

  // A seeded (first-week post) or owner-edited headline belongs to the
  // post: switching template changes the design, not the words. Only a
  // still-auto-generated headline follows the template label.
  const autoHeadline = useRef<string | null>(initial?.headline ? null : `Hero product at ${brand}`);
  function pickTemplate(id: string, label: string) {
    setTemplateId(id);
    if (autoHeadline.current !== null && headline === autoHeadline.current) {
      const next = `${label} at ${brand}`;
      autoHeadline.current = next; setHeadline(next);
    }
  }
  function pickRecommended(item: ReturnType<typeof recommendedTemplates>["items"][number]) {
    setTemplateId(item.template.id);
    // DNA-filled words only replace still-auto copy; a seeded/edited post
    // keeps its own words when only the design changes.
    if (autoHeadline.current !== null && headline === autoHeadline.current) {
      autoHeadline.current = item.headline; setHeadline(item.headline);
      if (!body.trim()) setBody(item.body);
      setCta(item.cta);
    }
  }
  function steer(s: Steering) { setHistory((h) => [...h, headline]); setHeadline(steerVariant(headline, s, brand)); }
  function applyDesign(d: StudioDesign) {
    setTemplateId(d.templateId); setStyle((STYLE_PRESETS.some((s) => s.id === d.styleId) ? d.styleId : "clean") as StylePresetId);
    setHeadline(d.headline); setBody(d.body); setCta(d.cta); setPrice(d.price);
    setBadgeText(d.badgeText); setBadgeShape(d.badgeShape); setSticker(d.sticker);
    setFontPair(d.fontPair); setLogoMode(d.logoMode); setFocalX(d.focalX); setFocalY(d.focalY);
    setZoom(d.zoom); setLayers(d.layers?.length ? d.layers : DEFAULT_LAYERS);
  }
  function saveBrandTemplate() {
    if (!brandId) return;
    const name = savedName.trim() || `${template.label} · ${preset.label}`;
    const next = upsertBrandTemplate(brandTemplates, { name, savedAt: new Date().toISOString(), design });
    try { window.localStorage.setItem(brandTemplateKey(brandId), JSON.stringify(next)); } catch { /* storage full/blocked: keep in-memory */ }
    setBrandTemplates(next); setSavedName(""); setNotice(`Saved “${name}” as a brand template on this device.`);
  }
  async function useVersion() {
    if (!brandId || pending.current || !headline.trim()) return;
    pending.current = true; setSaving(true); setError("");
    try {
      await onSave({
        title: headline, caption: studioCaption(design) || headline, format: template.format,
        intent: studioIntent(design, preset.label),
        template: {
          id: templateId, brandName: brand, headline, body: body || studioCaption(design),
          cta, ...(price.trim() ? { price: price.trim() } : {}),
          imageSource: photoId ? "owner" : stockPhoto ? "stock" : "placeholder",
          palette: preset.palette, ...(photoId ? { photoMediaId: photoId } : {}),
        },
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The draft could not be saved.");
      pending.current = false; setSaving(false);
    }
  }

  const layerNode = (id: LayerId) => {
    switch (id) {
      case "photo": return <div key={id} className="ts-photo">
        {photo?.previewRef||stockPhoto
          ? <img src={photo?.previewRef??stockPhoto!.url} alt="" style={{ objectPosition: `${focalX}% ${focalY}%`, transform: `scale(${zoom})` }} />
          : <span>{photo ? "Your photo composites into the rendered artwork." : "Photo placeholder — add your own photo."}</span>}
      </div>;
      case "logo": return logoMode === "none" ? null : <span key={id} className="ts-logo">
        <i style={{ background: preset.palette.accent, color: preset.palette.bg }}>{monogram(brand)}</i>
        {logoMode === "name" ? brand : null}</span>;
      case "badge": return badgeText.trim() || stickerGlyph ? <span key={id}
        className={`ts-badge ts-badge-${badgeShape}`}
        style={{ background: preset.palette.accent, color: preset.palette.bg }}>
        {stickerGlyph ? `${stickerGlyph} ` : ""}{badgeText.trim()}</span> : null;
      case "headline": return <h3 key={id} style={{ fontFamily: fonts.heading }}>{headline || "Headline"}</h3>;
      case "body": return body.trim() ? <p key={id} style={{ fontFamily: fonts.body }}>{body}</p> : null;
      case "price": return price.trim() ? <span key={id} className="ts-price">{price.trim()}</span> : null;
      case "cta": return cta.trim() ? <span key={id} className="ts-cta"
        style={{ background: preset.palette.fg, color: preset.palette.bg }}>{cta.trim()}</span> : null;
    }
  };

  return <div className="ts-studio">
    <div className="ts-grid">
      <div className="ts-controls">
        <fieldset className="ts-recommended"><legend>Recommended for your brand</legend>
          <p className="ts-note">{recommended.confirmedFields
            ? `Chosen from ${recommended.confirmedFields} confirmed Brand DNA field${recommended.confirmedFields === 1 ? "" : "s"}${recommended.sector ? ` · sector ${recommended.sector}` : ""}${photos.length ? " · owner photo available" : " · works without a photo"}. Proof and price templates stay down-ranked without evidence.`
            : "No confirmed Brand DNA yet — these are sector-neutral picks. Confirm Brand DNA and recommendations personalise; proof and price templates stay down-ranked without evidence."}</p>
          <div className="ts-recommended-row" role="group" aria-label="Recommended templates for your brand">
            {recommended.items.map((item) => { const thumb = studioThumbnail(item.template, brand); return (
              <button key={item.template.id} type="button" className="ts-card ts-recommended-card" aria-pressed={templateId === item.template.id}
                onClick={() => pickRecommended(item)}>
                <span className="ts-thumb" aria-hidden="true"
                  style={{ background: thumb.palette.bg, color: thumb.palette.fg, borderColor: thumb.palette.accent }}>
                  <span className="ts-thumb-brand"><i style={{ background: thumb.palette.accent, color: thumb.palette.bg }}>{thumb.monogram}</i>{thumb.brand}</span>
                  <span className="ts-thumb-photo">{photos.length ? "Your photo" : "Add your photo"}</span>
                  <strong>{item.headline}</strong>
                </span>
                <strong>{item.template.label}</strong>
                <small>{item.template.format} · {item.template.goal}</small>
                <small>{item.reasons.length ? item.reasons.join(" · ") : "Sector-neutral fit"}</small>
              </button>); })}
          </div>
        </fieldset>
        <fieldset><legend>Find a template</legend>
          <label>Search templates<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Try checklist, myth, proof, countdown…" /></label>
          <div className="ts-row">
            <label>Sector<select value={sector} onChange={(e) => setSector(e.target.value)}>
              <option value="">All sectors</option>{SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label>Goal<select value={goal} onChange={(e) => setGoal(e.target.value)}>
              <option value="">All goals</option>{GOALS.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
            <label>Format<select value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)}>
              <option value="">All formats</option><option value="post">Post</option>
              <option value="carousel">Carousel</option><option value="reel">Reel</option></select></label>
          </div>
          <div className="ts-gallery" role="group" aria-label="Template gallery">
            {gallery.map((x) => { const thumb = studioThumbnail(x, brand); return <button key={x.id} type="button" className="ts-card" aria-pressed={templateId === x.id}
              onClick={() => pickTemplate(x.id, x.label)}>
              <span className="ts-thumb" aria-hidden="true"
                style={{ background: thumb.palette.bg, color: thumb.palette.fg, borderColor: thumb.palette.accent }}>
                <span className="ts-thumb-brand"><i style={{ background: thumb.palette.accent, color: thumb.palette.bg }}>{thumb.monogram}</i>{thumb.brand}</span>
                <span className="ts-thumb-photo">Add your photo</span>
                <strong>{thumb.headline}</strong>
              </span>
              <strong>{x.label}</strong><small>{x.format} · {x.goal}</small><small>{x.hint}</small>
              <small>{x.sectors.join(", ")}</small></button>; })}
            {!gallery.length ? <p className="ts-note">No templates match. Clear a filter to see more.</p> : null}
          </div>
        </fieldset>

        <fieldset><legend>Words on the post</legend>
          <label>Headline<input type="text" value={headline} onChange={(e) => { autoHeadline.current = null; setHeadline(e.target.value); }} maxLength={240} /></label>
          <label>Body<textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={300} placeholder="One honest supporting line" /></label>
          <div className="ts-row">
            <label>Price (only if proven)<input type="text" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. €10 in store" /></label>
            <label>Call to action<input type="text" value={cta} onChange={(e) => setCta(e.target.value)} /></label>
          </div>
          <div className="ts-row" role="group" aria-label="Variant steering">
            <button type="button" className="ts-chip" onClick={() => steer("more")}>More like this</button>
            <button type="button" className="ts-chip" onClick={() => steer("different")}>Something different</button>
            <button type="button" className="ts-chip" onClick={() => steer("calmer")}>Calmer</button>
            <button type="button" className="ts-chip" disabled={!history.length}
              onClick={() => { setHeadline(history[history.length - 1]!); setHistory((h) => h.slice(0, -1)); }}>Undo</button>
          </div>
        </fieldset>

        <fieldset><legend>Style, type and elements</legend>
          <div className="ts-row" role="group" aria-label="Style presets">
            {STYLE_PRESETS.map((s) => <button key={s.id} type="button" className="ts-chip"
              aria-pressed={style === s.id} onClick={() => setStyle(s.id)}>{s.label}</button>)}
          </div>
          <div className="ts-row">
            <label>Font pair<select value={fontPair} onChange={(e) => setFontPair(e.target.value as FontPairId)}>
              {FONT_PAIRS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
            <label>Logo<select value={logoMode} onChange={(e) => setLogoMode(e.target.value as StudioDesign["logoMode"])}>
              <option value="monogram">Monogram ({monogram(brand)})</option>
              <option value="name">Monogram + name</option><option value="none">No logo</option></select></label>
          </div>
          <div className="ts-row">
            <label>Badge text<input type="text" value={badgeText} onChange={(e) => setBadgeText(e.target.value)} placeholder="e.g. New, Weekend only" maxLength={40} /></label>
            <label>Badge shape<select value={badgeShape} onChange={(e) => setBadgeShape(e.target.value as BadgeShape)}>
              {BADGE_SHAPES.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label>Sticker<select value={sticker} onChange={(e) => setSticker(e.target.value as StickerId)}>
              {STICKERS.map((s) => <option key={s.id} value={s.id}>{s.glyph ? `${s.glyph} ` : ""}{s.label}</option>)}</select></label>
          </div>
        </fieldset>

        <fieldset ref={replaceRef} id="replace-image"><legend>Replace image</legend><p className="ts-note">Swap the picture without changing layout, headline or brand: your photo (best for real products and places), AI image labelled as AI, or stock once a provider is connected. Crop with focal point and zoom below.</p>
          {photos.length ? <div className="ts-row" role="group" aria-label="Your photos">
            {photos.map((ph) => <button key={ph.id} type="button" className="ts-chip" aria-pressed={photoId === ph.id}
              onClick={() => setPhotoId(photoId === ph.id ? "" : ph.id)}>{photoId === ph.id ? "✓ In use: " : "Use: "}{ph.name || "Photo"}</button>)}
          </div> : <p className="ts-note">No brand photos yet — upload one in Brand media and it composites into the template. The placeholder stays labelled until then.</p>}
          <div className="ts-row">
            <label>Focal point ↔ {focalX}%<input type="range" min={0} max={100} value={focalX} onChange={(e) => setFocalX(Number(e.target.value))} /></label>
            <label>Focal point ↕ {focalY}%<input type="range" min={0} max={100} value={focalY} onChange={(e) => setFocalY(Number(e.target.value))} /></label>
            <label>Zoom {zoom.toFixed(2)}×<input type="range" min={1} max={2} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
          </div>
          {stock.assets.length?<div className="ts-row" role="group" aria-label="Unsplash stock photos">{stock.assets.map(a=><button key={a.id} type="button" className="ts-chip" aria-pressed={stockPhoto?.id===a.id} onClick={()=>setStockId(a.id)}><img src={a.url} alt="" width={72} height={54} style={{objectFit:"cover",display:"block"}}/><small>{a.attribution}</small></button>)}</div>:null}
          <label>Stock photo search ({stock.connected?"Unsplash connected":"not connected"})
            <input type="search" value={stockQuery} onChange={(e) => setStockQuery(e.target.value)} placeholder="What photo do you need?" /></label>
          {stockQuery.trim() ? <div className="ts-stock"><p className="ts-note">
            {stock.connected?"Unsplash connected — pick a licensed sample photo below. Attribution is carried on the artwork.":"Stock search is not connected. Use these phrases:"}</p>
            <ul>{stockSearchPhrases(stockQuery, sector).map((p) => <li key={p}>{p}</li>)}</ul></div> : null}
        </fieldset>

        <fieldset><legend>Layers (top to bottom)</legend>
          <ol className="ts-layers">
            {layers.map((layer, i) => <li key={layer.id}>
              <span>{layer.label}</span>
              <button type="button" aria-label={`Move ${layer.label} up`} disabled={i === 0}
                onClick={() => setLayers(moveLayer(layers, layer.id, -1))}>↑</button>
              <button type="button" aria-label={`Move ${layer.label} down`} disabled={i === layers.length - 1}
                onClick={() => setLayers(moveLayer(layers, layer.id, 1))}>↓</button>
              <button type="button" aria-pressed={layer.visible}
                onClick={() => setLayers(layers.map((l) => l.id === layer.id ? { ...l, visible: !l.visible } : l))}>
                {layer.visible ? "Shown" : "Hidden"}</button>
            </li>)}
          </ol>
        </fieldset>

        <fieldset><legend>Save as brand template</legend>
          <div className="ts-row">
            <label>Template name<input type="text" value={savedName} onChange={(e) => setSavedName(e.target.value)}
              placeholder={`${template.label} · ${preset.label}`} /></label>
            <button type="button" className="ts-chip" disabled={!brandId} onClick={saveBrandTemplate}>Save on this device</button>
          </div>
          {brandTemplates.length ? <div className="ts-row" role="group" aria-label="Your brand templates">
            {brandTemplates.map((saved) => <button key={saved.name} type="button" className="ts-chip"
              onClick={() => { applyDesign(saved.design); setNotice(`Loaded “${saved.name}”.`); }}>{saved.name}</button>)}
          </div> : <p className="ts-note">Saved brand templates live in this browser (localStorage) for now — they are not shared with your team yet.</p>}
        </fieldset>
      </div>

      <div>
        <article className="ts-preview" aria-label="Template preview"
          style={{ background: preset.palette.bg, color: preset.palette.fg, borderColor: preset.palette.accent }}>
          <small>{template.label} · {template.format} · {preset.label}{photoId ? " · your photo" : ""}</small>
          {layers.filter((l) => l.visible).map((l) => layerNode(l.id))}
        </article>
        <p className="ts-note">Preview shows every layer. Saved artwork renders headline, body, photo, colours and CTA
          as a designed template — with Canvix when it is configured, otherwise Kairo’s built-in renderer.
          Copy passes the truth gate first: unsupported claims and prices without channel + date are rejected, not rendered.
          Badge, sticker, font pair, logo and crop are recorded in the draft brief until the renderer catches up.
          Approval stays approve-each — nothing publishes from here.</p>
        <div className="ts-row">
          <button type="button" className="ts-chip" disabled={!brandId || saving || !headline.trim()}
            aria-busy={saving} onClick={useVersion}>{saving ? "Saving…" : "Use this version"}</button>
          {!brandId ? <small>Choose a brand first to save drafts.</small> : null}
        </div>
        {notice ? <p role="status">{notice}</p> : null}
        {error ? <p role="alert">{error}</p> : null}
      </div>
    </div>
  </div>;
}
