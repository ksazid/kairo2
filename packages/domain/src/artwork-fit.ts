/**
 * Artwork text fit (Slice 4): one deterministic fit rule for the
 * setup artwork preview, the Posts grid and the Canvix/Satori
 * render, so a long brand name or headline scales down and only
 * then truncates at a word boundary with an ellipsis — never
 * clipped mid-word, never hidden under an overlay icon.
 * OLD PATH DISABLED 2026-12-23: fixed font sizes per surface and
 * mid-word `slice` clamps; long names clipped in grid/preview.
 */
export interface ArtworkTextFit {
  text: string;
  fontSize: number;
  lines: number;
  truncated: boolean;
}

/** Estimated wrapped line count at a font size (0.58em mean glyph
 *  advance, the same estimate the template layouts already used). */
export function artworkTextLines(text: string, width: number, fontSize: number): number {
  const charsPerLine = Math.max(4, Math.floor(width / (fontSize * 0.58)));
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    /* A single over-long word occupies ceil(len/charsPerLine)
       visual lines (QA B.6: it counted as 1, so fit never cut it
       and it rendered 769px wide in a 260px box). */
    const wordLines = Math.max(1, Math.ceil(word.length / charsPerLine));
    const needed = used === 0 ? word.length : used + 1 + word.length;
    if (needed <= charsPerLine) { used = needed; continue; }
    lines += wordLines;
    used = word.length % charsPerLine || charsPerLine;
  }
  return lines;
}

/** Word-boundary truncation with ellipsis; a single over-long word
 *  truncates with ellipsis rather than overflowing the artwork. */
export function truncateArtworkText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, Math.max(1, maxChars - 1));
  const boundary = cut.lastIndexOf(" ");
  return `${(boundary >= 4 ? cut.slice(0, boundary) : cut).trimEnd()}…`;
}

/** Shrink font (2px steps) until the text fits maxLines inside
 *  width and its longest word fits one line; at minFontSize,
 *  truncate at a word boundary until it fits. */
export function fitArtworkText(
  rawText: string,
  opts: { width: number; fontSize: number; minFontSize?: number; maxLines?: number },
): ArtworkTextFit {
  const maxLines = opts.maxLines ?? 2;
  const minFontSize = opts.minFontSize ?? Math.max(10, Math.round(opts.fontSize * 0.55));
  let text = (rawText ?? "").replace(/\s+/g, " ").trim();
  let fontSize = opts.fontSize;
  const longestWord = Math.max(0, ...text.split(/\s+/).map((w) => w.length));
  const fits = (t: string, fs: number) =>
    artworkTextLines(t, opts.width, fs) <= maxLines
    && longestWord * fs * 0.58 <= opts.width;
  /* Clamp the 2px step at the floor (QA e78a852 B.6): an odd
     fontSize-minFontSize gap undershot minFontSize by 1
     (20 -> 14 with min 15). Truncation below absorbs the rest. */
  while (fontSize > minFontSize && !fits(text, fontSize))
    fontSize = Math.max(minFontSize, fontSize - 2);
  let truncated = false;
  if (!fits(text, fontSize)) {
    const charsPerLine = Math.max(4, Math.floor(opts.width / (fontSize * 0.58)));
    text = truncateArtworkText(text, charsPerLine * maxLines);
    truncated = true;
    /* Long-word cut (QA B.6): every remaining word must fit one
       line at the final font size — hard-cut with ellipsis. */
    text = text.split(/\s+/).map((word) =>
      word.length > charsPerLine
        ? `${word.slice(0, Math.max(1, charsPerLine - 1))}…` : word).join(" ");
    while (text.length > 4 && artworkTextLines(text, opts.width, fontSize) > maxLines)
      text = truncateArtworkText(text.replace(/…$/, ""), text.length - 2);
  }
  return { text, fontSize, lines: artworkTextLines(text, opts.width, fontSize), truncated };
}
