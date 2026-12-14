import { useMemo } from "react";
import { TextField, SelectField, TextArea } from "@/components/app/FormFields";
import { DealerBranchSelect } from "@/components/app/DealerBranchFields";
import { SalesEmployeeSelect, useSalesEmployees, filterSalesEmployees } from "@/components/app/SalesEmployeeField";

import { VehicleCascadeSelect, useVehicleCatalog } from "@/components/app/VehicleFields";
import { ymd } from "@/lib/dashboard";

/** "Converted" is set automatically on invoicing, so it is not selectable. */
export const BOOKING_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  confirmed: "Confirmed",
  converted: "Converted",
  cancelled: "Cancelled",
};

/** Selectable statuses, plus the record's current status when it is an automatic one. */
export function bookingStatusOptions(current?: string | null) {
  if (current && !BOOKING_STATUS.some((o) => o.value === current)) {
    return [...BOOKING_STATUS, { value: current, label: BOOKING_STATUS_LABEL[current] ?? current }];
  }
  return BOOKING_STATUS;
}

export const BOOKING_STATUS = [
  { value: "draft", label: "Draft" },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
];

/** Every view that must refresh when a booking is created or updated. */
export const BOOKING_QUERY_KEYS = [
  ["sales_bookings"],
  ["sales_bookings_ids"],
  ["bookings-for-unit"],
  ["allocatable-bookings"],
  ["sales_allocations"],
  ["dashboard-counts"],
];


export type BookingState = Record<string, unknown>;

const today = () => ymd(new Date());
const asStr = (v: unknown, d = ""): string => (v == null ? d : String(v));

/** Shared initial form state for both the Bookings page and the unit dialog. */
export function bookingFormInitial(
  record?: Record<string, unknown> | null,
  fallback?: { dealer_id?: string | null; location_id?: string | null; vehicle_variant_id?: string | null; colour_id?: string | null },
): BookingState {
  return {
    number: asStr(record?.number),
    booking_date: asStr(record?.booking_date, today()),
    expected_delivery_date: asStr(record?.expected_delivery_date),
    customer_name: asStr(record?.customer_name),
    customer_phone: asStr(record?.customer_phone),
    customer_id: asStr(record?.customer_id),
    lead_id: asStr(record?.lead_id),
    dealer_id: asStr(record?.dealer_id ?? fallback?.dealer_id),
    location_id: asStr(record?.location_id ?? fallback?.location_id),
    status: asStr(record?.status, "draft"),
    notes: asStr(record?.notes),
    booked_by: asStr(record?.booked_by),
    booked_by_employee_id: asStr(record?.booked_by_employee_id),
    vehicle_variant_id: asStr(record?.vehicle_variant_id ?? fallback?.vehicle_variant_id),
    colour_id: asStr(record?.colour_id ?? fallback?.colour_id),
    // UI-only cascade helpers, stripped before saving
    category_id: "",
    vehicle_model_id: "",
    colour_group_id: "",
  };
}

/** Shared DB payload — drops the UI-only cascade helpers and normalises empties to null. */
export function bookingPayload(s: BookingState, lockStatus = false): Record<string, unknown> {
  const nn = (k: string) => (asStr(s[k]).trim() ? asStr(s[k]) : null);
  return {
    number: nn("number"),
    booking_date: asStr(s.booking_date, today()),
    expected_delivery_date: nn("expected_delivery_date"),
    customer_name: asStr(s.customer_name).trim(),
    customer_phone: nn("customer_phone"),
    customer_id: nn("customer_id"),
    lead_id: nn("lead_id"),
    dealer_id: nn("dealer_id"),
    location_id: nn("location_id"),
    // When status editing is locked (executives), keep whatever status the
    // record already has — only new bookings default to draft.
    status: lockStatus ? asStr(s.status, "draft") || "draft" : asStr(s.status, "draft"),
    notes: nn("notes"),
    booked_by: nn("booked_by"),
    booked_by_employee_id: nn("booked_by_employee_id"),
    vehicle_variant_id: nn("vehicle_variant_id"),
    colour_id: nn("colour_id"),
  };
}

/**
 * The single booking field set used by the Bookings page (CrudPage form) and
 * the "Book customer" dialog on a vehicle unit.
 */
export function BookingFormFields({
  workspaceId,
  s,
  set,
  lockVehicle = false,
  lockStatus = false,
}: {
  workspaceId: string | undefined;
  s: BookingState;
  set: (patch: BookingState) => void;
  /** Unit page: the vehicle comes from the unit and is shown read-only. */
  lockVehicle?: boolean;
  /** Executives may only create Draft bookings. */
  lockStatus?: boolean;
}) {
  const { data: salesEmployees = [] } = useSalesEmployees(workspaceId);
  const { models, variants, colours } = useVehicleCatalog(workspaceId);

  const variantId = asStr(s.vehicle_variant_id);
  const colourId = asStr(s.colour_id);

  // Derive the cascade parents from the saved variant / colour when not set yet.
  const derived = useMemo(() => {
    const variant = variants.find((v) => v.id === variantId);
    const model = variant ? models.find((m) => m.id === variant.vehicle_model_id) : undefined;
    const colour = colours.find((c) => c.id === colourId);
    return {
      category_id: asStr(s.category_id) || model?.category_id || "",
      vehicle_model_id: asStr(s.vehicle_model_id) || model?.id || "",
      colour_group_id: asStr(s.colour_group_id) || colour?.colour_group_id || "",
      variantLabel: variant?.name ?? null,
      modelLabel: model?.name ?? null,
      colourLabel: colour?.name ?? null,
    };
  }, [variants, models, colours, variantId, colourId, s.category_id, s.vehicle_model_id, s.colour_group_id]);

  return (
    <>
      {lockStatus ? (
        <SelectField
          label="Booking status"
          value={asStr(s.status, "draft") || "draft"}
          onChange={() => {}}
          options={bookingStatusOptions(asStr(s.status) || "draft")}
          allowEmpty={false}
          disabled
        />
      ) : (
        <SelectField label="Booking status" value={asStr(s.status)} onChange={(v) => set({ status: v })} options={bookingStatusOptions(asStr(s.status))} allowEmpty={false} />
      )}
      <TextField label="Customer name" value={asStr(s.customer_name)} onChange={(v) => set({ customer_name: v })} required />
      <TextField label="Phone" value={asStr(s.customer_phone)} onChange={(v) => set({ customer_phone: v })} />
      <TextField label="Booking date" type="date" value={asStr(s.booking_date)} onChange={(v) => set({ booking_date: v })} required />
      <TextField label="Expected delivery date" type="date" value={asStr(s.expected_delivery_date)} onChange={(v) => set({ expected_delivery_date: v })} />
      <TextField label="Booking number" value={asStr(s.number)} onChange={(v) => set({ number: v })} />
      <DealerBranchSelect
        noEmpty
        workspaceId={workspaceId}
        dealerId={asStr(s.dealer_id) || null}
        branchId={asStr(s.location_id) || null}
        onChange={(v) => {
          const dealer_id = v.dealer_id ?? "";
          const location_id = v.location_id ?? "";
          const current = asStr(s.booked_by_employee_id);
          const stillValid =
            !current ||
            filterSalesEmployees(salesEmployees, dealer_id || null, location_id || null).some((e) => e.id === current);
          set({
            dealer_id,
            location_id,
            ...(stillValid ? {} : { booked_by_employee_id: "", booked_by: "" }),
          });
        }}
      />
      <SalesEmployeeSelect
        required
        label="Sales executive"
        workspaceId={workspaceId}
        dealerId={asStr(s.dealer_id) || null}
        branchId={asStr(s.location_id) || null}
        value={asStr(s.booked_by_employee_id)}
        onChange={(id) =>
          set({
            booked_by_employee_id: id,
            booked_by: salesEmployees.find((e) => e.id === id)?.name ?? "",
          })
        }
      />
      
      {lockVehicle ? (
        <div className="sm:col-span-2 rounded-lg border border-glass-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Vehicle from this unit: {derived.modelLabel ?? "—"} · {derived.variantLabel ?? "—"} · {derived.colourLabel ?? "—"}
        </div>
      ) : (
        <VehicleCascadeSelect
          restrictToProducts
          workspaceId={workspaceId}
          categoryId={derived.category_id || null}
          vehicleModelId={derived.vehicle_model_id || null}
          vehicleVariantId={variantId || null}
          colourGroupId={derived.colour_group_id || null}
          colourId={colourId || null}
          onChange={(v) =>
            set({
              category_id: v.category_id ?? "",
              vehicle_model_id: v.vehicle_model_id ?? "",
              vehicle_variant_id: v.vehicle_variant_id ?? "",
              colour_group_id: v.colour_group_id ?? "",
              colour_id: v.colour_id ?? "",
            })
          }
        />
      )}
      <div className="sm:col-span-2">
        <TextArea label="Notes" value={asStr(s.notes)} onChange={(v) => set({ notes: v })} />
      </div>
    </>
  );
}
