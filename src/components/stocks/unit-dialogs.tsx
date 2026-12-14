import { ymd } from "@/lib/dashboard";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DEFAULT_REGISTRATION_STATUS, REGISTRATION_STATUS_HINT, REGISTRATION_STATUS_OPTIONS, normalizeRegistrationStatus } from "@/lib/registration-status";
import { DEFAULT_INVOICE_STATUS, INVOICE_STATUS_OPTIONS, normalizeInvoiceStatus } from "@/lib/invoice-status";
import { cancelStageRecord } from "@/lib/stage-cancel";
import { Loader2, Search } from "lucide-react";
import {
  createSalesRow,
  pagedSelect,
  unwrap,
  updateSalesRow,
  type QueryFilter,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TextField, SelectField, TextArea } from "@/components/app/FormFields";
import { DealerBranchSelect } from "@/components/app/DealerBranchFields";
import { SalesEmployeeSelect, useSalesEmployees } from "@/components/app/SalesEmployeeField";

import { useWorkspace } from "@/hooks/use-workspace";
import { isOwnScope } from "@/lib/scope";
import {
  BookingFormFields,
  bookingFormInitial,
  bookingPayload,
  BOOKING_QUERY_KEYS,
  type BookingState,
} from "@/components/sales/BookingForm";


export type UnitCtx = {
  id: string;
  workspace_id: string;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  frame_number?: string | null;
  engine_number?: string | null;
};

const BOOKING_STATUS = [
  { value: "draft", label: "Draft" },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
];

const INVOICE_STATUS = INVOICE_STATUS_OPTIONS;

const REG_STATUS = REGISTRATION_STATUS_OPTIONS;

const today = () => ymd(new Date());
const asStr = (v: unknown, d = ""): string => (v == null ? d : String(v));

/* ---------- Booking dialog ---------- */

export function BookingDialog({
  open,
  onOpenChange,
  unit,
  workspaceId,
  record,
  onCreated,
  lockVehicle = true,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  unit: UnitCtx;
  workspaceId: string;
  record?: { id?: string; [k: string]: unknown };
  /** Fired after a NEW booking is created, so the caller can offer allocation. */
  onCreated?: (bookingId: string) => void;
  /** Keep variant/colour fixed to the unit. Off when booking from a stock tile. */
  lockVehicle?: boolean;
}) {
  const qc = useQueryClient();
  const { scope: userScope } = useWorkspace();
  const draftOnly = isOwnScope(userScope);
  const [s, setS] = useState<BookingState>(() =>
    bookingFormInitial(null, {
      dealer_id: unit.dealer_id,
      location_id: unit.location_id,
      vehicle_variant_id: unit.vehicle_variant_id,
      colour_id: unit.colour_id,
    }),
  );

  useEffect(() => {
    if (!open) return;
    setS(
      bookingFormInitial(record ?? null, {
        dealer_id: unit.dealer_id,
        location_id: unit.location_id,
        vehicle_variant_id: unit.vehicle_variant_id,
        colour_id: unit.colour_id,
      }),
    );
  }, [open, record, unit.dealer_id, unit.location_id, unit.vehicle_variant_id, unit.colour_id]);

  const set = (patch: BookingState) => setS((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: async () => {
      const base = bookingPayload(s, draftOnly);
      const payload = {
        ...base,
        workspace_id: workspaceId,
        // Bookings are variant/colour level — the real unit is tied through allocation.
        ...(lockVehicle ? { vehicle_variant_id: unit.vehicle_variant_id, colour_id: unit.colour_id } : {}),
      };
      if (record?.id) {
        unwrap(await updateSalesRow("sales_bookings", record.id, payload));
        return record.id;
      }
      const created = unwrap(await createSalesRow<{ id: string }>("sales_bookings", payload, "id"));
      return created!.id;
    },
    onSuccess: (id) => {
      toast.success(record?.id ? "Booking updated" : "Booking created");
      for (const key of BOOKING_QUERY_KEYS) qc.invalidateQueries({ queryKey: key });
      onOpenChange(false);
      if (!record?.id && id) onCreated?.(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{record?.id ? "Update booking" : "Book customer"}</DialogTitle>
          <DialogDescription>
            Bookings are model / variant / colour level. {unit.frame_number
              ? `This unit (${unit.frame_number}) is reserved later through allocation.`
              : "A real unit is reserved later through allocation."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!String(s.customer_name ?? "").trim()) {
              toast.error("Customer name required");
              return;
            }
            save.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <BookingFormFields workspaceId={workspaceId} s={s} set={set} lockVehicle={lockVehicle} lockStatus={draftOnly} />
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}



/* ---------- Invoice dialog ---------- */

type InvoiceRow = {
  id?: string;
  number: string | null;
  invoice_date: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  dealer_id: string | null;
  location_id: string | null;
  status: string;
  notes: string | null;
};

export function InvoiceDialog({
  open,
  onOpenChange,
  unit,
  workspaceId,
  record,
  bookingId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  unit: UnitCtx;
  workspaceId: string;
  record?: { id?: string; [k: string]: unknown };
  bookingId?: string | null;
}) {
  const qc = useQueryClient();
  const [s, setS] = useState<InvoiceRow>({
    number: "",
    invoice_date: today(),
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    dealer_id: unit.dealer_id,
    location_id: unit.location_id,
    status: DEFAULT_INVOICE_STATUS,
    notes: "",
  });

  useEffect(() => {
    if (!open) return;
    setS({
      number: asStr(record?.number),
      invoice_date: asStr(record?.invoice_date, today()),
      customer_name: asStr(record?.customer_name),
      customer_phone: asStr(record?.customer_phone),
      customer_email: asStr(record?.customer_email),
      dealer_id: (record?.dealer_id as string | null) ?? unit.dealer_id,
      location_id: (record?.location_id as string | null) ?? unit.location_id,
      status: record ? normalizeInvoiceStatus(asStr(record.status)) : DEFAULT_INVOICE_STATUS,
      notes: asStr(record?.notes),
    });
  }, [open, record, unit.dealer_id, unit.location_id]);

  const set = (patch: Partial<InvoiceRow>) => setS((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        workspace_id: workspaceId,
        vehicle_unit_id: unit.id,
        booking_id: record?.id ? undefined : (bookingId ?? null),
        number: s.number || null,
        invoice_date: s.invoice_date,
        customer_name: s.customer_name,
        customer_phone: s.customer_phone || null,
        customer_email: s.customer_email || null,
        dealer_id: s.dealer_id,
        location_id: s.location_id,
        status: s.status,
        notes: s.notes || null,
      };
      if (record?.id) {
        unwrap(await updateSalesRow("sales_invoices", record.id, payload));
        if (normalizeInvoiceStatus(s.status) === "cancelled" && normalizeInvoiceStatus(asStr(record.status)) !== "cancelled") {
          await cancelStageRecord("invoice", { id: String(record.id), status: null });
        }
      } else {
        unwrap(await createSalesRow("sales_invoices", payload));
      }
    },
    onSuccess: () => {
      toast.success(record?.id ? "Invoice updated" : "Invoice created");
      qc.invalidateQueries({ queryKey: ["invoices-for-unit"] });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{record?.id ? "Update invoice" : "New invoice"}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => { e.preventDefault(); if (!s.customer_name.trim()) return toast.error("Customer name required"); save.mutate(); }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <SelectField label="Status" value={s.status} onChange={(v) => set({ status: v })} options={INVOICE_STATUS} />
          <TextField label="Invoice number" value={s.number} onChange={(v) => set({ number: v })} />
          <TextField label="Invoice date" type="date" value={s.invoice_date} onChange={(v) => set({ invoice_date: v })} required />
          <TextField label="Customer name" value={s.customer_name} onChange={(v) => set({ customer_name: v })} required />
          <TextField label="Phone" value={s.customer_phone} onChange={(v) => set({ customer_phone: v })} />
          <TextField label="Email" type="email" value={s.customer_email} onChange={(v) => set({ customer_email: v })} />
          <DealerBranchSelect
            workspaceId={workspaceId}
            dealerId={s.dealer_id}
            branchId={s.location_id}
            onChange={(v) => set({ dealer_id: v.dealer_id, location_id: v.location_id })}
          />
          <div className="sm:col-span-2">
            <TextArea label="Remarks" value={s.notes} onChange={(v) => set({ notes: v })} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Registration dialog ---------- */

type RegRow = {
  id?: string;
  number: string | null;
  registration_date: string;
  customer_name: string;
  dealer_id: string | null;
  location_id: string | null;
  chassis_no: string | null;
  engine_no: string | null;
  permanent_reg_no: string | null;
  rto_office: string | null;
  status: string;
  notes: string | null;
};

export function RegistrationDialog({
  open,
  onOpenChange,
  unit,
  workspaceId,
  record,
  invoiceId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  unit: UnitCtx;
  workspaceId: string;
  record?: { id?: string; [k: string]: unknown };
  invoiceId?: string | null;
}) {
  const qc = useQueryClient();
  const [s, setS] = useState<RegRow>({
    number: "", registration_date: today(), customer_name: "",
    dealer_id: unit.dealer_id, location_id: unit.location_id,
    chassis_no: unit.frame_number ?? "", engine_no: unit.engine_number ?? "",
    permanent_reg_no: "", rto_office: "",
    status: DEFAULT_REGISTRATION_STATUS, notes: "",
  });

  useEffect(() => {
    if (!open) return;
    setS({
      number: asStr(record?.number),
      registration_date: asStr(record?.registration_date, today()),
      customer_name: asStr(record?.customer_name),
      dealer_id: (record?.dealer_id as string | null) ?? unit.dealer_id,
      location_id: (record?.location_id as string | null) ?? unit.location_id,
      chassis_no: record?.chassis_no == null ? (unit.frame_number ?? "") : asStr(record.chassis_no),
      engine_no: record?.engine_no == null ? (unit.engine_number ?? "") : asStr(record.engine_no),
      permanent_reg_no: asStr(record?.permanent_reg_no),
      rto_office: asStr(record?.rto_office),
      status: normalizeRegistrationStatus(asStr(record?.status)),
      notes: asStr(record?.notes),
    });
  }, [open, record, unit.dealer_id, unit.location_id, unit.frame_number, unit.engine_number]);

  const set = (patch: Partial<RegRow>) => setS((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        workspace_id: workspaceId,
        vehicle_unit_id: unit.id,
        invoice_id: record?.id ? undefined : (invoiceId ?? null),
        number: s.number || null,
        registration_date: s.registration_date,
        customer_name: s.customer_name,
        dealer_id: s.dealer_id,
        location_id: s.location_id,
        chassis_no: s.chassis_no || null,
        engine_no: s.engine_no || null,
        permanent_reg_no: s.permanent_reg_no || null,
        rto_office: s.rto_office || null,
        status: s.status,
        notes: s.notes || null,
      };
      if (record?.id) {
        unwrap(await updateSalesRow("sales_registrations", record.id, payload));
      } else {
        unwrap(await createSalesRow("sales_registrations", payload));
      }
    },
    onSuccess: () => {
      toast.success(record?.id ? "Registration updated" : "Registration created");
      qc.invalidateQueries({ queryKey: ["registrations-for-unit"] });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{record?.id ? "Update registration" : "New registration"}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => { e.preventDefault(); if (!s.customer_name.trim()) return toast.error("Customer name required"); save.mutate(); }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <SelectField label="Status" value={s.status} onChange={(v) => set({ status: v })} options={REG_STATUS} />
          <p className="sm:col-span-2 -mt-1 text-xs text-muted-foreground">{REGISTRATION_STATUS_HINT}</p>
          <TextField label="Reference number" value={s.number} onChange={(v) => set({ number: v })} />
          <TextField label="Registration date" type="date" value={s.registration_date} onChange={(v) => set({ registration_date: v })} required />
          <TextField label="Customer name" value={s.customer_name} onChange={(v) => set({ customer_name: v })} required />
          <DealerBranchSelect
            workspaceId={workspaceId}
            dealerId={s.dealer_id}
            branchId={s.location_id}
            onChange={(v) => set({ dealer_id: v.dealer_id, location_id: v.location_id })}
          />
          <TextField label="Frame number" value={s.chassis_no} onChange={(v) => set({ chassis_no: v })} />
          <TextField label="Engine number" value={s.engine_no} onChange={(v) => set({ engine_no: v })} />
          <TextField label="Permanent reg no" value={s.permanent_reg_no} onChange={(v) => set({ permanent_reg_no: v })} />
          <TextField label="RTO office" value={s.rto_office} onChange={(v) => set({ rto_office: v })} />
          <div className="sm:col-span-2">
            <TextArea label="Notes" value={s.notes} onChange={(v) => set({ notes: v })} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Booking transfer dialog ---------- */

type UnitOption = {
  id: string;
  frame_number: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  vehicle_variant_id: string | null;
};

export function BookingTransferDialog({
  open,
  onOpenChange,
  bookingId,
  workspaceId,
  currentUnit,
  onTransferred,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  bookingId: string;
  workspaceId: string;
  currentUnit: UnitCtx;
  onTransferred?: (newUnitId: string) => void;
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [targetId, setTargetId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");

  useEffect(() => { if (!open) { setQ(""); setTargetId(null); setNotes(""); } }, [open]);

  // NOTE: the API caps a response at 1000 rows — page through with pagedSelect.
  const units = useQuery({
    queryKey: ["unit-picker", workspaceId, currentUnit.vehicle_variant_id],
    enabled: open && !!workspaceId,
    queryFn: async () => {
      const filters: QueryFilter[] = [
        { op: "eq", column: "workspace_id", value: workspaceId },
        { op: "neq", column: "id", value: currentUnit.id },
      ];
      if (currentUnit.vehicle_variant_id) {
        filters.push({ op: "eq", column: "vehicle_variant_id", value: currentUnit.vehicle_variant_id });
      }
      return unwrap(
        await pagedSelect<UnitOption>({
          table: "vehicle_units",
          columns: "id, frame_number, model_name, model_variant, colour_name, vehicle_status, vehicle_variant_id",
          filters,
          orderBy: [
            { column: "frame_number", ascending: true },
            { column: "id", ascending: true },
          ],
          label: "unit-picker",
        }),
      );
    },
  });


  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = units.data ?? [];
    if (!term) return list;
    return list.filter((u) =>
      [u.frame_number, u.model_name, u.model_variant, u.colour_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [q, units.data]);

  const transfer = useMutation({
    mutationFn: async () => {
      if (!targetId) throw new Error("Select a target unit");
      const patch: { vehicle_unit_id: string; notes?: string } = { vehicle_unit_id: targetId };
      if (notes.trim()) patch.notes = notes.trim();
      unwrap(await updateSalesRow("sales_bookings", bookingId, patch));
      return targetId;
    },
    onSuccess: (newId) => {
      toast.success("Booking transferred");
      qc.invalidateQueries({ queryKey: ["bookings-for-unit"] });
      onTransferred?.(newId);
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Transfer booking to another unit</DialogTitle>
          <DialogDescription>
            Current unit: <span className="font-mono">{currentUnit.frame_number ?? currentUnit.id.slice(0, 8)}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search frame / model / colour…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
          </div>
          <div className="max-h-72 overflow-y-auto rounded-md border border-border/60 divide-y divide-border/60">
            {units.isLoading ? (
              <div className="p-4 text-sm text-muted-foreground flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading units…
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-4 text-sm text-muted-foreground">No matching units.</div>
            ) : (
              filtered.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setTargetId(u.id)}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-muted/40 ${targetId === u.id ? "bg-primary/10" : ""}`}
                >
                  <div className="font-mono text-xs">{u.frame_number ?? u.id.slice(0, 8)}</div>
                  <div className="text-xs text-muted-foreground">
                    {[u.model_name, u.model_variant, u.colour_name].filter(Boolean).join(" · ")}
                    {u.vehicle_status ? ` · ${u.vehicle_status}` : ""}
                  </div>
                </button>
              ))
            )}
          </div>
          <div>
            <Label className="mb-1.5 block">Reason / notes (optional)</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why transfer?" />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" onClick={() => transfer.mutate()} disabled={!targetId || transfer.isPending}>
            {transfer.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Transfer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Placeholder dialog (extra fitting / free service) ---------- */

export function PlaceholderDialog({
  open,
  onOpenChange,
  title,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
}) {
  const [s, setS] = useState({ description: "", date: today(), notes: "" });
  useEffect(() => { if (!open) setS({ description: "", date: today(), notes: "" }); }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Preview only — persistence coming soon.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <TextField label="Description" value={s.description} onChange={(v) => setS({ ...s, description: v })} />
          </div>
          <TextField label="Date" type="date" value={s.date} onChange={(v) => setS({ ...s, date: v })} />
          <div className="sm:col-span-2">
            <TextArea label="Notes" value={s.notes} onChange={(v) => setS({ ...s, notes: v })} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
          <Button type="button" disabled title="Coming soon">Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
