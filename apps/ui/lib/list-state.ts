/** Shared URL-persisted list state + pagination maths for consumer lists. */

export const LIST_PAGE_SIZE = 12;

export type ListUrlState = Record<string, string>;

/** Parse only known keys from a query string, falling back to defaults. */
export function parseListState(search: string, defaults: ListUrlState): ListUrlState {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const state: ListUrlState = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const value = params.get(key);
    if (value !== null) state[key] = value;
  }
  return state;
}

/**
 * Serialise list state onto an existing query string. Unrelated params
 * (brand, authError, …) are preserved; values equal to their default and
 * empty values are omitted so shared links stay short and canonical.
 */
export function serializeListState(currentSearch: string, state: ListUrlState, defaults: ListUrlState): string {
  const params = new URLSearchParams(currentSearch.startsWith("?") ? currentSearch.slice(1) : currentSearch);
  for (const [key, value] of Object.entries(state)) {
    if (!value || value === defaults[key]) params.delete(key);
    else params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function pageFromState(state: ListUrlState): number {
  const page = Number.parseInt(state.page ?? "", 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export type PageWindow<T> = {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
  /** 1-based first shown index, 0 when empty. */
  from: number;
  /** 1-based last shown index, 0 when empty. */
  to: number;
};

/** Clamp the requested page to the available range and slice the window. */
export function paginate<T>(items: readonly T[], requestedPage: number, pageSize = LIST_PAGE_SIZE): PageWindow<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), pageCount);
  const start = (page - 1) * pageSize;
  const windowItems = items.slice(start, start + pageSize);
  return {
    items: windowItems,
    page,
    pageCount,
    total,
    from: total === 0 ? 0 : start + 1,
    to: start + windowItems.length,
  };
}

/** Numbered page buttons: all pages when few, otherwise a window with gaps. */
export function pageNumbers(page: number, pageCount: number): Array<number | "gap"> {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const wanted = [...new Set([1, 2, page - 1, page, page + 1, pageCount - 1, pageCount])]
    .filter((value) => value >= 1 && value <= pageCount)
    .sort((a, b) => a - b);
  const result: Array<number | "gap"> = [];
  for (const value of wanted) {
    const previous = result.at(-1);
    if (typeof previous === "number" && value - previous > 1) result.push("gap");
    result.push(value);
  }
  return result;
}

/** Validate a raw state value against an allow-list, else the fallback. */
export function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return value !== undefined && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}
