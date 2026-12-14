import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import {
  createSalesRow,
  executeQuery,
  selectMany,
  selectOne,
  unwrap,
  updateSalesRow,
} from "@/services/database";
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
import { formatDealerBranch, useLocations } from "@/components/app/DealerBranchFields";
import { FinanceNameField } from "@/components/sales/FinanceSelects";
import { BillingCustomerNotice, syncCustomerRecord } from "@/components/sales/BillingCustomerFields";
import { stampUnitSaleBranch } from "@/lib/sales-branch";
import { closeUpstreamForInvoice } from "@/lib/invoice-status";
import { ymd } from "@/lib/dashboard";

const STATUS = [
  { value: "draft", label: "Draft" },
  { value: "invoiced", label: "Invoiced" },
  { value: "cancelled", label: "Cancelled" },
];

const PURCHASE_TYPES = [
  { value: "cash", label: "Cash" },
  { value: "finance", label: "Finance" },
];

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export interface AllocationForInvoice {
  id: string;
  workspace_id: string;
  number: string | null;
  booking_id: string | null;
  vehicle_unit_id: string | null;
  booked_by_employee_id?: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_id?: string | null;
  dealer_id: string | null;
  location_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
  notes: string | null;
}

type State = {
  number: string;
  invoice_date: string;
  customer_name: string;
  customer_phone: string;
  customer_id: string;
  booked_by_employee_id: string;
  dealer_id: string;
  location_id: string;
  status: string;
  purchase_type: string;
  financier: string;
  hypothecation: string;
  credit_status: string;
  notes: string;
};

export function ConvertAllocationToInvoiceDialog({
  open,
  onOpenChange,
  allocation,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  allocation: AllocationForInvoice | null;
}) {
  const qc = useQueryClient();
  const { byId } = useLocations(allocation?.workspace_id);
  const [s, setS] = useState<State>({
    number: "",
    invoice_date: ymd(new Date()),
    customer_name: "",
    customer_phone: "",
    customer_id: "",
    booked_by_employee_id: "",
    dealer_id: "",
    location_id: "",
    status: "invoiced",
    purchase_type: "cash",
    financier: "",
    hypothecation: "",
    credit_status: "",
    notes: "",
  });
  const [confirmedDup, setConfirmedDup] = useState(false);
  const [syncRecord, setSyncRecord] = useState(false);

  const existing = useQuery({
    enabled: open && !!allocation?.id,
    queryKey: ["allocation-existing-invoices", allocation?.id],
    queryFn: async () =>
      unwrap(
        await selectMany<{ id: string; number: string | null; invoice_date: string; status: string }>({
          table: "sales_invoices",
          columns: "id, number, invoice_date, status",
          filters: [
            { op: "eq", column: "workspace_id", value: allocation!.workspace_id },
            { op: "eq", column: "allocation_id", value: allocation!.id },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          limit: 10,
        }),
      ),
  });
  const duplicates = existing.data ?? [];
  const hasDuplicate = duplicates.length > 0;

  const noUnit = !allocation?.vehicle_unit_id;

  const unitInvoices = useQuery({
    enabled: open && !!allocation?.vehicle_unit_id,
    queryKey: ["unit-existing-invoices", allocation?.vehicle_unit_id],
    queryFn: async () =>
      unwrap(
        await selectMany<{ id: string; number: string | null; invoice_date: string; status: string }>({
          table: "sales_invoices",
          columns: "id, number, invoice_date, status",
          filters: [
            { op: "eq", column: "workspace_id", value: allocation!.workspace_id },
            { op: "eq", column: "vehicle_unit_id", value: allocation!.vehicle_unit_id },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          limit: 10,
        }),
      ),
  });
  const unitConflicts = unitInvoices.data ?? [];
  const hasUnitConflict = unitConflicts.length > 0;
  const blocked = noUnit || hasUnitConflict;

  const executive = useQuery({
    enabled: open && !!allocation?.booked_by_employee_id,
    queryKey: ["allocation-invoice-exec", allocation?.booked_by_employee_id],
    queryFn: async () =>
      unwrap(
        await selectOne<{ id: string; name: string }>({
          table: "employees",
          columns: "id, name",
          filters: [{ op: "eq", column: "id", value: allocation!.booked_by_employee_id }],
        }),
      ),
  });
  const executiveName = executive.data?.name ?? "";

  useEffect(() => {
    if (!open || !allocation) return;
    setS((prev) => ({
      ...prev,
      number: "",
      invoice_date: ymd(new Date()),
      customer_name: allocation.customer_name ?? "",
      customer_phone: allocation.customer_phone ?? "",
      customer_id: (allocation as { customer_id?: string | null }).customer_id ?? "",
      booked_by_employee_id: allocation.booked_by_employee_id ?? "",
      dealer_id: allocation.dealer_id ?? "",
      location_id: allocation.location_id ?? "",
      status: "invoiced",
      purchase_type: "cash",
      financier: "",
      hypothecation: "",
      credit_status: "",
      notes: allocation.notes ?? "",
    }));
    setConfirmedDup(false);
    setSyncRecord(false);
  }, [open, allocation]);

  const set = (patch: Partial<State>) => setS((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: async () => {
      if (!allocation) throw new Error("No allocation");
      if (!allocation.vehicle_unit_id) throw new Error("No vehicle unit linked — allocate a unit before invoicing.");
      if (!s.customer_name.trim()) throw new Error("Customer name required");
      {
        const conflict = unwrap(
          await selectMany<{ id: string }>({
            table: "sales_invoices",
            columns: "id",
            filters: [
              { op: "eq", column: "workspace_id", value: allocation.workspace_id },
              { op: "eq", column: "vehicle_unit_id", value: allocation.vehicle_unit_id },
              { op: "neq", column: "status", value: "cancelled" },
            ],
            limit: 1,
          }),
        );
        if (conflict.length > 0) {
          throw new Error("This vehicle unit is already invoiced. One unit can have only one active invoice.");
        }
      }
      if (hasDuplicate && !confirmedDup) throw new Error("Invoice already exists for this allocation. Confirm to create another.");
      const payload = {
        workspace_id: allocation.workspace_id,
        number: s.number.trim() || null,
        invoice_date: s.invoice_date,
        allocation_id: allocation.id,
        booking_id: allocation.booking_id,
        customer_name: s.customer_name.trim(),
        customer_phone: s.customer_phone.trim() || null,
        customer_id: s.customer_id || null,
        dealer_id: s.dealer_id || null,
        location_id: s.location_id || null,
        vehicle_unit_id: allocation.vehicle_unit_id,
        booked_by_employee_id: s.booked_by_employee_id || null,
        status: s.status,
        purchase_type: s.purchase_type,
        financier: s.purchase_type === "finance" ? (s.financier.trim() || null) : null,
        hypothecation: s.purchase_type === "finance" ? (s.hypothecation.trim() || null) : null,
        credit_status: s.purchase_type === "finance" ? (s.credit_status === "yes" ? true : s.credit_status === "no" ? false : null) : null,
        notes: s.notes.trim() || null,
      };
      const inserted = unwrap(await createSalesRow<{ id: string }>("sales_invoices", payload, "id"));
      // The allocation may have been captured as free text; keep the master link in step.
      if (s.customer_id && !allocation.customer_id) {
        await updateSalesRow("sales_allocations", allocation.id, { customer_id: s.customer_id });
        if (allocation.booking_id) {
          await updateSalesRow("sales_bookings", allocation.booking_id, { customer_id: s.customer_id });
        }
      }
      if (syncRecord && s.customer_id) {
        await syncCustomerRecord(null, {
          workspaceId: allocation.workspace_id,
          customerId: s.customer_id,
          name: s.customer_name,
          phone: s.customer_phone,
        });
      }
      unwrap(
        await executeQuery((db) =>
          stampUnitSaleBranch(db, {
            unitId: allocation.vehicle_unit_id,
            dealerId: s.dealer_id || null,
            invoiceBranchId: s.location_id || null,
            employeeId: allocation.booked_by_employee_id ?? null,
          }),
        ),
      );
      await updateSalesRow("sales_allocations", allocation.id, { status: "invoiced" });
      unwrap(
        await executeQuery((db) =>
          closeUpstreamForInvoice(db, {
            workspaceId: allocation.workspace_id,
            unitId: allocation.vehicle_unit_id,
            invoiceId: inserted?.id ?? null,
            bookingId: allocation.booking_id ?? null,
            invoiceDate: s.invoice_date,
          }),
        ),
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_invoices"] });
      qc.invalidateQueries({ queryKey: ["sales_allocations"] });
      qc.invalidateQueries({ queryKey: ["sales_bookings"] });
      toast.success("Invoice created from allocation");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Convert allocation to invoice</DialogTitle>
          <DialogDescription>Details in the box carry over from the allocation. Only the fields below are editable.</DialogDescription>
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
          <div className="sm:col-span-2 rounded-md border bg-muted/40 p-3 text-xs grid grid-cols-2 gap-2">
            <div><span className="text-muted-foreground">Customer: </span><span className="font-medium">{s.customer_name || "—"}</span></div>
            <div><span className="text-muted-foreground">Phone: </span><span className="font-medium">{s.customer_phone || "—"}</span></div>
            <div><span className="text-muted-foreground">Dealer / Branch: </span><span className="font-medium">{formatDealerBranch(s.dealer_id || null, s.location_id || null, byId)}</span></div>
            <div><span className="text-muted-foreground">Executive: </span><span className="font-medium">{executiveName || "—"}</span></div>
            <div><span className="text-muted-foreground">Frame: </span><span className="font-mono">{allocation?.frame_number ?? "—"}</span></div>
            <div><span className="text-muted-foreground">Engine: </span><span className="font-mono">{allocation?.engine_number ?? "—"}</span></div>
          </div>
          {hasDuplicate && (
            <div className="sm:col-span-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="font-medium text-amber-700 dark:text-amber-400">
                    {duplicates.length} existing invoice{duplicates.length > 1 ? "s" : ""} for this allocation
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-0.5 max-h-24 overflow-y-auto">
                    {duplicates.map((d) => (
                      <li key={d.id}>{d.number ?? d.id.slice(0, 8)} — {d.invoice_date} — {d.status}</li>
                    ))}
                  </ul>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={confirmedDup} onChange={(e) => setConfirmedDup(e.target.checked)} />
                    Yes, create another invoice for this allocation.
                  </label>
                </div>
              </div>
            </div>
          )}
          <BillingCustomerNotice
            workspaceId={allocation?.workspace_id}
            customerId={s.customer_id}
            onCustomerIdChange={(v) => set({ customer_id: v })}
            name={s.customer_name}
            phone={s.customer_phone}
            syncRecord={syncRecord}
            onSyncRecordChange={setSyncRecord}
          />
          <TextField label="Billing name" value={s.customer_name} onChange={(v) => set({ customer_name: v })} required />
          <TextField label="Billing phone" value={s.customer_phone} onChange={(v) => set({ customer_phone: v })} />
          <TextField label="Invoice number" value={s.number} onChange={(v) => set({ number: v })} />
          <TextField label="Invoice date (sale date on document)" type="date" value={s.invoice_date} onChange={(v) => set({ invoice_date: v })} required />
          <SelectField label="Status" value={s.status} onChange={(v) => set({ status: v })} options={STATUS} allowEmpty={false} />
          <SelectField
            label="Purchase type"
            value={s.purchase_type}
            onChange={(v) => set(v === "finance" ? { purchase_type: v } : { purchase_type: v, financier: "", hypothecation: "", credit_status: "" })}
            options={PURCHASE_TYPES}
            allowEmpty={false}
          />
          {s.purchase_type === "finance" && (
            <>
              <FinanceNameField label="Financier" table="financiers" workspaceId={allocation?.workspace_id} value={s.financier} onChange={(v) => set({ financier: v })} />
              <FinanceNameField label="Hypothecation" table="hypothecations" workspaceId={allocation?.workspace_id} value={s.hypothecation} onChange={(v) => set({ hypothecation: v })} />

              <SelectField label="Credit status" value={s.credit_status} onChange={(v) => set({ credit_status: v })} options={YES_NO} allowEmpty={false} />
            </>
          )}
          <div className="sm:col-span-2">
            <TextArea label="Notes" value={s.notes} onChange={(v) => set({ notes: v })} />
          </div>
          <DialogFooter className="sm:col-span-2 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || blocked || (hasDuplicate && !confirmedDup)} className="bg-gradient-primary text-white">
              {save.isPending ? "Saving…" : "Create invoice"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
