/**
 * Dealer / branch / own-record data scoping.
 *
 * Every employee only sees data belonging to their own dealership (and branch),
 * except for company-wide surfaces (stock search, products/catalog).
 *
 *  - admin / platform admin / senior_manager → all dealers
 *  - general_manager / manager               → their whole dealer
 *  - everyone else                           → only records they are the executive on
 */

export type ScopeLevel = "all" | "dealer" | "branch" | "own";

export interface Scope {
  level: ScopeLevel;
  dealerId: string | null;
  branchId: string | null;
  /** employees.id of the signed-in user, when an employee record matched. */
  employeeId?: string | null;
  /** auth user id, used as a fallback owner check via created_by. */
  userId?: string | null;
}

export const ALL_SCOPE: Scope = { level: "all", dealerId: null, branchId: null, employeeId: null, userId: null };

export function scopeLevelForRole(role: string | null | undefined, isPlatformAdmin: boolean): ScopeLevel {
  if (isPlatformAdmin || role === "admin" || role === "senior_manager") return "all";
  if (role === "general_manager" || role === "manager") return "dealer";
  return "own";
}

/** A scope that cannot resolve its own dealer/branch falls back to something usable. */
export function effectiveScope(scope: Scope | null | undefined): Scope {
  if (!scope) return ALL_SCOPE;
  if (scope.level === "dealer" && !scope.dealerId) return ALL_SCOPE;
  if (scope.level === "own" && !scope.employeeId) {
    // No employee record matched → behave like a branch (or dealer) user.
    if (scope.branchId) return { ...scope, level: "branch" };
    if (scope.dealerId) return { ...scope, level: "dealer" };
    return ALL_SCOPE;
  }
  if (scope.level === "branch" && !scope.branchId && !scope.dealerId) return ALL_SCOPE;
  if (scope.level === "branch" && !scope.branchId) return { ...scope, level: "dealer" };
  return scope;
}

type ScopedRow = {
  dealer_id?: string | null;
  location_id?: string | null;
  [key: string]: unknown;
};

/**
 * Columns that name the owning employee, per surface.
 * The first present column decides ownership; `created_by` is the fallback.
 */
export const OWNER_COLUMNS = [
  "executive_employee_id",
  "booked_by_employee_id",
  "exe_employee_id",
  "sales_team_employee_id",
] as const;

/** Ownership check for own-level scope. */
function rowOwnedBy(row: ScopedRow, scope: Scope): boolean {
  const empId = scope.employeeId ?? null;
  let sawOwnerColumn = false;
  for (const col of OWNER_COLUMNS) {
    if (!(col in row)) continue;
    const v = row[col] as string | null | undefined;
    if (v) {
      sawOwnerColumn = true;
      if (empId && v === empId) return true;
    }
  }
  if (sawOwnerColumn) return false;
  // No executive set anywhere on the record → fall back to who created it.
  const createdBy = (row["created_by"] as string | null | undefined) ?? null;
  if (createdBy) return !!scope.userId && createdBy === scope.userId;
  return true; // unattributed record: keep visible within the dealer/branch narrowing
}

/** True when a single record is visible under the scope. */
export function rowInScope(row: ScopedRow, scope: Scope | null | undefined): boolean {
  const s = effectiveScope(scope);
  if (s.level === "all") return true;

  const dealer = (row.dealer_id ?? null) as string | null;
  const branch = (row.location_id ?? null) as string | null;
  const hasPlace = "dealer_id" in row || "location_id" in row;

  if (s.level === "own") {
    if (!rowOwnedBy(row, s)) return false;
    if (!hasPlace) return true;
    if (dealer === null && branch === null) return true;
    if (s.branchId) return branch === s.branchId || (branch === null && dealer === s.dealerId);
    if (s.dealerId) return dealer === s.dealerId || (!!branch && branch === s.branchId);
    return true;
  }

  if (!hasPlace) return true;
  if (s.level === "dealer") {
    // Manager / GM see everything in their dealer, including records that were
    // saved without a dealer or branch stamped on them.
    if (dealer === null && branch === null) return true;
    return dealer === s.dealerId || (!!branch && branch === s.branchId);
  }
  if (dealer === null && branch === null) return false;
  return branch === s.branchId || (branch === null && dealer !== null && dealer === s.dealerId);

}

/** Filter a list of records by the scope. Rows without scoping columns are left untouched. */
export function scopeRows<T extends ScopedRow>(rows: T[], scope: Scope | null | undefined): T[] {
  const s = effectiveScope(scope);
  if (s.level === "all") return rows;
  return rows.filter((r) => {
    const hasPlace = "dealer_id" in r || "location_id" in r;
    const hasOwner = OWNER_COLUMNS.some((c) => c in r) || "created_by" in r;
    if (!hasPlace && !hasOwner) return true;
    return rowInScope(r, s);
  });
}

/** The employee id a scoped user is locked to, or undefined when they can pick freely. */
export function scopedEmployeeId(scope: Scope | null | undefined): string | undefined {
  const s = effectiveScope(scope);
  return s.level === "own" ? (s.employeeId ?? undefined) : undefined;
}

/** True when the signed-in user may only act as themselves. */
export function isOwnScope(scope: Scope | null | undefined): boolean {
  return effectiveScope(scope).level === "own";
}

/** Effective dealer/branch filter values for a page that has its own dealer/branch pickers. */
export function scopedFilter(
  scope: Scope | null | undefined,
  dealerId?: string | null,
  branchId?: string | null,
): { dealerId: string | undefined; branchId: string | undefined; lockDealer: boolean; lockBranch: boolean } {
  const s = effectiveScope(scope);
  if (s.level === "all") {
    return { dealerId: dealerId ?? undefined, branchId: branchId ?? undefined, lockDealer: false, lockBranch: false };
  }
  if (s.level === "dealer") {
    return {
      dealerId: s.dealerId ?? undefined,
      branchId: branchId ?? undefined,
      lockDealer: true,
      lockBranch: false,
    };
  }
  return { dealerId: s.dealerId ?? undefined, branchId: s.branchId ?? undefined, lockDealer: true, lockBranch: true };
}

/**
 * Restrict a database query builder to the scope.
 *
 * `ownerColumn` is the column naming the executive on that table; when given and
 * the scope is own-level, the query is narrowed to that employee.
 */
export function applyScope<Q extends { eq: (col: string, v: any) => Q }>( // eslint-disable-line @typescript-eslint/no-explicit-any
  q: Q,
  scope: Scope | null | undefined,
  ownerColumn?: string,
): Q {
  const s = effectiveScope(scope);
  if (s.level === "all") return q;
  let out = q;
  if (s.level === "own") {
    if (ownerColumn && s.employeeId) out = out.eq(ownerColumn, s.employeeId);
    if (s.branchId) return out.eq("location_id", s.branchId);
    if (s.dealerId) return out.eq("dealer_id", s.dealerId);
    return out;
  }
  if (s.level === "branch" && s.branchId) return out.eq("location_id", s.branchId);
  if (s.dealerId) return out.eq("dealer_id", s.dealerId);
  return out;
}
