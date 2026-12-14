import { useMemo, useState } from "react";
import { AlertTriangle, UserPlus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { createSalesRow, unwrap, updateSalesRow } from "@/services/database";
import { Button } from "@/components/ui/button";
import { useCustomers, CustomerSelect } from "@/components/sales/CustomerField";

/** Digits only — mobiles are compared without spaces, dashes or +91 prefixes. */
export function normalizeMobile(v: string | null | undefined) {
  const digits = (v ?? "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

const normName = (v: string | null | undefined) => (v ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Billing details typed on an invoice may differ from the customer master record
 * (bills raised in a relative's name, alternate mobile). The link must survive that,
 * so we only surface the difference and let the user decide whether to sync it back.
 */
export function useBillingCustomer({
  workspaceId,
  customerId,
  name,
  phone,
}: {
  workspaceId: string | undefined;
  customerId: string | null | undefined;
  name: string;
  phone: string;
}) {
  const { data = [] } = useCustomers(workspaceId);
  const record = useMemo(
    () => (customerId ? data.find((c) => c.id === customerId) ?? null : null),
    [data, customerId],
  );
  const nameDiffers = !!record && !!name.trim() && normName(record.name) !== normName(name);
  const phoneDiffers =
    !!record && !!phone.trim() && normalizeMobile(record.mobile) !== normalizeMobile(phone);
  return { record, differs: nameDiffers || phoneDiffers, nameDiffers, phoneDiffers };
}

/** Applies the billing name/phone back onto the linked customer master record. */
export async function syncCustomerRecord(
  _client: unknown,
  { workspaceId, customerId, name, phone }: { workspaceId: string; customerId: string; name: string; phone: string },
) {
  const patch: Record<string, string> = {};
  if (name.trim()) patch.name = name.trim();
  if (phone.trim()) patch.mobile = phone.trim();
  if (!Object.keys(patch).length) return;
  unwrap(await updateSalesRow("customers", customerId, patch, workspaceId));
}

/**
 * Shows the customer link (or a picker when unlinked) plus a note when the billing
 * details differ from the linked record.
 */
export function BillingCustomerNotice({
  workspaceId,
  customerId,
  onCustomerIdChange,
  name,
  phone,
  syncRecord,
  onSyncRecordChange,
}: {
  workspaceId: string | undefined;
  customerId: string;
  onCustomerIdChange: (v: string) => void;
  name: string;
  phone: string;
  syncRecord: boolean;
  onSyncRecordChange: (v: boolean) => void;
}) {
  const { record, differs } = useBillingCustomer({ workspaceId, customerId, name, phone });
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);

  return (
    <div className="sm:col-span-2 space-y-2">
      <CustomerSelect
        workspaceId={workspaceId}
        value={customerId}
        onChange={onCustomerIdChange}
        label="Customer record (history stays on this record)"
      />
      {!customerId && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            Not linked to a customer record — pick one so leads, bookings and invoices stay under the same customer.
          </span>
          {workspaceId && name.trim() ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={creating}
              onClick={async () => {
                setCreating(true);
                try {
                  const data = unwrap(
                    await createSalesRow<{ id: string }>(
                      "customers",
                      { workspace_id: workspaceId, name: name.trim(), mobile: phone.trim() || null },
                      "id",
                    ),
                  );
                  await qc.invalidateQueries({ queryKey: ["customers-lite", workspaceId] });
                  onCustomerIdChange(data!.id);
                  toast.success("Customer record created");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not create customer");
                } finally {
                  setCreating(false);
                }
              }}
            >
              <UserPlus className="h-4 w-4" /> {creating ? "Creating…" : `Create "${name.trim()}"`}
            </Button>
          ) : null}
        </div>
      )}
      {differs && record && (
        <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="text-xs">
                Billing details differ from the customer record:{" "}
                <span className="font-medium">{record.name}</span>
                {record.mobile ? ` · ${record.mobile}` : ""}
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncRecord}
                  onChange={(e) => onSyncRecordChange(e.target.checked)}
                />
                Also update the customer record with these details (leave unticked to bill only).
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
