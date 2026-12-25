/**
 * Shared term morphology (fix-loop13 Slice A): ONE normalisation
 * for canonical pack terms on every surface — sector hint, pack
 * load, resolver concepts/clause cover, straight-path canonical
 * occurrences/cluster evidence/residue, wiring specific names,
 * clean/junk split surfaces and the UI offer surfaces.
 *
 * Rules (structural, sector-agnostic):
 * - hyphen / space / slash forms are the same term
 *   ("clear-aligners" = "clear aligners", "root-canal therapy");
 * - "&" is the conjunction "and", and a canonical "and" is an
 *   optional connector ("fish & chips" = "fish and chips" =
 *   "fish chips", "scale & polish" = "scale and polish");
 * - plural singularisation on EVERY token, either direction
 *   ("wood-fired pizzas" = "wood fired pizza", "short-term
 *   lets" = "short term let", "rooms and suites" = "room and
 *   suite", "yoga classes" = "yoga class", "chemical peels" =
 *   "chemical peel", "fake tans" = "fake tan");
 * - glued compounds split against the canonical term itself
 *   ("teethwhitening" = "teeth whitening", "roomservice" =
 *   "room service", "woodfired pizzas", "shorttermlets",
 *   "fishandchips"), and a split value covers a glued term
 *   ("wood fired" = "woodfired", "short lets" = "shortlets").
 *
 * Morphology only decides whether two surface forms are the
 * SAME canonical term. It never admits a term by itself:
 * Suggested/residual, residue, bot/injection and cross-sector
 * pack isolation rules are unchanged — a morphology match in
 * the wrong pack is still contamination, never confirmed.
 * OLD PATH DISABLED: each surface re-implemented a subset
 * (hint regex literal, final-token -s only, exact token
 * sequence), so hyphen/plural/glued canonical terms hinted,
 * loaded, clustered and tapped inconsistently (QA 9270369
 * Slice A morphology 20/42, glued 0/14).
 */

/** Fold one token: lowercase, ħ->h, diacritics stripped,
 *  non-alphanumerics removed. */
export function foldTermToken(token: string): string {
  return (token ?? "").toLowerCase().replace(/ħ/g, "h")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Singularise one folded token. Conservative: only regular
 *  English plural endings fold; "business"/"fitness"/"glass"
 *  (-ss), "status" (-us) and "analysis" (-is) stay whole, so
 *  singularisation never invents a different word. */
const singularizeCache = new Map<string, string>();
export function singularizeTermToken(token: string): string {
  const cached = singularizeCache.get(token);
  if (cached !== undefined) return cached;
  const result = singularizeTermTokenUncached(token);
  if (singularizeCache.size > 16384) singularizeCache.clear();
  singularizeCache.set(token, result);
  return result;
}
function singularizeTermTokenUncached(token: string): string {
  const folded = foldTermToken(token);
  if (folded.length <= 3) return folded;
  // "menus" is menu+s, not a Latin -us singular ("status").
  if (folded === "menus") return "menu";
  /* People-plural homograph (loop18 UI integration): "diners"
     is the people/audience noun (the system's own "Local
     diners" audience template), never the venue canonical
     term "diner" — singularising it laundered a confirmed
     audience into restaurant-offer evidence/template taps.
     Singular "diner" (venue identity) still matches. */
  if (folded === "diners") return "diners";
  if (/ies$/.test(folded) && folded.length > 4)
    return `${folded.slice(0, -3)}y`;
  if (/(?:sses|ches|shes|xes|zes)$/.test(folded))
    return folded.slice(0, -2);
  if (/s$/.test(folded) && !/(?:ss|us|is)$/.test(folded))
    return folded.slice(0, -1);
  return folded;
}

/** Tokens of a term/value under morphology folding: "&" reads
 *  as "and", hyphens/slashes split, diacritics fold. Tokens
 *  are NOT singularised here — matching singularises both
 *  sides so glued forms ("shorttermlets") fold whole. */
export function termTokens(text = ""): string[] {
  /* Possessive morphology (fix-loop15 Slice A): "children's
     menu" / "kids' menu" / "ladies' haircuts" are the same
     canonical term as "childrens menu" / "kids menu" — the
     possessive 's is punctuation, never a lone "s" token
     breaking alignment on hint/resolver/canonical surfaces.
     OLD PATH DISABLED: apostrophe split left an "s" token, so
     children's menu hinted restaurants on bare "menu" while
     concepts/specific/canonical stayed generic. */
  return ((text ?? "").replace(/&/g, " and ")
    .replace(/(\p{L})['’]s\b/gu, "$1")
    .replace(/(\p{L}s)['’](?=\s|$)/gu, "$1")
    .match(/[\p{L}0-9]+/gu) ?? [])
    .map(foldTermToken).filter(Boolean);
}

/** Canonical comparison key for a term: singularised tokens.
 *  Two surface forms of one canonical term share a key
 *  (glued forms key by their joined singularised form). */
export function canonicalTermKey(term = ""): string {
  return termTokens(term).map(singularizeTermToken).join(" ");
}

/**
 * Match a canonical term at a token position. Returns the end
 * token index (exclusive) or -1. Alignment is dynamic: one
 * value token may cover several term tokens when the joined
 * singularised forms are identical (glued compound), several
 * value tokens may cover one glued term token, a canonical
 * "and" may be absent from the value and a value "and" may
 * sit inside a term written without it.
 */
const singularizedCache = new WeakMap<string[], string[]>();
const singularized = (tokens: string[]): string[] => {
  let cached = singularizedCache.get(tokens);
  if (!cached) {
    cached = tokens.map(singularizeTermToken);
    singularizedCache.set(tokens, cached);
  }
  return cached;
};

export function matchTermTokensAt(
  tokens: string[], start: number, termTokensList: string[],
): number {
  if (!termTokensList.length || start < 0
    || start >= tokens.length) return -1;
  const value = singularized(tokens);
  const term = singularized(termTokensList);
  /* Single-token plural term exactness: a lone plural pack
     term ("lets", "stays", "classes", "experiences") matches
     only its exact token, never the singular token inside
     another phrase — "buy-to-let" is not lettings evidence,
     "farm stay" is not hotel-stays, "class packages" is not
     classes. Multi-token terms still singularise every token
     ("short term let" = "short term lets"), and a singular
     term still matches its plural value ("pizza" in
     "pizzas"). OLD PATH DISABLED: singularising both sides
     unconditionally laundered verb/generic tokens into
     canonical evidence. */
  if (termTokensList.length === 1) {
    const rawTerm = foldTermToken(termTokensList[0]!);
    const rawValue = foldTermToken(tokens[start]!);
    if (rawTerm !== term[0] && rawValue !== rawTerm
      && !rawValue.startsWith(rawTerm)) return -1;
  }
  // Fast reject: first tokens must be equal, glued-prefix
  // related, or an optional "and" — most term/position pairs
  // die here without allocating the alignment memo.
  const firstValue = value[start]!;
  const firstTerm = term[0]!;
  if (firstValue !== firstTerm && firstValue !== "and"
    && firstTerm !== "and"
    && !firstValue.startsWith(firstTerm)
    && !firstTerm.startsWith(firstValue))
    return -1;
  const memo = new Map<string, number>();
  const align = (ti: number, vi: number): number => {
    if (ti === term.length) return vi;
    if (vi >= value.length) return -1;
    const key = `${ti}:${vi}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    let end = -1;
    const termToken = term[ti]!;
    const valueToken = value[vi]!;
    // Canonical "and" is an optional connector either way.
    if (termToken === "and" && valueToken !== "and")
      end = align(ti + 1, vi);
    if (end < 0 && valueToken === "and" && termToken !== "and")
      end = align(ti, vi + 1);
    if (end < 0 && valueToken === termToken)
      end = align(ti + 1, vi + 1);
    if (end < 0 && termToken.length > valueToken.length
      && termToken.startsWith(valueToken)) {
      // Split value covers one glued term token.
      let joined = valueToken;
      for (let k = vi + 1; k < value.length
        && joined.length < termToken.length; k += 1) {
        joined += value[k]!;
        if (joined === termToken) {
          end = align(ti + 1, k + 1);
          if (end >= 0) break;
        }
      }
    }
    if (end < 0 && valueToken.length > termToken.length
      && valueToken.startsWith(termToken)) {
      // Glued value token covers split term tokens. The joined
      // term side may skip its optional "and" ("fishandchips"
      // covers "fish and chips", "bedandbreakfast" covers
      // "bed and breakfast").
      let joined = termToken;
      let joinedWithoutAnd = termToken === "and" ? "" : termToken;
      for (let k = ti + 1; k < term.length
        && joinedWithoutAnd.length < valueToken.length; k += 1) {
        joined += term[k]!;
        if (term[k] !== "and") joinedWithoutAnd += term[k]!;
        if (joined === valueToken
          || joinedWithoutAnd === valueToken) {
          end = align(k + 1, vi + 1);
          if (end >= 0) break;
        }
      }
    }
    memo.set(key, end);
    return end;
  };
  return align(0, start);
}

/** First occurrence of a canonical term in text, as token
 *  indices, under shared morphology. */
export function findTermPhrase(
  text = "", term = "",
): { start: number; end: number } | undefined {
  const tokens = termTokens(text);
  const wanted = termTokens(term);
  if (!tokens.length || !wanted.length) return undefined;
  for (let i = 0; i < tokens.length; i += 1) {
    const end = matchTermTokensAt(tokens, i, wanted);
    if (end > i) return { start: i, end };
  }
  return undefined;
}

/** Text contains the canonical term under shared morphology. */
export function containsTermPhrase(text = "", term = ""): boolean {
  return findTermPhrase(text, term) !== undefined;
}

/** Whole value is exactly the canonical term under shared
 *  morphology (hyphen/plural/glued/& forms included). */
export function termPhraseEquals(value = "", term = ""): boolean {
  const tokens = termTokens(value);
  if (!tokens.length) return false;
  return matchTermTokensAt(tokens, 0, termTokens(term))
    === tokens.length;
}
