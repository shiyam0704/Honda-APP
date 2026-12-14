import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { createSalesRow, selectMany, selectOne, unwrap } from "@/services/database";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/app/FormFields";
import { formatDealerBranch, useLocations } from "@/components/app/DealerBranchFields";
import { ymd } from "@/lib/dashboard";

export interface InvoiceForInsurance {
  id: string;
  workspace_id: string;
  number: string | null;
  customer_name: string;
  customer_id: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_unit_id: string | null;
  booked_by_employee_id?: string | null;
  notes: string | null;
  insurance_name: string | null;
  insurance_start_date: string | null;
  insurance_end_date: string | null;
}

type State = {
  policy_number: string;
  insurance_date: string;
  agency_name: string;
  status: string;
  customer_name: string;
  customer_id: string;
  dealer_id: string;
  location_id: string;
  chassis_no: string;
  engine_no: string;
};

const STATUS_OPTIONS = [
  { value: "applied", label: "Applied" },
  { value: "active", label: "Active" },
  { value: "cancelled", label: "Cancelled" },
];

export function ConvertInvoiceToInsuranceDialog({
  open,
  onOpenChange,
  invoice,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  invoice: InvoiceForInsurance | null;
}) {
  const qc = useQueryClient();
  const { byId } = useLocations(invoice?.workspace_id);

  const [s, setS] = useState<State>({
    policy_number: "",
    insurance_date: ymd(new Date()),
    agency_name: "",
    status: "applied",
    customer_name: "",
    customer_id: "",
    dealer_id: "",
    location_id: "",
    chassis_no: "",
    engine_no: "",
  });

  const existing = useQuery({
    enabled: open && !!invoice?.id,
    queryKey: ["invoice-existing-insurances", invoice?.id],
    queryFn: async () => {
      if (!invoice) return [] as Array<{ id: string; number: string | null; policy_number: string | null; insurance_date: string; status: string }>;
      return unwrap(
        await selectMany<{ id: string; number: string | null; policy_number: string | null; insurance_date: string; status: string }>({
          table: "sales_insurances",
          columns: "id, number, policy_number, insurance_date, status",
          filters: [
            { op: "eq", column: "workspace_id", value: invoice.workspace_id },
            { op: "eq", column: "invoice_id", value: invoice.id },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          orderBy: { column: "insurance_date", ascending: false },
          limit: 10,
        }),
      );
    },
  });
  const duplicates = existing.data ?? [];
  const hasDuplicate = duplicates.length > 0;

  const unit = useQuery({
    enabled: open && !!invoice?.vehicle_unit_id,
    queryKey: ["invoice-unit-insurance", invoice?.vehicle_unit_id],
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
        policy_number: "",
        insurance_date: ymd(new Date()),
        agency_name: invoice.insurance_name ?? "",
        status: "applied",
        customer_name: invoice.customer_name ?? "",
        customer_id: invoice.customer_id ?? "",
        dealer_id: invoice.dealer_id ?? "",
        location_id: invoice.location_id ?? "",
        chassis_no: "",
        engine_no: "",
      });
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

  const frameDisplay = s.chassis_no || unit.data?.frame_number || (unit.isFetching ? "Loading…" : "—");
  const engineDisplay = s.engine_no || unit.data?.engine_number || (unit.isFetching ? "Loading…" : "—");

  const agencies = useQuery({
    enabled: open && !!invoice?.workspace_id,
    queryKey: ["insurance_agencies", invoice?.workspace_id],
    queryFn: async () =>
      unwrap(
        await selectMany<{ id: string; name: string; active: boolean }>({
          table: "insurance_agencies",
          columns: "id, name, active",
          filters: [{ op: "eq", column: "workspace_id", value: invoice!.workspace_id }],
          orderBy: { column: "name", ascending: true },
        }),
      ),
  });

  const agencyOptions = (() => {
    const names = (agencies.data ?? []).filter((a) => a.active).map((a) => a.name);
    // Keep a legacy agency selectable when it is no longer active.
    if (s.agency_name && !names.includes(s.agency_name)) names.unshift(s.agency_name);
    return names.map((n) => ({ value: n, label: n }));
  })();

  const set = (patch: Partial<State>) => setS((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: async () => {
      if (!invoice) throw new Error("No invoice");
      if (!s.customer_name.trim()) throw new Error("Customer name required");
      if (!s.agency_name.trim()) throw new Error("Agency required");
      if (!s.policy_number.trim()) throw new Error("Policy number required");
      if (!s.insurance_date) throw new Error("Insurance date required");
      if (hasDuplicate) throw new Error("An insurance already exists for this invoice.");
      const payload = {
        workspace_id: invoice.workspace_id,
        number: null,
        policy_number: s.policy_number.trim(),
        insurance_date: s.insurance_date,
        cover_start_date: null,
        cover_end_date: null,
        agency_name: s.agency_name.trim(),
        agent_name: null,
        agent_phone: null,
        premium_amount: null,
        policy_type: null,
        invoice_id: invoice.id,
        customer_name: s.customer_name.trim(),
        customer_id: s.customer_id || null,
        dealer_id: s.dealer_id || null,
        location_id: s.location_id || null,
        vehicle_unit_id: invoice.vehicle_unit_id || null,
        booked_by_employee_id: invoice.booked_by_employee_id ?? null,
        chassis_no: s.chassis_no.trim() || null,
        engine_no: s.engine_no.trim() || null,
        status: s.status || (s.policy_number.trim() ? "active" : "applied"),
        notes: null,
      };
      unwrap(await createSalesRow("sales_insurances", payload));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_insurances"] });
      qc.invalidateQueries({ queryKey: ["retail-insurances"] });
      qc.invalidateQueries({ queryKey: ["insurance-invoices"] });
      qc.invalidateQueries({ queryKey: ["insurance-units"] });
      qc.invalidateQueries({ queryKey: ["invoice-insurances"] });
      qc.invalidateQueries({ queryKey: ["invoice-existing-insurances"] });
      qc.invalidateQueries({ queryKey: ["pipeline-stages"] });
      qc.invalidateQueries({ queryKey: ["sales_invoices"] });
      toast.success("Insurance created from invoice");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Convert invoice to insurance</DialogTitle>
          <DialogDescription>Prefilled from the invoice and vehicle unit. Only agency, policy number and date are required.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {hasDuplicate && (
            <div className="sm:col-span-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="font-medium text-amber-700 dark:text-amber-400">
                    {duplicates.length} existing insurance{duplicates.length > 1 ? "s" : ""} for this invoice
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-0.5 max-h-24 overflow-y-auto">
                    {duplicates.map((d) => (
                      <li key={d.id}>
                        {d.policy_number ?? d.number ?? d.id.slice(0, 8)} — {d.insurance_date} — {d.status}
                      </li>
                    ))}
                  </ul>
                  <div className="text-xs text-muted-foreground">
                    An insurance already exists for this invoice. Cancel the existing insurance before creating a new one.
                  </div>
                </div>
              </div>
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
          <SelectField
            label="Agency"
            value={s.agency_name}
            onChange={(v) => set({ agency_name: v })}
            options={agencyOptions}
          />
          <TextField
            label="Policy number"
            value={s.policy_number}
            onChange={(v) => set({ policy_number: v, status: v.trim() ? "active" : "applied" })}
            required
          />
          <TextField label="Insurance date (date on policy)" type="date" value={s.insurance_date} onChange={(v) => set({ insurance_date: v })} required />
          <SelectField
            label="Insurance status"
            value={s.status}
            allowEmpty={false}
            onChange={(v) => set({ status: v })}
            options={STATUS_OPTIONS}
          />
          <p className="sm:col-span-2 text-[11px] text-muted-foreground -mt-1">
            Applied = papers submitted to the agency · Active = policy issued · Cancelled = policy cancelled
          </p>
          {agencyOptions.length === 0 && (
            <p className="sm:col-span-2 text-[11px] text-amber-600 dark:text-amber-400">
              No agencies yet — add them in Settings → Insurance Agencies.
            </p>
          )}
          <DialogFooter className="sm:col-span-2 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || hasDuplicate} className="bg-gradient-primary text-white">
              {save.isPending ? "Saving…" : hasDuplicate ? "Insurance already exists" : "Create insurance"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
