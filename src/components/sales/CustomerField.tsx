import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { pagedSelect, unwrap } from "@/services/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";


export interface CustomerLite {
  id: string;
  name: string;
  mobile: string | null;
  date_of_birth: string | null;
  marriage_date: string | null;
}

export function useCustomers(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["customers-lite", workspaceId],
    enabled: !!workspaceId,
    // NOTE: the API caps a response at 1000 rows — page through with pagedSelect.
    queryFn: async (): Promise<CustomerLite[]> =>
      unwrap(
        await pagedSelect<CustomerLite>({
          table: "customers",
          columns: "id, name, mobile, date_of_birth, marriage_date",
          filters: [{ op: "eq", column: "workspace_id", value: workspaceId! }],
          orderBy: [
            { column: "name", ascending: true },
            { column: "id", ascending: true },
          ],
          label: "customers-lite",
        }),
      ),
  });
}


/** Customer ids that already carry an active (non-cancelled) invoice. */
export function useInvoicedCustomerIds(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["invoiced-customer-ids", workspaceId],
    enabled: !!workspaceId,
    queryFn: async (): Promise<Set<string>> => {
      const rows = unwrap(
        await pagedSelect<{ customer_id: string | null; status: string | null }>({
          table: "sales_invoices",
          columns: "customer_id, status",
          filters: [{ op: "eq", column: "workspace_id", value: workspaceId! }],
          orderBy: { column: "id", ascending: true },
          label: "invoiced-customer-ids",
        }),
      );
      const out = new Set<string>();
      for (const r of rows) {
        if (!r.customer_id) continue;
        if (["cancelled", "canceled", "void"].includes((r.status ?? "").toLowerCase())) continue;
        out.add(r.customer_id);
      }
      return out;
    },
  });
}

/** Searchable customer link — type a name or mobile and pick the master record. */
export function CustomerSelect({
  workspaceId,
  value,
  onChange,
  label = "Customer record",
}: {
  workspaceId: string | undefined;
  value: string | null | undefined;
  onChange: (id: string) => void;
  label?: string;
}) {
  const { data = [] } = useCustomers(workspaceId);
  const { data: invoiced } = useInvoicedCustomerIds(workspaceId);
  const [term, setTerm] = useState("");
  const [includeInvoiced, setIncludeInvoiced] = useState(false);
  const selected = useMemo(() => data.find((c) => c.id === value) ?? null, [data, value]);
  const results = useMemo(() => {
    const t = term.trim().toLowerCase();
    if (!t) return [];
    // Invoiced customers are done with the pipeline — hidden unless asked for.
    return data
      .filter((c) => includeInvoiced || c.id === value || !invoiced?.has(c.id))
      .filter((c) => [c.name, c.mobile].filter(Boolean).some((v) => String(v).toLowerCase().includes(t)))
      .slice(0, 50);
  }, [data, term, invoiced, includeInvoiced, value]);

  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {selected ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-input bg-muted/40 px-3 py-2 text-sm">
          <span className="truncate">
            <span className="font-medium">{selected.name}</span>
            {selected.mobile ? ` — ${selected.mobile}` : ""}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={() => { onChange(""); setTerm(""); }}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Search customer by name or mobile"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={includeInvoiced}
              onChange={(e) => setIncludeInvoiced(e.target.checked)}
            />
            Include invoiced customers (repeat buyers)
          </label>
          {term.trim() ? (
            <div className="max-h-48 overflow-y-auto rounded-md border divide-y divide-border">
              {results.length === 0 ? (
                <div className="p-3 text-xs text-muted-foreground">No matching customers.</div>
              ) : (
                results.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => { onChange(c.id); setTerm(""); }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-muted/60"
                  >
                    <div className="font-medium">{c.name}</div>
                    <div className="text-muted-foreground">{c.mobile ?? "No mobile"}</div>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

