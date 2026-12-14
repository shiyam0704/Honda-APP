import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { createSalesRow, executeQuery, selectMany, selectOne, unwrap } from "@/services/database";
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
import { INSURANCE_PENDING_MESSAGE, capRegistrationStatus, insuredInvoiceIds } from "@/lib/registration-insurance";
import { normalizeRegistrationStatus as normalizeStatus, DEFAULT_REGISTRATION_STATUS, REGISTRATION_STATUS_HINT, REGISTRATION_STATUS_OPTIONS, registrationStatusLabel } from "@/lib/registration-status";
import { ymd } from "@/lib/dashboard";

const STATUS = REGISTRATION_STATUS_OPTIONS;

export interface InvoiceForRegistration {
  id: string;
  workspace_id: string;
  number: string | null;
  customer_name: string;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_unit_id: string | null;
  booked_by_employee_id?: string | null;
  notes: string | null;
  chassis_no?: string | null;
  engine_no?: string | null;
}

type State = {
  number: string;
  registration_date: string;
  customer_name: string;
  dealer_id: string;
  location_id: string;
  chassis_no: string;
  engine_no: string;
  permanent_reg_no: string;
  rto_office: string;
  status: string;
  notes: string;
};

export function ConvertInvoiceToRegistrationDialog({
  open,
  onOpenChange,
  invoice,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  invoice: InvoiceForRegistration | null;
}) {
  const qc = useQueryClient();
  const { byId } = useLocations(invoice?.workspace_id);
  const [s, setS] = useState<State>({
    number: "",
    registration_date: ymd(new Date()),
    customer_name: "",
    dealer_id: "",
    location_id: "",
    chassis_no: "",
    engine_no: "",
    permanent_reg_no: "",
    rto_office: "",
    status: DEFAULT_REGISTRATION_STATUS,
    notes: "",
  });
  const [confirmedDup, setConfirmedDup] = useState(false);

  const existing = useQuery({
    enabled: open && !!invoice?.id,
    queryKey: ["invoice-existing-registrations", invoice?.id],
    queryFn: async () => {
      if (!invoice) return [] as Array<{ id: string; number: string | null; registration_date: string; status: string; permanent_reg_no: string | null }>;
      return unwrap(
        await selectMany<{ id: string; number: string | null; registration_date: string; status: string; permanent_reg_no: string | null }>({
          table: "sales_registrations",
          columns: "id, number, registration_date, status, permanent_reg_no",
          filters: [
            { op: "eq", column: "workspace_id", value: invoice.workspace_id },
            { op: "eq", column: "invoice_id", value: invoice.id },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          orderBy: { column: "registration_date", ascending: false },
          limit: 10,
        }),
      );
    },
  });
  const duplicates = existing.data ?? [];
  const hasDuplicate = duplicates.length > 0;

  const unit = useQuery({
    enabled: open && !!invoice?.vehicle_unit_id,
    queryKey: ["invoice-unit", invoice?.vehicle_unit_id],
    queryFn: async () =>
      unwrap(
        await selectOne<{ frame_number: string | null; engine_number: string | null }>({
          table: "vehicle_units",
          columns: "frame_number, engine_number",
          filters: [{ op: "eq", column: "id", value: invoice!.vehicle_unit_id }],
        }),
      ),
  });

  useEffect(() => {
    if (open && invoice) {
      setS({
        number: "",
        registration_date: ymd(new Date()),
        customer_name: invoice.customer_name ?? "",
        dealer_id: invoice.dealer_id ?? "",
        location_id: invoice.location_id ?? "",
        chassis_no: invoice.chassis_no ?? "",
        engine_no: invoice.engine_no ?? "",
            permanent_reg_no: "",
        rto_office: "",
        status: DEFAULT_REGISTRATION_STATUS,
        notes: invoice.notes ?? "",
      });
      setConfirmedDup(false);
    }
  }, [open, invoice]);

  useEffect(() => {
    if (!open || !unit.data) return;
    setS((prev) => ({
      ...prev,
      chassis_no: prev.chassis_no || (unit.data?.frame_number ?? ""),
      engine_no: prev.engine_no || (unit.data?.engine_number ?? ""),
    }));
  }, [open, unit.data]);

  const insured = useQuery({
    enabled: open && !!invoice?.id,
    queryKey: ["invoice-insured", invoice?.id, unit.data?.frame_number ?? invoice?.chassis_no ?? ""],
    queryFn: async () => {
      const set = unwrap(
        await executeQuery((db) =>
          insuredInvoiceIds(db, invoice!.workspace_id, [
            { id: invoice!.id, vehicle_unit_id: invoice!.vehicle_unit_id, frame: unit.data?.frame_number ?? invoice!.chassis_no },
          ]),
        ),
      );
      return set.has(invoice!.id);
    },
  });
  const insurancePending = insured.data === false;

  const frameDisplay = s.chassis_no || unit.data?.frame_number || (unit.isFetching ? "Loading…" : "—");
  const engineDisplay = s.engine_no || unit.data?.engine_number || (unit.isFetching ? "Loading…" : "—");

  const set = (patch: Partial<State>) => setS((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: async () => {
      if (!invoice) throw new Error("No invoice");
      if (!s.customer_name.trim()) throw new Error("Customer name required");
      if (hasDuplicate && !confirmedDup) throw new Error("Registration already exists for this invoice. Confirm to create another.");
      if (insurancePending && capRegistrationStatus(s.status, false) !== normalizeStatus(s.status)) {
        throw new Error(INSURANCE_PENDING_MESSAGE);
      }
      const payload = {
        workspace_id: invoice.workspace_id,
        number: s.number.trim() || null,
        registration_date: s.registration_date,
        invoice_id: invoice.id,
        customer_name: s.customer_name.trim(),
        dealer_id: s.dealer_id || null,
        location_id: s.location_id || null,
        vehicle_unit_id: invoice.vehicle_unit_id || null,
        booked_by_employee_id: invoice.booked_by_employee_id ?? null,
        chassis_no: s.chassis_no.trim() || null,
        engine_no: s.engine_no.trim() || null,
        permanent_reg_no: s.permanent_reg_no.trim() || null,
        rto_office: s.rto_office.trim() || null,
        status: s.status,
        notes: s.notes.trim() || null,
      };
      unwrap(await createSalesRow("sales_registrations", payload));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_registrations"] });
      qc.invalidateQueries({ queryKey: ["retail-registrations"] });
      qc.invalidateQueries({ queryKey: ["registration-invoices"] });
      qc.invalidateQueries({ queryKey: ["registration-units"] });
      qc.invalidateQueries({ queryKey: ["sales_invoices"] });
      toast.success("Registration created from invoice");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Convert invoice to registration</DialogTitle>
          <DialogDescription>Prefilled from the invoice and vehicle unit. Edit any field before saving.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {hasDuplicate && (
            <div className="sm:col-span-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="font-medium text-amber-700 dark:text-amber-400">
                    {duplicates.length} existing registration{duplicates.length > 1 ? "s" : ""} for this invoice
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-0.5 max-h-24 overflow-y-auto">
                    {duplicates.map((d) => (
                      <li key={d.id}>
                        {d.number ?? d.id.slice(0, 8)} — {d.registration_date} — {registrationStatusLabel(d.status)} — {d.permanent_reg_no ?? "—"}
                      </li>
                    ))}
                  </ul>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={confirmedDup} onChange={(e) => setConfirmedDup(e.target.checked)} />
                    Yes, create another registration for this invoice.
                  </label>
                </div>
              </div>
            </div>
          )}
          {insurancePending && (
            <div className="sm:col-span-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
              <div className="font-medium text-destructive">{INSURANCE_PENDING_MESSAGE} Status will stay "Applied".</div>
            </div>
          )}
          {invoice && !invoice.vehicle_unit_id && (
            <div className="sm:col-span-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
              <div className="font-medium text-amber-700 dark:text-amber-400">
                This invoice has no vehicle unit linked, so frame and engine numbers are unavailable. Link a unit on the invoice to record them.
              </div>
            </div>
          )}
          <div className="sm:col-span-2 rounded-md border bg-muted/40 p-3 text-xs grid grid-cols-2 gap-2">
            <div><span className="text-muted-foreground">Customer: </span><span className="font-medium">{s.customer_name || "—"}</span></div>
            <div><span className="text-muted-foreground">Dealer / Branch: </span><span className="font-medium">{formatDealerBranch(s.dealer_id, s.location_id, byId)}</span></div>
            <div><span className="text-muted-foreground">Frame: </span><span className="font-mono">{frameDisplay}</span></div>
            <div><span className="text-muted-foreground">Engine: </span><span className="font-mono">{engineDisplay}</span></div>
          </div>
          <TextField label="Date" type="date" value={s.registration_date} onChange={(v) => set({ registration_date: v })} required />
          <TextField label="Permanent reg no" value={s.permanent_reg_no} onChange={(v) => set({ permanent_reg_no: v })} />
          <TextField label="RTO office" value={s.rto_office} onChange={(v) => set({ rto_office: v })} />
          <SelectField label="Status" value={s.status} onChange={(v) => { if (insurancePending && capRegistrationStatus(v, false) !== v) { toast.error(INSURANCE_PENDING_MESSAGE); return; } set({ status: v }); }} options={STATUS} allowEmpty={false} />
          <p className="sm:col-span-2 -mt-1 text-xs text-muted-foreground">{REGISTRATION_STATUS_HINT}</p>
          <div className="sm:col-span-2">
            <TextArea label="Notes" value={s.notes} onChange={(v) => set({ notes: v })} />
          </div>
          <DialogFooter className="sm:col-span-2 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || (hasDuplicate && !confirmedDup)} className="bg-gradient-primary text-white">
              {save.isPending ? "Saving…" : hasDuplicate ? "Create another registration" : "Create registration"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
