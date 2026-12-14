import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { createSalesRow, executeQuery, selectMany, unwrap } from "@/services/database";
import { Button } from "@/components/ui/button";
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
import { BillingCustomerNotice, syncCustomerRecord } from "@/components/sales/BillingCustomerFields";
import { stampUnitSaleBranch } from "@/lib/sales-branch";

import { DEFAULT_INVOICE_STATUS, INVOICE_STATUS_OPTIONS, closeUpstreamForInvoice } from "@/lib/invoice-status";
import { ymd } from "@/lib/dashboard";

const STATUS = INVOICE_STATUS_OPTIONS;

export interface BookingForInvoice {
  id: string;
  workspace_id: string;
  number: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  customer_id?: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_unit_id: string | null;
  booked_by_employee_id?: string | null;
  notes: string | null;
  status: string;
}

type State = {
  number: string;
  invoice_date: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  customer_id: string;
  dealer_id: string;
  location_id: string;
  status: string;
  notes: string;
};

export function ConvertBookingToInvoiceDialog({
  open,
  onOpenChange,
  booking,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  booking: BookingForInvoice | null;
}) {
  const qc = useQueryClient();
  const [s, setS] = useState<State>({
    number: "",
    invoice_date: ymd(new Date()),
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    customer_id: "",
    dealer_id: "",
    location_id: "",
    status: DEFAULT_INVOICE_STATUS,
    notes: "",
  });
  const [confirmedDup, setConfirmedDup] = useState(false);
  const [syncRecord, setSyncRecord] = useState(false);

  const existing = useQuery({
    enabled: open && !!booking?.id,
    queryKey: ["booking-existing-invoices", booking?.id],
    queryFn: async () => {
      if (!booking) return [] as Array<{ id: string; number: string | null; invoice_date: string; status: string }>;
      return unwrap(
        await selectMany<{ id: string; number: string | null; invoice_date: string; status: string }>({
          table: "sales_invoices",
          columns: "id, number, invoice_date, status",
          filters: [
            { op: "eq", column: "workspace_id", value: booking.workspace_id },
            { op: "eq", column: "booking_id", value: booking.id },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          orderBy: { column: "invoice_date", ascending: false },
          limit: 10,
        }),
      );
    },
  });
  const duplicates = existing.data ?? [];
  const hasDuplicate = duplicates.length > 0;

  const noUnit = !booking?.vehicle_unit_id;

  const unitInvoices = useQuery({
    enabled: open && !!booking?.vehicle_unit_id,
    queryKey: ["unit-existing-invoices", booking?.vehicle_unit_id],
    queryFn: async () =>
      unwrap(
        await selectMany<{ id: string; number: string | null; invoice_date: string; status: string }>({
          table: "sales_invoices",
          columns: "id, number, invoice_date, status",
          filters: [
            { op: "eq", column: "workspace_id", value: booking!.workspace_id },
            { op: "eq", column: "vehicle_unit_id", value: booking!.vehicle_unit_id },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          limit: 10,
        }),
      ),
  });
  const unitConflicts = unitInvoices.data ?? [];
  const hasUnitConflict = unitConflicts.length > 0;
  const blocked = noUnit || hasUnitConflict;

  useEffect(() => {
    if (open && booking) {
      setS({
        number: "",
        invoice_date: ymd(new Date()),
        customer_name: booking.customer_name ?? "",
        customer_phone: booking.customer_phone ?? "",
        customer_email: booking.customer_email ?? "",
        customer_id: booking.customer_id ?? "",
        dealer_id: booking.dealer_id ?? "",
        location_id: booking.location_id ?? "",
        status: DEFAULT_INVOICE_STATUS,
        notes: booking.notes ?? "",
      });
      setConfirmedDup(false);
      setSyncRecord(false);
    }
  }, [open, booking]);

  const set = (patch: Partial<State>) => setS((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: async () => {
      if (!booking) throw new Error("No booking");
      if (!booking.vehicle_unit_id) throw new Error("No vehicle unit linked — allocate a unit before invoicing.");
      if (!s.customer_name.trim()) throw new Error("Customer name required");
      {
        const conflict = unwrap(
          await selectMany<{ id: string; number: string | null }>({
            table: "sales_invoices",
            columns: "id, number",
            filters: [
              { op: "eq", column: "workspace_id", value: booking.workspace_id },
              { op: "eq", column: "vehicle_unit_id", value: booking.vehicle_unit_id },
              { op: "neq", column: "status", value: "cancelled" },
            ],
            limit: 1,
          }),
        );
        if (conflict.length > 0) {
          throw new Error("This vehicle unit is already invoiced. One unit can have only one active invoice.");
        }
      }
      if (hasDuplicate && !confirmedDup) throw new Error("Invoice already exists for this booking. Confirm to create another.");
      const payload = {
        workspace_id: booking.workspace_id,
        number: s.number.trim() || null,
        invoice_date: s.invoice_date,
        booking_id: booking.id,
        customer_name: s.customer_name.trim(),
        customer_phone: s.customer_phone.trim() || null,
        customer_email: s.customer_email.trim() || null,
        customer_id: s.customer_id || null,
        dealer_id: s.dealer_id || null,
        location_id: s.location_id || null,
        vehicle_unit_id: booking.vehicle_unit_id || null,
        booked_by_employee_id: booking.booked_by_employee_id ?? null,
        status: s.status,
        notes: s.notes.trim() || null,
      };
      const inserted = unwrap(await createSalesRow<{ id: string }>("sales_invoices", payload, "id"));
      unwrap(
        await executeQuery((db) =>
          closeUpstreamForInvoice(db, {
            workspaceId: booking.workspace_id,
            unitId: booking.vehicle_unit_id,
            invoiceId: inserted?.id ?? null,
            bookingId: booking.id,
            invoiceDate: s.invoice_date,
          }),
        ),
      );
      if (syncRecord && s.customer_id) {
        await syncCustomerRecord(null, {
          workspaceId: booking.workspace_id,
          customerId: s.customer_id,
          name: s.customer_name,
          phone: s.customer_phone,
        });
      }
      unwrap(
        await executeQuery((db) =>
          stampUnitSaleBranch(db, {
            unitId: booking.vehicle_unit_id || null,
            dealerId: s.dealer_id || null,
            invoiceBranchId: s.location_id || null,
            employeeId: booking.booked_by_employee_id ?? null,
          }),
        ),
      );
      // booking + lead are closed by closeUpstreamForInvoice above.
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_invoices"] });
      qc.invalidateQueries({ queryKey: ["sales_bookings"] });
      toast.success("Invoice created from booking");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Convert booking to invoice</DialogTitle>
          <DialogDescription>Prefilled from the booking. Edit any field before saving.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {noUnit && (
            <div className="sm:col-span-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
              <div className="font-medium text-destructive">
                No vehicle unit linked — allocate a unit before invoicing. Frame and engine numbers cannot be recorded.
              </div>
            </div>
          )}
          {hasUnitConflict && (
            <div className="sm:col-span-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                <div className="flex-1 space-y-1">
                  <div className="font-medium text-destructive">This vehicle unit is already invoiced. One unit can have only one active invoice.</div>
                  <ul className="text-xs text-muted-foreground space-y-0.5">
                    {unitConflicts.map((d) => (
                      <li key={d.id}>{d.number ?? d.id.slice(0, 8)} — {d.invoice_date} — {d.status}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
          {hasDuplicate && (
            <div className="sm:col-span-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="font-medium text-amber-700 dark:text-amber-400">
                    {duplicates.length} existing invoice{duplicates.length > 1 ? "s" : ""} for this booking
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-0.5 max-h-24 overflow-y-auto">
                    {duplicates.map((d) => (
                      <li key={d.id}>
                        {d.number ?? d.id.slice(0, 8)} — {d.invoice_date} — {d.status}
                      </li>
                    ))}
                  </ul>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={confirmedDup} onChange={(e) => setConfirmedDup(e.target.checked)} />
                    Yes, create another invoice for this booking.
                  </label>
                </div>
              </div>
            </div>
          )}
          <TextField label="Invoice number" value={s.number} onChange={(v) => set({ number: v })} />
          <TextField label="Invoice date (sale date on document)" type="date" value={s.invoice_date} onChange={(v) => set({ invoice_date: v })} required />
          <BillingCustomerNotice
            workspaceId={booking?.workspace_id}
            customerId={s.customer_id}
            onCustomerIdChange={(v) => set({ customer_id: v })}
            name={s.customer_name}
            phone={s.customer_phone}
            syncRecord={syncRecord}
            onSyncRecordChange={setSyncRecord}
          />
          <TextField label="Customer name" value={s.customer_name} onChange={(v) => set({ customer_name: v })} required />
          <TextField label="Phone" value={s.customer_phone} onChange={(v) => set({ customer_phone: v })} />
          <TextField label="Email" type="email" value={s.customer_email} onChange={(v) => set({ customer_email: v })} />
          <DealerBranchSelect
            workspaceId={booking?.workspace_id}
            dealerId={s.dealer_id || null}
            branchId={s.location_id || null}
            onChange={(v) => set({ dealer_id: v.dealer_id ?? "", location_id: v.location_id ?? "" })}
          />
          <SelectField label="Status" value={s.status} onChange={(v) => set({ status: v })} options={STATUS} allowEmpty={false} />
          <div className="sm:col-span-2">
            <TextArea label="Notes" value={s.notes} onChange={(v) => set({ notes: v })} />
          </div>
          <DialogFooter className="sm:col-span-2 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || blocked || (hasDuplicate && !confirmedDup)} className="bg-gradient-primary text-white">
              {save.isPending ? "Saving…" : hasDuplicate ? "Create another invoice" : "Create invoice"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
