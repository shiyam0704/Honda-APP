/** Matching staff names that come from outside the app (lead-app exports).
 *
 * The Honda portal writes names as "MAHA BHARATHI B" / "RAAJINI Miss" /
 * "STALIN ." while the staff directory keeps them as "S.Maha Bharathi" /
 * "A.NALINI". Comparing the raw strings misses almost every Akshara row, so we
 * normalise both sides: drop punctuation and honorifics, drop single-letter
 * initials, then compare the remaining words in alphabetical order.
 */

const HONORIFICS = new Set(["mr", "mrs", "ms", "miss", "dr", "shri", "smt", "sri"]);

/** Order-insensitive key for a person's name; "" when nothing usable is left. */
export function normalizeEmpName(raw: string | null | undefined): string {
  const words = String(raw ?? "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ") // "MANIKANDAN (SALES) M" -> "manikandan m"
    .replace(/[^a-z0-9]+/g, " ") // dots, dashes, double spaces
    .trim()
    .split(" ")
    .filter((w) => w && !HONORIFICS.has(w))
    .filter((w) => w.length > 1); // initials carry no identity ("S.Sneha" vs "SNEHA S")
  return [...new Set(words)].sort().join(" ");
}

/** Sorted single-letter initials of a name; "" when there are none. */
export function initialsOf(raw: string | null | undefined): string {
  return [
    ...new Set(
      String(raw ?? "")
        .toLowerCase()
        .replace(/\([^)]*\)/g, " ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .split(" ")
        .filter((w) => w.length === 1),
    ),
  ]
    .sort()
    .join("");
}

/** Key that keeps initials, used to separate people who share a base name. */
function qualifiedKey(raw: string | null | undefined): string {
  const base = normalizeEmpName(raw);
  return base ? `${base}#${initialsOf(raw)}` : "";
}

export interface EmployeeLite {
  id: string;
  name: string | null;
  dealer_id?: string | null;
  location_id?: string | null;
}

export interface EmployeeMatch {
  id: string;
  name: string;
  dealer_id: string | null;
  location_id: string | null;
}

export type EmployeeIndex = Map<string, EmployeeMatch>;

/**
 * name key -> employee. Keys shared by two different people are dropped: a
 * wrong branch on a lead is worse than an unassigned one. Initial-qualified
 * keys ("arunkumar#c" vs "arunkumar#kn") are indexed too, so people who only
 * differ by their initials still resolve.
 */
export function buildEmployeeIndex(employees: EmployeeLite[]): EmployeeIndex {
  const index: EmployeeIndex = new Map();
  const ambiguous = new Set<string>();
  const add = (key: string, e: EmployeeLite) => {
    if (!key) return;
    const seen = index.get(key);
    if (seen && seen.id !== e.id) {
      ambiguous.add(key);
      return;
    }
    index.set(key, {
      id: e.id,
      name: e.name ?? "",
      dealer_id: e.dealer_id ?? null,
      location_id: e.location_id ?? null,
    });
  };
  for (const e of employees) {
    add(normalizeEmpName(e.name), e);
    add(qualifiedKey(e.name), e);
  }
  for (const key of ambiguous) index.delete(key);
  return index;
}


export function matchEmployee(
  name: string | null | undefined,
  index: EmployeeIndex,
): EmployeeMatch | null {
  const key = normalizeEmpName(name);
  if (!key) return null;
  return index.get(key) ?? index.get(`${key}#${initialsOf(name)}`) ?? null;
}
