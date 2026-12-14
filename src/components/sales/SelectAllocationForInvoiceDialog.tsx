import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { pagedSelect, unwrap } from "@/services/database";
import { Input } from "@/components/ui/input";
import { rowInScope, type Scope } from "@/lib/scope";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AllocationForInvoice } from "@/components/sales/ConvertAllocationToInvoiceDialog";

const CLOSED = ["invoiced", "cancelled", "canceled"];

interface AllocRow extends AllocationForInvoice {
  allocation_date: string;
  status: string | null;
  created_by?: string | null;
}

/**
 * An invoice always belongs to one allocated vehicle unit, so creating one starts
 * by picking the open allocation rather than from a blank form.
 */
export function SelectAllocationForInvoiceDialog({
  open,
  onOpenChange,
  workspaceId,
  scope,
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  workspaceId: string | undefined;
  scope: Scope | null | undefined;
  onPick: (allocation: AllocationForInvoice) => void;
}) {
  const [term, setTerm] = useState("");

  const q = useQuery({
    enabled: open && !!workspaceId,
    queryKey: ["open-allocations-for-invoice", workspaceId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<AllocRow>({
          table: "sales_allocations",
          columns:
            "id, workspace_id, number, allocation_date, status, booking_id, vehicle_unit_id, booked_by_employee_id, customer_name, customer_phone, customer_id, dealer_id, location_id, frame_number, engine_number, notes, created_by",
          filters: [
            { op: "eq", column: "workspace_id", value: workspaceId! },
            { op: "not", column: "vehicle_unit_id", notOp: "is", value: null },
          ],
          orderBy: [
            { column: "allocation_date", ascending: false },
            { column: "id", ascending: true },
          ],
          label: "open-allocations-for-invoice",
        }),
      ),
  });

  const rows = useMemo(() => {
    const all = (q.data ?? []).filter(
      (r) =>
        !CLOSED.includes((r.status ?? "").toLowerCase()) &&
        rowInScope(r as unknown as Record<string, unknown>, scope),
    );
    const t = term.trim().toLowerCase();
    const matched = t
      ? all.filter((r) =>
          [r.customer_name, r.customer_phone, r.number, r.frame_number, r.engine_number]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(t)),
        )
      : all;
    return matched.slice(0, 100);
  }, [q.data, scope, term]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>New invoice — pick the allocation</DialogTitle>
          <DialogDescription>
            Every invoice bills one allocated vehicle unit. Pick the allocation and the customer,
            frame and engine details carry over.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search customer, frame, engine or allocation number"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>
        <div className="flex-1 overflow-y-auto rounded-md border divide-y divide-border">
          {q.isLoading ? (
            <div className="p-4 text-xs text-muted-foreground">Loading allocations…</div>
          ) : rows.length === 0 ? (
            <div className="p-4 text-xs text-muted-foreground">
              No open allocations. Allocate a vehicle unit to the customer first.
            </div>
          ) : (
            rows.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => { onPick(r); onOpenChange(false); setTerm(""); }}
                className="w-full text-left px-3 py-2 hover:bg-muted/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium truncate">{r.customer_name}</span>
                  <span className="text-[11px] text-muted-foreground shrink-0">{r.allocation_date}</span>
                </div>
                <div className="text-[11px] font-mono text-muted-foreground truncate">
                  {r.frame_number ?? "—"}{r.engine_number ? ` · ${r.engine_number}` : ""}
                </div>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
