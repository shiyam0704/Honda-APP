import { describe, expect, it } from "vitest";
import {
  buildStageDrilldown,
  classifyInsuranceSource,
  classifyPurchaseType,
  computeFlowOverview,
  filterDrilldownRecords,
  resolveFinancierName,
  type FlowFilters,
  type FlowLookups,
  type OverviewDataset,
} from "@/lib/flow-dashboard";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";

function makeLookups(): FlowLookups {
  return {
    locationsById: new Map([
      ["d1", { id: "d1", name: "Akshara Honda", code: "AKH", kind: "dealer", parent_id: null }],
      ["b1", { id: "b1", name: "Main Branch", code: "MAIN", kind: "branch", parent_id: "d1" }],
      ["b2", { id: "b2", name: "East Branch", code: "EAST", kind: "branch", parent_id: "d1" }],
    ]),
    employeesById: new Map([
      ["e1", { id: "e1", name: "Arun Kumar", dealer_id: "d1", location_id: "b1" }],
      ["e2", { id: "e2", name: "Priya S", dealer_id: "d1", location_id: "b2" }],
    ]),
    empBranchById: new Map([
      ["e1", "b1"],
      ["e2", "b2"],
    ]),
    leadEmployees: {
      byName: new Map([
        ["arun kumar", { id: "e1", name: "Arun Kumar", dealer_id: "d1", location_id: "b1" }],
        ["priya s", { id: "e2", name: "Priya S", dealer_id: "d1", location_id: "b2" }],
      ]),
      byId: new Map([
        ["e1", { id: "e1", name: "Arun Kumar", dealer_id: "d1", location_id: "b1" }],
        ["e2", { id: "e2", name: "Priya S", dealer_id: "d1", location_id: "b2" }],
      ]),
    },
    modelsById: new Map([
      ["m1", { id: "m1", name: "ACTIVA 125" }],
      ["m2", { id: "m2", name: "SP 125" }],
    ]),
    variantsById: new Map([
      ["v1", { id: "v1", vehicle_model_id: "m1", name: "ACTIVA 125 DISC" }],
      ["v2", { id: "v2", vehicle_model_id: "m2", name: "SP 125 DRUM" }],
    ]),
    coloursById: new Map([
      ["c1", { id: "c1", name: "P BLACK" }],
      ["c2", { id: "c2", name: "MAT AXIS GRAY" }],
    ]),
    unitsById: new Map([
      [
        "u1",
        {
          id: "u1",
          dealer_id: "d1",
          location_id: "b1",
          vehicle_model_id: "m1",
          vehicle_variant_id: "v1",
          colour_id: "c1",
          frame_number: "ME4FRAME001",
          engine_number: "ENG001",
          model_name: "ACTIVA 125",
          model_variant: "ACTIVA 125 DISC",
          colour_name: "P BLACK",
          vehicle_status: "Available",
          fitting_status: "Full Fitting",
          condition_status: "Good",
          manufacturing_date: "2026-11-20",
          mrn_date: "2026-11-22",
          dispatch_date: "2026-11-18",
          received_date: "2026-11-22",
          hmsi_load_ref: "LD-001",
          truck_number: null,
          transporter_name: null,
          customer_name: null,
          exe_employee_id: null,
          exe_name: null,
        },
      ],
      [
        "u2",
        {
          id: "u2",
          dealer_id: "d1",
          location_id: "b1",
          vehicle_model_id: "m2",
          vehicle_variant_id: "v2",
          colour_id: "c2",
          frame_number: "ME4FRAME002",
          engine_number: "ENG002",
          model_name: "SP 125",
          model_variant: "SP 125 DRUM",
          colour_name: "MAT AXIS GRAY",
          vehicle_status: "Allocated",
          fitting_status: "No Fitting",
          condition_status: "Good",
          manufacturing_date: "2026-08-01",
          mrn_date: "2026-08-10",
          dispatch_date: "2026-08-05",
          received_date: "2026-08-10",
          hmsi_load_ref: "LD-001",
          truck_number: null,
          transporter_name: null,
          customer_name: "Ravi",
          exe_employee_id: "e1",
          exe_name: "Arun Kumar",
        },
      ],
      [
        "u3",
        {
          id: "u3",
          dealer_id: "d1",
          location_id: null,
          vehicle_model_id: "m1",
          vehicle_variant_id: "v1",
          colour_id: "c1",
          frame_number: "ME4FRAME003",
          engine_number: "ENG003",
          model_name: "ACTIVA 125",
          model_variant: "ACTIVA 125 DISC",
          colour_name: "P BLACK",
          vehicle_status: "In Transit",
          fitting_status: null,
          condition_status: "Good",
          manufacturing_date: "2026-12-01",
          mrn_date: null,
          dispatch_date: "2026-11-28",
          received_date: null,
          hmsi_load_ref: "LD-002",
          truck_number: "TN01AB1234",
          transporter_name: "Honda Logistics",
          customer_name: null,
          exe_employee_id: null,
          exe_name: null,
        },
      ],
      [
        "u4",
        {
          id: "u4",
          dealer_id: "d1",
          location_id: "b1",
          vehicle_model_id: "m1",
          vehicle_variant_id: "v1",
          colour_id: "c1",
          frame_number: "ME4FRAME004",
          engine_number: "ENG004",
          model_name: "ACTIVA 125",
          model_variant: "ACTIVA 125 DISC",
          colour_name: "P BLACK",
          vehicle_status: "Sold",
          fitting_status: "Full Fitting",
          condition_status: "Good",
          manufacturing_date: "2026-11-01",
          mrn_date: "2026-11-02",
          dispatch_date: "2026-11-01",
          received_date: "2026-11-02",
          hmsi_load_ref: "LD-000",
          truck_number: null,
          transporter_name: null,
          customer_name: "Karthik",
          exe_employee_id: "e1",
          exe_name: "Arun Kumar",
        },
      ],
    ]),
    agencyNames: new Set(["honda assure"]),
  };
}

function makeEnquiry(overrides: Partial<EnquiryRow> & { id: string }): EnquiryRow {
  return {
    enquiry_no: overrides.id.toUpperCase(),
    customer_name: null,
    mobile: null,
    mobile_norm: null,
    sales_cycle: "enquiry",
    enquiry_date: null,
    quotation_date: null,
    booking_date: null,
    invoiced_date: null,
    division_name: null,
    dealer_id: null,
    location_id: null,
    dse_name: null,
    dse_code: null,
    dse_employee_id: null,
    sales_team: null,
    enquiry_source: null,
    classification: null,
    purchase_type: null,
    financier: null,
    model_name: null,
    model_variant: null,
    colour_name: null,
    reason_for_closure: null,
    follow_up_count: null,
    last_follow_up_date: null,
    next_follow_up_date: null,
    enquiry_status: null,
    enquiry_type: null,
    address_line1: null,
    address_line2: null,
    captured_lead_id: null,
    ...overrides,
  };
}

function makeDataset(): OverviewDataset {
  const lookups = makeLookups();
  const units = Array.from(lookups.unitsById.values());
  const enquiries: EnquiryRow[] = [
    makeEnquiry({
      id: "enq-1",
      enquiry_no: "ENQ-001",
      customer_name: "Karthik",
      mobile: "9876543210",
      sales_cycle: "invoiced",
      enquiry_date: "2026-12-02",
      booking_date: "2026-12-03",
      invoiced_date: "2026-12-05",
      dealer_id: "d1",
      location_id: "b1",
      dse_name: "Arun Kumar",
      dse_employee_id: "e1",
      enquiry_source: "Walk-in",
      classification: "Hot",
      model_name: "ACTIVA 125",
      model_variant: "ACTIVA 125 DISC",
      colour_name: "P BLACK",
      follow_up_count: 3,
      last_follow_up_date: "2026-12-04",
      next_follow_up_date: null,
      enquiry_status: "Closed",
    }),
    makeEnquiry({
      id: "enq-2",
      enquiry_no: "ENQ-002",
      customer_name: "Deepa",
      mobile: "9876500001",
      sales_cycle: "enquiry",
      enquiry_date: "2026-12-01",
      booking_date: null,
      invoiced_date: null,
      dealer_id: "d1",
      location_id: "b2",
      dse_name: "Priya S",
      dse_employee_id: "e2",
      enquiry_source: "Digital",
      classification: "Warm",
      model_name: "SP 125",
      model_variant: "SP 125 DRUM",
      colour_name: "MAT AXIS GRAY",
      follow_up_count: 1,
      last_follow_up_date: "2026-12-02",
      next_follow_up_date: "2026-12-08", // overdue relative to 2026-12-11
      enquiry_status: "Open",
    }),
    makeEnquiry({
      id: "enq-3",
      enquiry_no: "ENQ-003",
      customer_name: "Suresh",
      mobile: "9876500002",
      sales_cycle: "enquiry",
      enquiry_date: "2026-12-10",
      booking_date: null,
      invoiced_date: null,
      dealer_id: "d1",
      location_id: "b1",
      dse_name: "Arun Kumar",
      dse_employee_id: "e1",
      enquiry_source: "Referral",
      classification: "Cold",
      model_name: "ACTIVA 125",
      model_variant: "ACTIVA 125 DISC",
      colour_name: "P BLACK",
      follow_up_count: 0,
      last_follow_up_date: null,
      next_follow_up_date: "2026-12-11", // today
      enquiry_status: "Open",
    }),
  ];

  return {
    todayYmd: "2026-12-11",
    enquiries,
    bookings: [
      {
        id: "bk-1",
        number: "BK-001",
        booking_date: "2026-12-03",
        expected_delivery_date: "2026-12-06",
        customer_id: "cust-1",
        customer_name: "Karthik",
        customer_phone: "9876543210",
        lead_id: null,
        dealer_id: "d1",
        location_id: "b1",
        vehicle_variant_id: "v1",
        colour_id: "c1",
        vehicle_unit_id: null,
        status: "confirmed",
        booked_by_employee_id: "e1",
      },
      {
        id: "bk-2",
        number: "BK-002",
        booking_date: "2026-12-04",
        expected_delivery_date: "2026-12-09",
        customer_id: "cust-2",
        customer_name: "Ravi",
        customer_phone: "9999900001",
        lead_id: null,
        dealer_id: "d1",
        location_id: "b1",
        vehicle_variant_id: "v2",
        colour_id: "c2",
        vehicle_unit_id: null,
        status: "confirmed",
        booked_by_employee_id: "e1",
      },
      {
        id: "bk-3",
        number: "BK-003",
        booking_date: "2026-12-05",
        expected_delivery_date: "2026-12-06", // past due date, but cancelled -> must NOT count as overdue!
        customer_id: "cust-3",
        customer_name: "Meena",
        customer_phone: "9999900002",
        lead_id: null,
        dealer_id: "d1",
        location_id: "b2",
        vehicle_variant_id: "v1",
        colour_id: "c1",
        vehicle_unit_id: null,
        status: "cancelled",
        notes: "Loan rejected",
        booked_by: "Priya S",
        booked_by_employee_id: "e2",
      },
    ],
    allocations: [
      {
        id: "al-1",
        number: "AL-001",
        allocation_date: "2026-12-04",
        booking_id: "bk-1",
        vehicle_unit_id: "u4",
        customer_id: "cust-1",
        customer_name: "Karthik",
        customer_phone: "9876543210",
        dealer_id: "d1",
        location_id: "b1",
        vehicle_model_id: "m1",
        vehicle_variant_id: "v1",
        colour_id: "c1",
        frame_number: "ME4FRAME004",
        engine_number: "ENG004",
        status: "allocated",
        booked_by_employee_id: "e1",
      },
    ],
    invoices: [
      {
        id: "inv-1",
        number: "INV-001",
        invoice_date: "2026-12-05",
        booking_id: "bk-1",
        allocation_id: "al-1",
        customer_id: "cust-1",
        customer_name: "Karthik",
        customer_phone: "9876543210",
        dealer_id: "d1",
        location_id: "b1",
        vehicle_unit_id: "u4",
        purchase_type: "Finance",
        financier: "Other",
        hypothecation: "HDFC Bank",
        insurance_name: "Honda Assure",
        exe_name: "Arun Kumar",
        booked_by_employee_id: "e1",
        status: "invoiced",
      },
      {
        id: "inv-2",
        number: "INV-002",
        invoice_date: "2026-12-06",
        booking_id: null,
        allocation_id: null,
        customer_id: "cust-4",
        customer_name: "Anitha",
        customer_phone: "9999900004",
        dealer_id: "d1",
        location_id: "b2",
        vehicle_unit_id: null,
        purchase_type: "cash",
        financier: "Cash",
        hypothecation: null,
        insurance_name: null,
        exe_name: "Priya S",
        booked_by_employee_id: "e2",
        status: "invoiced",
      },
      {
        id: "inv-draft",
        number: "INV-DRAFT",
        invoice_date: "2026-12-09",
        booking_id: null,
        allocation_id: null,
        customer_id: "cust-5",
        customer_name: "Draft User",
        customer_phone: "9999900005",
        dealer_id: "d1",
        location_id: "b1",
        vehicle_unit_id: null,
        purchase_type: "Cash",
        financier: null,
        hypothecation: null,
        insurance_name: null,
        exe_name: "Arun Kumar",
        booked_by_employee_id: "e1",
        status: "draft",
      },
    ],
    insurances: [
      {
        id: "ins-1",
        number: "INS-001",
        policy_number: "POL-1001",
        insurance_date: "2026-12-05",
        cover_start_date: "2026-12-05",
        cover_end_date: "2027-12-04",
        agency_name: "Honda Assure",
        agent_name: null,
        premium_amount: 4500,
        policy_type: "Own",
        invoice_id: "inv-1",
        vehicle_unit_id: "u4",
        customer_id: "cust-1",
        customer_name: "Karthik",
        dealer_id: "d1",
        location_id: "b1",
        chassis_no: "ME4FRAME004",
        engine_no: "ENG004",
        booked_by_employee_id: "e1",
        status: "active",
      },
    ],
    registrations: [
      {
        id: "reg-1",
        number: "REG-001",
        registration_date: "2026-12-07",
        invoice_id: "inv-1",
        customer_id: "cust-1",
        customer_name: "Karthik",
        dealer_id: "d1",
        location_id: "b1",
        vehicle_unit_id: "u4",
        chassis_no: "ME4FRAME004",
        engine_no: "ENG004",
        temp_reg_no: null,
        permanent_reg_no: "TN09CZ1234",
        rto_office: "Chennai West",
        status: "registered",
        booked_by_employee_id: "e1",
      },
    ],
    units,
    invoicedUnitIds: new Set(["u4"]),
    futurePlans: [
      {
        id: "fp-1",
        planId: "plan-1",
        loadRef: "LD-900",
        status: "approved",
        dealerId: "d1",
        plannedDate: "2026-12-20",
        modelId: "m2",
        variantId: "v2",
        colourId: "c2",
        modelName: "SP 125",
        variantName: "SP 125 DRUM",
        colourName: "MAT AXIS GRAY",
        quantity: 6,
      },
      {
        id: "fp-2",
        planId: "plan-2",
        loadRef: "LD-901",
        status: "draft",
        dealerId: "d1",
        plannedDate: "2027-01-10",
        modelId: "m1",
        variantId: "v1",
        colourId: "c1",
        modelName: "ACTIVA 125",
        variantName: "ACTIVA 125 DISC",
        colourName: "P BLACK",
        quantity: 4,
      },
    ],
    lookups,
  };
}

describe("Flow Dashboard business logic & aggregations", () => {
  const filters: FlowFilters = {
    preset: "range",
    from: "2026-12-01",
    to: "2026-12-31",
  };

  it("computes all 10 stage counts accurately without double-counting sold or cancelled records", () => {
    const overview = computeFlowOverview(makeDataset(), filters);

    // Sales Flow (6 stages)
    expect(overview.stages.lead.count).toBe(3);
    expect(overview.stages.lead.overdue).toBe(1);
    expect(overview.stages.booking.count).toBe(2); // bk-3 is cancelled
    expect(overview.stages.booking.pending).toBe(1); // bk-1 moved to alloc/invoice, bk-2 still pending
    expect(overview.stages.allocation.count).toBe(1);
    expect(overview.stages.invoice.count).toBe(2); // inv-draft excluded from live retail invoices
    expect(overview.stages.invoice.pending).toBe(1); // inv-draft counted as pending
    expect(overview.stages.insurance.count).toBe(1);
    expect(overview.stages.insurance.pending).toBe(1); // inv-2 pending insurance
    expect(overview.stages.registration.count).toBe(1);
    expect(overview.stages.registration.pending).toBe(1); // inv-2 pending registration

    // Stock Flow (4 stages — non-mutually-exclusive: Full Fit is a subset of Total Stock!)
    expect(overview.stages.full_fit.count).toBe(1); // u1 only (u4 is sold/invoiced, u2 is No Fitting)
    expect(overview.stages.total_stock.count).toBe(2); // u1 (available) + u2 (allocated), excludes u3 (transit) & u4 (sold)
    expect(overview.stages.in_transit.count).toBe(1); // u3
    expect(overview.stages.in_transit.overdue).toBe(1); // dispatched 2026-11-28 -> 13d > 7d SLA
    expect(overview.stages.future_stock.count).toBe(10); // 6 approved + 4 draft
    expect(overview.stages.future_stock.completed).toBe(6);
    expect(overview.stages.future_stock.pending).toBe(4);
  });

  it("keeps current stock KPIs intact even when sales date range is narrowed to today only", () => {
    const todayOnly: FlowFilters = {
      preset: "range",
      from: "2026-12-11",
      to: "2026-12-11",
    };
    const overview = computeFlowOverview(makeDataset(), todayOnly);
    expect(overview.stages.invoice.count).toBe(0);
    expect(overview.stages.full_fit.count).toBe(1);
    expect(overview.stages.total_stock.count).toBe(2);
    expect(overview.stages.in_transit.count).toBe(1);
    expect(overview.stages.future_stock.count).toBe(10);
  });

  it("computes Cash vs Finance matrix, interactive donut data, and Other->hypothecation financier resolution", () => {
    expect(classifyPurchaseType("Finance", null)).toBe("Finance");
    expect(classifyPurchaseType("cash", "Cash")).toBe("Cash");
    expect(resolveFinancierName("Other", "HDFC Bank")).toBe("HDFC Bank");
    expect(resolveFinancierName("Cash", null)).toBeNull();

    const invDetail = buildStageDrilldown("invoice", makeDataset(), filters);
    const donut = invDetail.charts.find((c) => c.id === "invoice-cash-finance-donut");
    expect(donut?.kind).toBe("donut");
    expect(donut?.data.map((d) => [d.name, d.value])).toEqual([
      ["Cash", 1],
      ["Finance", 1],
    ]);

    const finMatrix = invDetail.matrices.find((m) => m.id === "inv-financier");
    expect(finMatrix?.rows[0]?.label).toBe("HDFC Bank");
    expect(finMatrix?.rows[0]?.count).toBe(1);
  });

  it("computes Lead follow-up matrix and filters records on metric click", () => {
    const leadDetail = buildStageDrilldown("lead", makeDataset(), filters);
    const fupMatrix = leadDetail.matrices.find((m) => m.id === "lead-fup-matrix");
    const overdueRow = fupMatrix?.rows.find((r) => r.label === "Overdue Follow-ups");
    expect(overdueRow?.count).toBe(1);

    const onlyOverdue = filterDrilldownRecords(
      leadDetail.records,
      overdueRow?.filterTag ?? null,
      "",
    );
    expect(onlyOverdue).toHaveLength(1);
    expect(onlyOverdue[0].cells.customer).toBe("Deepa");
  });

  it("classifies Own vs Outside insurance accurately and computes penetration", () => {
    expect(classifyInsuranceSource("Own", "Honda Assure")).toBe("Own Insurance");
    expect(classifyInsuranceSource("Outside", "ICICI")).toBe("Outside Insurance");
    expect(classifyInsuranceSource(null, "Honda Assure", new Set(["honda assure"]))).toBe(
      "Own Insurance",
    );
    expect(classifyInsuranceSource(null, "Unknown Co")).toBe("Uncategorized");

    const insDetail = buildStageDrilldown("insurance", makeDataset(), filters);
    const penKpi = insDetail.kpis.find((k) => k.key === "penetration");
    expect(penKpi?.value).toBe("50.0%"); // 1 insured of 2 live invoices
  });

  it("compares open booking demand against future stock supply by model", () => {
    const futureDetail = buildStageDrilldown("future_stock", makeDataset(), filters);
    const demandMatrix = futureDetail.matrices.find((m) => m.id === "future-vs-booking");
    const spRow = demandMatrix?.rows.find((r) => r.label === "SP 125");
    expect(spRow?.count).toBe(1); // bk-2 open booking
    expect(spRow?.secondary).toBe(6); // 6 planned SP 125
    expect(spRow?.tertiary).toBe(5); // +5 net supply
  });

  it("respects branch filtering consistently across Sales and Stock stages", () => {
    const branch2Filters: FlowFilters = {
      ...filters,
      branchId: "b2",
    };
    const overview = computeFlowOverview(makeDataset(), branch2Filters);
    expect(overview.stages.lead.count).toBe(1); // Priya S (b2)
    expect(overview.stages.invoice.count).toBe(1); // inv-2 (b2)
    expect(overview.stages.total_stock.count).toBe(0); // physical stock u1 & u2 are at b1
  });

  it("computes Gross, Cancelled, Net Bookings, Cancellation Rate, Booking->Allocation on Net denominator, and cancellation matrices", () => {
    const ds = makeDataset();
    const overview = computeFlowOverview(ds, filters);
    // Primary KPI on Booking card is Net Bookings (2 = 3 Gross - 1 Cancelled)
    expect(overview.stages.booking.count).toBe(2);
    // Booking -> Allocation uses consistent Net Bookings cohort: 1 allocated (bk-1) / 2 net = 50%
    expect(overview.conversions.bookingToAllocation).toBe(50);

    const detail = buildStageDrilldown("booking", ds, filters);
    expect(detail.totalCount).toBe(2); // Net Bookings

    const kpi = (key: string) => detail.kpis.find((k) => k.key === key);
    expect(kpi("gross")?.value).toBe(3);
    expect(kpi("cancelled")?.value).toBe(1);
    expect(kpi("net")?.value).toBe(2);
    expect(kpi("allocated")?.value).toBe(1); // bk-1
    expect(kpi("pending")?.value).toBe(1); // bk-2
    expect(kpi("overdue")?.value).toBe(1); // bk-2 only (cancelled bk-3 with past due date excluded!)
    expect(kpi("cancelRate")?.value).toBe("33.3%"); // 1 / 3
    expect(kpi("conv")?.value).toBe("50.0%"); // 1 / 2 net

    // Cancellation Reason, Model, and Executive matrices
    const reasonM = detail.matrices.find((m) => m.id === "booking-cancel-reason");
    const modelM = detail.matrices.find((m) => m.id === "booking-cancel-model");
    const execM = detail.matrices.find((m) => m.id === "booking-cancel-exec");
    expect(reasonM?.rows).toHaveLength(1);
    expect(reasonM?.rows[0]?.label).toBe("Loan rejected");
    expect(modelM?.rows[0]?.label).toBe("ACTIVA 125");
    expect(execM?.rows[0]?.label).toBe("Priya S");

    // Clickable drill-down filter checks
    const grossRecs = filterDrilldownRecords(detail.records, kpi("gross")?.filterTag ?? null, "");
    const netRecs = filterDrilldownRecords(detail.records, kpi("net")?.filterTag ?? null, "");
    const cancelRecs = filterDrilldownRecords(
      detail.records,
      kpi("cancelled")?.filterTag ?? null,
      "",
    );
    const overdueRecs = filterDrilldownRecords(
      detail.records,
      kpi("overdue")?.filterTag ?? null,
      "",
    );
    expect(grossRecs).toHaveLength(3);
    expect(netRecs.map((r) => r.id).sort()).toEqual(["bk-1", "bk-2"]);
    expect(cancelRecs.map((r) => r.id)).toEqual(["bk-3"]);
    expect(overdueRecs.map((r) => r.id)).toEqual(["bk-2"]);
  });

  it("computes Current Pending Booking Ageing – All Dates including older pre-range pending bookings while keeping main KPI date-filtered", () => {
    const ds = makeDataset();
    // Add an older pending booking from Oct 2026 (41 days old relative to 2026-12-11)
    ds.bookings.push({
      id: "bk-old",
      number: "BK-OLD",
      booking_date: "2026-10-31",
      expected_delivery_date: "2026-11-10",
      customer_id: "cust-old",
      customer_name: "Murugan",
      customer_phone: "9999900099",
      lead_id: null,
      dealer_id: "d1",
      location_id: "b2",
      vehicle_variant_id: "v1",
      colour_id: "c1",
      vehicle_unit_id: null,
      status: "confirmed",
      booked_by_employee_id: "e2",
    });

    // Global date filter is December 2026 only
    const detail = buildStageDrilldown("booking", ds, filters);
    // Date-filtered main KPIs remain unchanged (3 Gross, 1 Cancelled, 2 Net)
    expect(detail.kpis.find((k) => k.key === "gross")?.value).toBe(3);
    expect(detail.kpis.find((k) => k.key === "net")?.value).toBe(2);

    // All-Date Pending Booking Ageing includes BOTH bk-2 (7d -> 2-7d) AND bk-old (41d -> 31+d), excluding allocated bk-1 and cancelled bk-3!
    const ageingBuckets = detail.matrices.find((m) => m.id === "booking-ageing-buckets");
    expect(ageingBuckets?.title).toBe("Current Pending Booking Ageing – All Dates");
    const bucket2To7 = ageingBuckets?.rows.find((r) => r.key === "ageing-bucket::2-7d");
    const bucket31Plus = ageingBuckets?.rows.find((r) => r.key === "ageing-bucket::31+d");
    expect(bucket2To7?.count).toBe(1);
    expect(bucket31Plus?.count).toBe(1);
    expect(bucket31Plus?.tone).toBe("bad");

    // Model-wise, Branch-wise, and Executive-wise ageing pivot tables exist
    const modelPivot = detail.pivotTables?.find((p) => p.id === "booking-ageing-model");
    const branchPivot = detail.pivotTables?.find((p) => p.id === "booking-ageing-branch");
    const execPivot = detail.pivotTables?.find((p) => p.id === "booking-ageing-exec");
    expect(modelPivot).toBeDefined();
    expect(branchPivot).toBeDefined();
    expect(execPivot).toBeDefined();

    // Oldest pending = 41d, Average = (7 + 41) / 2 = 24.0d
    expect(modelPivot?.summaryStats?.find((s) => s.label === "Oldest Pending")?.value).toBe("41d");
    expect(modelPivot?.summaryStats?.find((s) => s.label === "Avg Pending Age")?.value).toBe(
      "24.0d",
    );

    // Clicking 31+d filters the extraRecordSets.pendingAgeing set cleanly to bk-old
    const pendingSet = detail.extraRecordSets?.pendingAgeing;
    expect(pendingSet?.records).toHaveLength(2);
    const over30Recs = filterDrilldownRecords(
      pendingSet?.records ?? [],
      bucket31Plus?.filterTag ?? null,
      "",
    );
    expect(over30Recs).toHaveLength(1);
    expect(over30Recs[0].cells.customer).toBe("Murugan");
    expect(over30Recs[0].cells.age).toBe("41d");
  });

  it("computes Allocation Fitting Analysis with chassis matching, deduplication, and explicit unknown status handling", () => {
    const ds = makeDataset();
    // Add: al-2 -> u1 (Full Fitting), al-3 -> chassis fallback to u2 ("No Fitting"), al-4 -> u3 (null -> "Unknown / Not Set")
    ds.allocations.push(
      {
        id: "al-2",
        number: "AL-002",
        allocation_date: "2026-12-08",
        booking_id: "bk-2",
        vehicle_unit_id: "u1",
        customer_id: "cust-2",
        customer_name: "Ravi",
        customer_phone: "9999900001",
        dealer_id: "d1",
        location_id: "b1",
        vehicle_model_id: "m1",
        vehicle_variant_id: "v1",
        colour_id: "c1",
        frame_number: "ME4FRAME001",
        engine_number: "ENG001",
        status: "allocated",
        booked_by_employee_id: "e1",
      },
      {
        id: "al-3",
        number: "AL-003",
        allocation_date: "2026-12-09",
        booking_id: null,
        vehicle_unit_id: null, // tests chassis fallback to u2 ("No Fitting")
        customer_id: "cust-6",
        customer_name: "Lakshmi",
        customer_phone: "9999900006",
        dealer_id: "d1",
        location_id: "b1",
        vehicle_model_id: "m2",
        vehicle_variant_id: "v2",
        colour_id: "c2",
        frame_number: "ME4FRAME002",
        engine_number: "ENG002",
        status: "allocated",
        booked_by_employee_id: "e1",
      },
      {
        id: "al-4",
        number: "AL-004",
        allocation_date: "2026-12-10",
        booking_id: null,
        vehicle_unit_id: "u3", // fitting_status is null -> "Unknown / Not Set" (never Full Fitted!)
        customer_id: "cust-7",
        customer_name: "Prakash",
        customer_phone: "9999900007",
        dealer_id: "d1",
        location_id: "b1",
        vehicle_model_id: "m1",
        vehicle_variant_id: "v1",
        colour_id: "c1",
        frame_number: "ME4FRAME003",
        engine_number: "ENG003",
        status: "allocated",
        booked_by_employee_id: "e1",
      },
    );

    const detail = buildStageDrilldown("allocation", ds, filters);
    const kpi = (key: string) => detail.kpis.find((k) => k.key === key);
    // 4 unique allocated vehicles: al-1 (u4 Full Fitting), al-2 (u1 Full Fitting), al-3 (u2 No Fitting), al-4 (u3 Unknown)
    expect(kpi("totalAllocated")?.value).toBe(4);
    expect(kpi("allocFullFitted")?.value).toBe(2);
    expect(kpi("allocNotFullFitted")?.value).toBe(2);
    expect(kpi("fittingPct")?.value).toBe("50.0%");

    // Verify all 4 comparison matrices exist
    expect(detail.pivotTables?.map((p) => p.id)).toEqual([
      "alloc-fit-model",
      "alloc-fit-variant",
      "alloc-fit-colour",
      "alloc-fit-branch",
    ]);

    // Verify explicit status handling and pending fitting days
    const al3Rec = detail.records.find((r) => r.id === "al-3");
    expect(al3Rec?.cells.fittingStatus).toBe("No Fitting");
    expect(al3Rec?.cells.pendingFitDays).toBe("2d");
    const al4Rec = detail.records.find((r) => r.id === "al-4");
    expect(al4Rec?.cells.fittingStatus).toBe("Unknown / Not Set");
    expect(al4Rec?.cells.pendingFitDays).toBe("1d");
    const al2Rec = detail.records.find((r) => r.id === "al-2");
    expect(al2Rec?.cells.bookingNo).toBe("BK-002");
    expect(al2Rec?.cells.fittingStatus).toBe("Full Fitting");
  });

  it("reconciles Stock Flow Full Fitting 2x2 matrix and prioritizes Allocated Not Fitted vehicles", () => {
    const ds = makeDataset();
    // Physical stock in dataset: u1 (available, Full Fitting), u2 (allocated, null -> Not Full Fitted)
    const detail = buildStageDrilldown("full_fit", ds, filters);
    const kpi = (key: string) => detail.kpis.find((k) => k.key === key);

    expect(kpi("totalPhysical")?.value).toBe(2);
    expect(kpi("totalFullFitted")?.value).toBe(1);
    expect(kpi("totalNotFitted")?.value).toBe(1);
    expect(kpi("overallPct")?.value).toBe("50.0%");
    expect(kpi("ffAlloc")?.value).toBe(0);
    expect(kpi("ffUnalloc")?.value).toBe(1);
    expect(kpi("nfAlloc")?.value).toBe(1);
    expect(kpi("nfUnalloc")?.value).toBe(0);

    // 2x2 Fitting vs Allocation Matrix reconciliation
    const matrix = detail.pivotTables?.find((p) => p.id === "ff-vs-alloc-matrix");
    expect(matrix).toBeDefined();
    expect(matrix?.rows[2]?.cells.map((c) => c.value)).toEqual([1, 1, 2]); // Allocated=1, Unallocated=1, Total=2

    // Priority Queue has u2 as Allocated Not Fitted
    expect(detail.prioritySection?.records).toHaveLength(1);
    expect(detail.prioritySection?.records[0]?.cells.allocState).toBe("Allocated");
    expect(detail.prioritySection?.tabs.map((t) => [t.id, t.count])).toEqual([
      ["all", 1],
      ["allocated", 1],
      ["unallocated", 0],
    ]);
  });

  it("keeps Future Stock strictly independent of global date range and executive filter, with arrival buckets", () => {
    const ds = makeDataset();
    // Base futurePlans: fp-1 (2026-12-20 -> 9d -> within_8_15, qty 6), fp-2 (2027-01-10 -> 30d -> within_16_30, qty 4)
    // Add overdue, within_7, after_30, and no_date loads to exercise every single arrival bucket
    ds.futurePlans.push(
      {
        id: "fp-overdue",
        planId: "lp-3",
        loadRef: "LP-2026-000",
        status: "approved",
        dealerId: "d1",
        plannedDate: "2026-12-05", // -6d -> overdue
        modelId: "m1",
        variantId: "v1",
        colourId: "c1",
        modelName: "ACTIVA 125",
        variantName: "ACTIVA 125 DISC",
        colourName: "P BLACK",
        quantity: 3,
      },
      {
        id: "fp-within7",
        planId: "lp-5",
        loadRef: "LP-2026-005",
        status: "approved",
        dealerId: "d1",
        plannedDate: "2026-12-15", // +4d -> within_7
        modelId: "m1",
        variantId: "v1",
        colourId: "c1",
        modelName: "ACTIVA 125",
        variantName: "ACTIVA 125 DISC",
        colourName: "P BLACK",
        quantity: 5,
      },
      {
        id: "fp-after30",
        planId: "lp-6",
        loadRef: "LP-2026-006",
        status: "draft",
        dealerId: "d1",
        plannedDate: "2027-01-25", // +45d -> after_30
        modelId: "m2",
        variantId: "v2",
        colourId: "c2",
        modelName: "SP 125",
        variantName: "SP 125 DRUM",
        colourName: "MAT AXIS GRAY",
        quantity: 1,
      },
      {
        id: "fp-nodate",
        planId: "lp-4",
        loadRef: "LP-2026-004",
        status: "draft",
        dealerId: "d1",
        plannedDate: null, // no_date
        modelId: "m2",
        variantId: "v2",
        colourId: "c2",
        modelName: "SP 125",
        variantName: "SP 125 DRUM",
        colourName: "MAT AXIS GRAY",
        quantity: 2,
      },
    );

    const historicalFilters: FlowFilters = {
      preset: "range",
      from: "2026-10-01",
      to: "2026-10-31",
      executiveId: "e1", // must NOT filter Future Stock!
    };

    const ovThisMonth = computeFlowOverview(ds, filters);
    const ovHistorical = computeFlowOverview(ds, historicalFilters);
    // Future Stock total (6 + 4 + 3 + 5 + 1 + 2 = 21) is identical across date ranges and executive filter
    expect(ovThisMonth.stages.future_stock.count).toBe(21);
    expect(ovHistorical.stages.future_stock.count).toBe(21);
    expect(ovHistorical.stages.future_stock.subtitle).toBe(
      "Upcoming Supply · Independent of Date Filter",
    );

    const detail = buildStageDrilldown("future_stock", ds, historicalFilters);
    const kpi = (key: string) => detail.kpis.find((k) => k.key === key);
    expect(kpi("total")?.value).toBe(21);
    expect(kpi("confirmed")?.value).toBe(14); // 6 + 3 + 5
    expect(kpi("pending")?.value).toBe(7); // 4 + 1 + 2
    expect(kpi("overdue")?.value).toBe(3); // 2026-12-05
    expect(kpi("within7")?.value).toBe(5); // 2026-12-15
    expect(kpi("within8_15")?.value).toBe(6); // 2026-12-20
    expect(kpi("within16_30")?.value).toBe(4); // 2027-01-10
    expect(kpi("after30")?.value).toBe(1); // 2027-01-25
    expect(kpi("noDate")?.value).toBe(2); // null

    // Responds to product filter (modelName)
    const filteredModel = buildStageDrilldown("future_stock", ds, {
      ...historicalFilters,
      modelName: "ACTIVA 125",
    });
    expect(filteredModel.totalCount).toBe(12); // 4 + 3 + 5
  });
});
