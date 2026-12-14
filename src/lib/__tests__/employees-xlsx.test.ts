import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  autoMapEmployeeColumn,
  buildEmployeeMasterResolutionPlan,
  EMPLOYEE_COLUMNS,
  EMPLOYEE_HEADER_ALIAS_GROUPS,
  EMPLOYEE_PREFERRED_SHEETS,
  executeEmployeeImportPlan,
  matchLocation,
  normalizeEmployeeDate,
  normalizePhoneCell,
  parseEmployeesFromWorkbook,
  prepareEmployeeImportPreview,
  resolveEmployeeMissingMastersInOrder,
  validatePhoneNumber,
  type EmployeeLocationLookup,
  type ExistingEmployeeRecord,
} from "../employees-xlsx";
import { extractSheetRowsSmartFromWorkbook } from "@/components/app/ImportExportBar";
import type { DbClient } from "@/services/database";

const WS_ID = "ws-test-1";
const DEPARTMENTS = [
  { id: "dept-sales", name: "Sales" },
  { id: "dept-test", name: "test " }, // trailing space as seen in live DB
];
const LOCATIONS: EmployeeLocationLookup[] = [
  { id: "dlr-1", name: "TEST Dealer", code: "TST-DLR", kind: "dealer", parent_id: null },
  { id: "br-1", name: "TEST Branch Main", code: "TST-BR1", kind: "branch", parent_id: "dlr-1" },
  { id: "dlr-2", name: "Second Dealer", code: "DLR-2", kind: "dealer", parent_id: null },
  { id: "br-2", name: "TEST Branch Main", code: "D2-BR1", kind: "branch", parent_id: "dlr-2" },
];

function makeWorkbook(sheets: { name: string; aoa: unknown[][] }[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.aoa);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return wb;
}

describe("autoMapEmployeeColumn & phone utilities", () => {
  it("maps S.NO / Sl No / Sr No / Serial Number to ignore and EXECUTIVE NAME / PHONE NUMBER automatically", () => {
    expect(autoMapEmployeeColumn("S.NO")).toBe("ignore");
    expect(autoMapEmployeeColumn("S.No.")).toBe("ignore");
    expect(autoMapEmployeeColumn("S No")).toBe("ignore");
    expect(autoMapEmployeeColumn("Sl. No.")).toBe("ignore");
    expect(autoMapEmployeeColumn("Sr No")).toBe("ignore");
    expect(autoMapEmployeeColumn("Serial Number")).toBe("ignore");

    expect(autoMapEmployeeColumn("EXECUTIVE NAME")).toBe("name");
    expect(autoMapEmployeeColumn("Employee Full Name")).toBe("name");
    expect(autoMapEmployeeColumn("Staff Name")).toBe("name");
    expect(autoMapEmployeeColumn("PHONE NUMBER")).toBe("phone");
    expect(autoMapEmployeeColumn("Mobile No.")).toBe("phone");
    expect(autoMapEmployeeColumn("Contact No")).toBe("phone");
    expect(autoMapEmployeeColumn("Email ID")).toBe("email");
    expect(autoMapEmployeeColumn("Employee Code")).toBe("code");
  });

  it("normalizes and validates phone numbers including numeric cells, leading zeros, +91, and scientific notation", () => {
    expect(normalizePhoneCell(9876543210)).toBe("9876543210");
    expect(normalizePhoneCell("0987654321")).toBe("0987654321");
    expect(normalizePhoneCell("9.87654321E+09")).toBe("9876543210");
    expect(normalizePhoneCell("+91 98765-43210")).toBe("+91 98765-43210");
    expect(validatePhoneNumber("9876543210")).toBeNull();
    expect(validatePhoneNumber("+91 98765-43210")).toBeNull();
    expect(validatePhoneNumber("123")).not.toBeNull();
    expect(validatePhoneNumber("98765abc10")).not.toBeNull();
  });
});

describe("normalizeEmployeeDate", () => {
  it("parses ISO, DD-MM-YYYY, DD/MM/YYYY, month-name, and Excel serial dates", () => {
    expect(normalizeEmployeeDate("2024-01-15")).toBe("2024-01-15");
    expect(normalizeEmployeeDate("15-01-2024")).toBe("2024-01-15");
    expect(normalizeEmployeeDate("15/01/2024")).toBe("2024-01-15");
    expect(normalizeEmployeeDate("15 Jan 2024")).toBe("2024-01-15");
    expect(normalizeEmployeeDate(45306)).toBe("2024-01-15");
    expect(normalizeEmployeeDate("not-a-date")).toBeNull();
    expect(normalizeEmployeeDate("")).toBeNull();
  });
});

describe("parseEmployeesFromWorkbook", () => {
  it("imports the exact previously failing EXECUTIVE workbook (Row 1 title, Row 2 blank, Row 3 S.NO | EXECUTIVE NAME | PHONE NUMBER)", () => {
    const wb = makeWorkbook([
      {
        name: "EXECUTIVE",
        aoa: [
          ["SMART HONDA — EXECUTIVE LIST"],
          [],
          ["S.NO", "EXECUTIVE NAME", "PHONE NUMBER"],
          [1, "Karthik V", 9876543210],
          [2, "Priya S", "0987654321"],
          [3, "Arun K", "+91 98401-12345"],
          [4, "", ""], // pre-numbered blank row in Excel should be ignored cleanly
        ],
      },
    ]);

    const plan = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: [],
      defaults: {
        dealer_id: "dlr-1",
        location_id: "br-1",
        department_id: "dept-sales",
        designation: "Sales Executive",
      },
    });

    expect(plan.sheetName).toBe("EXECUTIVE");
    expect(plan.headerRowNumber).toBe(3);
    expect(plan.totalRows).toBe(3);
    expect(plan.toInsert).toHaveLength(3);
    expect(plan.errors).toHaveLength(0);
    expect(plan.skippedRows).toHaveLength(0);
    expect(plan.toInsert[0]).toMatchObject({
      rowNumber: 4,
      payload: {
        workspace_id: WS_ID,
        name: "Karthik V",
        phone: "9876543210",
        email: null,
        designation: "Sales Executive",
        department_id: "dept-sales",
        dealer_id: "dlr-1",
        location_id: "br-1",
        active: true,
      },
    });
    expect(plan.toInsert[1].payload.phone).toBe("0987654321");
    expect(plan.toInsert[2].payload.phone).toBe("+91 98401-12345");

    // Re-importing the exact same file prevents duplicates (matches by name + normalized phone digits)
    const existingAfterFirst: ExistingEmployeeRecord[] = plan.toInsert.map((item, idx) => ({
      id: `saved-${idx}`,
      name: String(item.payload.name),
      email: null,
      phone: String(item.payload.phone),
      designation: "Sales Executive",
      department_id: "dept-sales",
      dealer_id: "dlr-1",
      location_id: "br-1",
      joined_at: null,
      active: true,
    }));
    const reimport = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: existingAfterFirst,
      defaults: {
        dealer_id: "dlr-1",
        location_id: "br-1",
        department_id: "dept-sales",
        designation: "Sales Executive",
      },
    });
    expect(reimport.totalRows).toBe(3);
    expect(reimport.toInsert).toHaveLength(0);
    expect(reimport.toUpdate).toHaveLength(0);
    expect(reimport.skippedRows).toHaveLength(3);
    expect(reimport.errors).toHaveLength(0);
  });

  it("supports manual column mapping for custom unrecognized headers and rejects conflicting duplicate mappings", () => {
    const wb = makeWorkbook([
      {
        name: "Custom",
        aoa: [
          ["Ref", "Person", "Cell"],
          ["1", "Divya M", "9876500001"],
        ],
      },
    ]);

    const manualPlan = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: [],
      columnMap: { Ref: "ignore", Person: "name", Cell: "phone" },
    });
    expect(manualPlan.totalRows).toBe(1);
    expect(manualPlan.toInsert).toHaveLength(1);
    expect(manualPlan.toInsert[0].payload).toMatchObject({ name: "Divya M", phone: "9876500001" });

    const conflictPlan = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: [],
      columnMap: { Ref: "name", Person: "name", Cell: "phone" },
    });
    expect(conflictPlan.toInsert).toHaveLength(0);
    expect(conflictPlan.errors).toHaveLength(1);
    expect(conflictPlan.errors[0].error).toContain("Duplicate column mapping");
  });

  it("parses 10 valid template rows cleanly (10 inserts, 0 errors)", () => {
    const rows: unknown[][] = [EMPLOYEE_COLUMNS as string[]];
    for (let i = 1; i <= 10; i++) {
      rows.push([
        `Employee ${i}`,
        `emp${i}@honda.test`,
        `098765432${i - 1}`,
        "Sales Executive",
        "test",
        "TST-DLR",
        "TST-BR1",
        "15-01-2024",
        "Yes",
        "",
        "",
      ]);
    }
    const wb = makeWorkbook([{ name: "Employees", aoa: rows }]);
    const plan = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: [],
    });
    expect(plan.totalRows).toBe(10);
    expect(plan.toInsert).toHaveLength(10);
    expect(plan.toUpdate).toHaveLength(0);
    expect(plan.skippedRows).toHaveLength(0);
    expect(plan.errors).toHaveLength(0);
  });

  it("handles header aliases, BOM, trailing spaces, leading title rows, blank rows, and skips Instructions sheet", () => {
    const wb = makeWorkbook([
      {
        name: "Instructions",
        aoa: [["How to fill this sheet"], ["Do not edit this tab"]],
      },
      {
        name: "Staff Directory",
        aoa: [
          ["Honda Staff Master Export"],
          [],
          ["\uFEFFEmployee Name ", "Email Address", "Mobile Number", "Dept", "Dealer Name", "Branch Name", "DOJ", "Employment Status"],
          ["Alice Rao", "alice@honda.test", "0912345678", "Sales", "Second Dealer", "TEST Branch Main", 45306, "Active"],
          ["", "", "", "", "", "", "", ""],
          ["Bob Nair", "bob@honda.test", 9876543210, "test", "TEST Dealer", "TEST Branch Main", "20-02-2025", "Inactive"],
        ],
      },
    ]);

    const plan = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: [],
    });

    expect(plan.sheetName).toBe("Staff Directory");
    expect(plan.totalRows).toBe(2);
    expect(plan.errors).toHaveLength(0);
    expect(plan.toInsert).toHaveLength(2);
    expect(plan.toInsert[0].rowNumber).toBe(4);
    expect(plan.toInsert[0].payload.dealer_id).toBe("dlr-2");
    expect(plan.toInsert[0].payload.location_id).toBe("br-2");
    expect(plan.toInsert[1].rowNumber).toBe(6);
    expect(plan.toInsert[1].payload.active).toBe(false);
  });

  it("reports row-level errors for invalid phone numbers, missing Name, bad dealer/branch, and duplicate emails", () => {
    const wb = makeWorkbook([
      {
        name: "Employees",
        aoa: [
          EMPLOYEE_COLUMNS as string[],
          ["Valid User", "valid@honda.test", "9999999991", "Exec", "Sales", "TST-DLR", "TST-BR1", "", "Yes", "", ""],
          ["", "noname@honda.test", "9999999992", "Exec", "Sales", "TST-DLR", "TST-BR1", "", "Yes", "", ""],
          ["Bad Phone", "bp@honda.test", "123", "", "Sales", "TST-DLR", "TST-BR1", "", "Yes", "", ""],
          ["Bad Dealer", "bd@honda.test", "", "", "Sales", "NO_SUCH_DEALER", "", "", "Yes", "", ""],
          ["Wrong Branch", "wb@honda.test", "", "", "Sales", "TST-DLR", "D2-BR1", "", "Yes", "", ""],
          ["Dup Email", "valid@honda.test", "", "", "Sales", "TST-DLR", "TST-BR1", "", "Yes", "", ""],
        ],
      },
    ]);
    const plan = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: [],
    });
    expect(plan.totalRows).toBe(6);
    expect(plan.toInsert).toHaveLength(1);
    expect(plan.errors).toHaveLength(5);
    expect(plan.errors.map((e) => [e.rowNumber, e.field])).toEqual([
      [3, "Name"],
      [4, "Phone"],
      [5, "Dealer"],
      [6, "Branch"],
      [7, "Email"],
    ]);
  });

  it("handles CSV with UTF-8 BOM and 500 employee rows", () => {
    const lines = ["\uFEFFS.NO,EXECUTIVE NAME,PHONE NUMBER"];
    for (let i = 1; i <= 500; i++) {
      lines.push(`${i},Executive ${i},090000${String(i).padStart(4, "0")}`);
    }
    const wb = XLSX.read(lines.join("\n").replace(/^\uFEFF/, ""), { type: "string", raw: true });
    const plan = parseEmployeesFromWorkbook(wb, WS_ID, {
      departments: DEPARTMENTS,
      locations: LOCATIONS,
      existing: [],
    });
    expect(plan.totalRows).toBe(500);
    expect(plan.toInsert).toHaveLength(500);
    expect(plan.errors).toHaveLength(0);
    expect(plan.toInsert[0].payload.name).toBe("Executive 1");
    expect(plan.toInsert[0].payload.phone).toBe("0900000001");
  });
});

function createInMemoryEmployeeDb(seed: {
  locations?: Record<string, unknown>[];
  departments?: Record<string, unknown>[];
  employees?: Record<string, unknown>[];
}) {
  let seq = 1;
  const tables: Record<string, Record<string, unknown>[]> = {
    locations: (seed.locations ?? []).map((r) => ({ ...r })),
    departments: (seed.departments ?? []).map((r) => ({ ...r })),
    employees: (seed.employees ?? []).map((r) => ({ ...r })),
  };

  const client = {
    from(table: string) {
      let op: "select" | "insert" | "update" = "select";
      let payload: unknown = null;
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      let wantSingle = false;

      const builder: Record<string, unknown> = {
        select() {
          return builder;
        },
        insert(vals: unknown) {
          op = "insert";
          payload = vals;
          return builder;
        },
        update(vals: unknown) {
          op = "update";
          payload = vals;
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        order() {
          return builder;
        },
        single() {
          wantSingle = true;
          return builder;
        },
        then(resolve: (v: unknown) => void) {
          const list = tables[table] ?? (tables[table] = []);
          if (op === "select") {
            const rows = list.filter((r) => filters.every((fn) => fn(r)));
            resolve({ data: wantSingle ? rows[0] ?? null : rows, error: null });
            return;
          }
          if (op === "insert") {
            const incoming = Array.isArray(payload) ? payload : [payload];
            const inserted: Record<string, unknown>[] = [];
            for (const row of incoming as Record<string, unknown>[]) {
              if (table === "locations") {
                const code = String(row.code ?? "").toUpperCase();
                if (!code) {
                  resolve({ data: null, error: { code: "23502", message: "null value in column code" } });
                  return;
                }
                const dup = list.some(
                  (r) => r.workspace_id === row.workspace_id && String(r.code ?? "").toUpperCase() === code,
                );
                if (dup) {
                  resolve({ data: null, error: { code: "23505", message: "locations_workspace_code_unique" } });
                  return;
                }
                if (row.kind === "branch") {
                  const parent = list.find((r) => r.id === row.parent_id && r.kind === "dealer");
                  if (!parent || parent.workspace_id !== row.workspace_id) {
                    resolve({ data: null, error: { code: "P0001", message: "Branch parent must be a dealer in same workspace" } });
                    return;
                  }
                }
              }
              const saved = { id: `${table}-${seq++}`, ...row };
              list.push(saved);
              inserted.push(saved);
            }
            resolve({ data: wantSingle ? inserted[0] : inserted, error: null });
            return;
          }
          if (op === "update") {
            const matched = list.filter((r) => filters.every((fn) => fn(r)));
            for (const r of matched) Object.assign(r, payload);
            resolve({ data: wantSingle ? matched[0] ?? null : matched, error: null });
          }
        },
      };
      return builder;
    },
  } as unknown as DbClient;

  return { client, tables };
}

describe("employee preview, automatic dealer mapping & missing master resolution", () => {
  it("normalizes capitalization and spacing when matching existing dealers (AKSHARA Honda == Akshara  Honda)", () => {
    const dealers: EmployeeLocationLookup[] = [
      { id: "d-ak", name: "Akshara Honda", code: "AH", kind: "dealer", parent_id: null },
      { id: "d-bl", name: "Balu Honda", code: "BH", kind: "dealer", parent_id: null },
    ];
    expect(matchLocation("AKSHARA Honda", dealers)?.id).toBe("d-ak");
    expect(matchLocation("  akshara   honda ", dealers)?.id).toBe("d-ak");
    expect(matchLocation("AH", dealers)?.id).toBe("d-ak");
    expect(matchLocation("Balu-Honda", dealers)?.id).toBe("d-bl");
  });

  it("auto-derives parent dealer when Dealer is blank and Branch uniquely matches an existing branch", () => {
    const wb = makeWorkbook([
      {
        name: "Employees",
        aoa: [
          ["Name", "Email", "Phone", "Dealer", "Branch", "Active"],
          ["Nalini", "nalini@akshara.com", "7094498844", "", "Akshara Honda Mannargudi", "Yes"],
        ],
      },
    ]);
    const parsed = extractSheetRowsSmartFromWorkbook(wb, {
      preferredSheetNames: EMPLOYEE_PREFERRED_SHEETS,
      headerAliases: EMPLOYEE_HEADER_ALIAS_GROUPS,
      raw: true,
    });
    const preview = prepareEmployeeImportPreview(parsed, WS_ID, {
      departments: DEPARTMENTS,
      locations: [
        { id: "d-ak", name: "AKSHARA Honda", code: "AH", kind: "dealer", parent_id: null },
        { id: "b-mng", name: "Akshara Honda Mannargudi", code: "AH-MNG", kind: "branch", parent_id: "d-ak" },
      ],
      existing: [],
    });
    expect(preview.summary.newCount).toBe(1);
    expect(preview.summary.missingMasterCount).toBe(0);
    expect(preview.items[0].resolvedIds.dealer_id).toBe("d-ak");
    expect(preview.items[0].resolvedIds.location_id).toBe("b-mng");
    expect(preview.items[0].autoResolved).toHaveLength(1);
  });

  it("detects missing dealers & branches, resolves them idempotently in dependency order, inserts employees, and blocks duplicates on re-import", async () => {
    const wb = makeWorkbook([
      {
        name: "Employees",
        aoa: [
          EMPLOYEE_COLUMNS as string[],
          ["A.NALINI", "nalini@akshara.com", "7094498844", "Sales Executive", "", "AKSHARA Honda", "Akshara Honda koothanallur", "2024-01-15", "Yes", "", ""],
          ["ABI", "abi@akshara.com", "8870541422", "Sales Executive", "", "AKSHARA Honda", "Akshara Honda Mannargudi", "2024-09-09", "Yes", "", ""],
          ["ABIRAMI P", "abirami@balu.com", "8925913729", "Sales Executive", "", "Balu Honda", "Balu Honda Thanjavur", "2024-01-16", "Yes", "", ""],
        ],
      },
    ]);
    const parsed = extractSheetRowsSmartFromWorkbook(wb, {
      preferredSheetNames: EMPLOYEE_PREFERRED_SHEETS,
      headerAliases: EMPLOYEE_HEADER_ALIAS_GROUPS,
      raw: true,
    });

    const db = createInMemoryEmployeeDb({ locations: [], departments: DEPARTMENTS, employees: [] });

    const initial = prepareEmployeeImportPreview(parsed, WS_ID, {
      departments: DEPARTMENTS,
      locations: [],
      existing: [],
    });
    expect(initial.summary.totalRows).toBe(3);
    expect(initial.summary.missingMasterCount).toBe(3);
    expect(initial.missingMasters.filter((m) => m.type === "dealer")).toHaveLength(2);
    expect(initial.missingMasters.filter((m) => m.type === "branch")).toHaveLength(3);

    const plan = buildEmployeeMasterResolutionPlan(initial, [], DEPARTMENTS);
    expect(plan.codeConflicts).toHaveLength(0);
    expect(plan.totalToCreate).toBe(5);

    const resolved = await resolveEmployeeMissingMastersInOrder({
      workspaceId: WS_ID,
      preview: initial,
      locations: [],
      departments: DEPARTMENTS,
      canCreateLocations: true,
      canCreateDepartments: true,
      client: db.client,
    });
    expect(resolved.failed).toHaveLength(0);
    expect(resolved.created).toEqual({ dealers: 2, branches: 3, departments: 0 });

    // Running master resolution a second time is idempotent (0 new, 5 reused)
    const resolvedAgain = await resolveEmployeeMissingMastersInOrder({
      workspaceId: WS_ID,
      preview: initial,
      locations: [],
      departments: DEPARTMENTS,
      canCreateLocations: true,
      canCreateDepartments: true,
      client: db.client,
    });
    expect(resolvedAgain.created).toEqual({ dealers: 0, branches: 0, departments: 0 });
    expect(resolvedAgain.reused).toEqual({ dealers: 2, branches: 3, departments: 0 });

    // Revalidate with persisted masters -> 3 new valid, 0 missing, 0 invalid
    const ready = prepareEmployeeImportPreview(parsed, WS_ID, {
      departments: resolved.refreshedDepartments,
      locations: resolved.refreshedLocations,
      existing: [],
    });
    expect(ready.summary.newCount).toBe(3);
    expect(ready.summary.missingMasterCount).toBe(0);
    expect(ready.summary.invalidCount).toBe(0);

    // Execute import -> 3 inserted, 0 failed
    const exec1 = await executeEmployeeImportPlan({
      workspaceId: WS_ID,
      preview: ready,
      existing: [],
      client: db.client,
    });
    expect(exec1.inserted).toBe(3);
    expect(exec1.failed).toBe(0);
    expect(db.tables.employees).toHaveLength(3);

    // Re-importing the exact same file creates 0 duplicates
    const reimportPreview = prepareEmployeeImportPreview(parsed, WS_ID, {
      departments: resolved.refreshedDepartments,
      locations: resolved.refreshedLocations,
      existing: db.tables.employees as unknown as ExistingEmployeeRecord[],
    });
    expect(reimportPreview.summary.newCount).toBe(0);
    expect(reimportPreview.summary.existingCount).toBe(3);
    expect(reimportPreview.summary.invalidCount).toBe(0);
  });
});
