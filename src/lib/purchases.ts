import { useEffect, useState } from "react";
import { useWorkspace } from "@/hooks/use-workspace";
import { effectiveScope } from "@/lib/scope";
import { useQuery } from "@tanstack/react-query";
import {
  callRpc,
  listPurchaseApprovalConfig,
  selectByIds,
  unwrap,
} from "@/services/database";
import type { AppRole } from "@/lib/roles";

export type DocType = "request" | "order" | "load_plan" | "purchase";

export interface DocMeta {
  key: DocType;
  label: string;
  singular: string;
  path: string;
  viewPerm: string;
  managePerm: string;
  approvePerm: string;
  table: string;
  itemsTable: string;
  itemsFk: string;
  prefixDefault: string;
}

export const DOCS: Record<DocType, DocMeta> = {
  request: {
    key: "request",
    label: "Purchase Requests",
    singular: "Purchase Request",
    path: "requests",
    viewPerm: "purchases.request.view",
    managePerm: "purchases.request.manage",
    approvePerm: "purchases.request.approve",
    table: "purchase_requests",
    itemsTable: "purchase_request_items",
    itemsFk: "request_id",
    prefixDefault: "PR-",
  },
  order: {
    key: "order",
    label: "Purchase Orders",
    singular: "Purchase Order",
    path: "orders",
    viewPerm: "purchases.order.view",
    managePerm: "purchases.order.manage",
    approvePerm: "purchases.order.approve",
    table: "purchase_orders",
    itemsTable: "purchase_order_items",
    itemsFk: "order_id",
    prefixDefault: "PO-",
  },
  load_plan: {
    key: "load_plan",
    label: "Load Plans",
    singular: "Load Plan",
    path: "load-plans",
    viewPerm: "purchases.loadplan.view",
    managePerm: "purchases.loadplan.manage",
    approvePerm: "purchases.loadplan.approve",
    table: "load_plans",
    itemsTable: "load_plan_items",
    itemsFk: "load_plan_id",
    prefixDefault: "LP-",
  },
  purchase: {
    key: "purchase",
    label: "Purchases",
    singular: "Purchase",
    path: "data",
    viewPerm: "purchases.data.view",
    managePerm: "purchases.data.manage",
    approvePerm: "purchases.data.manage",
    table: "purchases",
    itemsTable: "purchase_items",
    itemsFk: "purchase_id",
    prefixDefault: "PUR-",
  },
};

export const DOC_LIST: DocMeta[] = [DOCS.request, DOCS.load_plan, DOCS.order, DOCS.purchase];

export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
  converted: "Converted",
  sent: "Sent",
  closed: "Closed",
  cancelled: "Cancelled",
  dispatched: "Dispatched",
  received: "Received",
  paid: "Paid",
};

export const STATUS_TONE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  submitted: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  approved: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  rejected: "bg-destructive/15 text-destructive",
  converted: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  sent: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  closed: "bg-muted text-muted-foreground",
  cancelled: "bg-destructive/15 text-destructive",
  dispatched: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  received: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  paid: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
};

export interface LineItem {
  id?: string;
  product_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  quantity: number;
  note?: string | null;
}

export function emptyLineItem(): LineItem {
  return {
    product_id: null,
    vehicle_model_id: null,
    vehicle_variant_id: null,
    colour_id: null,
    quantity: 1,
    note: "",
  };
}


// ---------- Dealer scope (sessionStorage per workspace) ----------
const DEALER_KEY = "swp:selected-dealer";

export function useDealerScope(workspaceId: string | undefined) {
  const { scope } = useWorkspace();
  const storageKey = workspaceId ? `${DEALER_KEY}:${workspaceId}` : DEALER_KEY;
  const [dealerId, setDealerIdState] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaceId) return;
    try {
      const v = sessionStorage.getItem(storageKey);
      setDealerIdState(v || null);
    } catch { /* ignore */ }
  }, [storageKey, workspaceId]);

  function setDealerId(v: string | null) {
    setDealerIdState(v);
    try {
      if (v) sessionStorage.setItem(storageKey, v);
      else sessionStorage.removeItem(storageKey);
    } catch { /* ignore */ }
  }

  // Employees limited to one dealership always read their own dealer.
  const forced = effectiveScope(scope).level === "all" ? null : scope.dealerId;
  return { dealerId: forced ?? dealerId, setDealerId };
}

// ---------- Approval config ----------
export function useApprovalConfig(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["purchase_approval_config", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () =>
      unwrap(
        await listPurchaseApprovalConfig<{
          id: string;
          dealer_id: string | null;
          doc_type: DocType;
          approver_roles: AppRole[];
        }>(workspaceId!),
      ),
  });
}

export function resolveApprovers(
  rows: { dealer_id: string | null; doc_type: DocType; approver_roles: AppRole[] }[] | undefined,
  dealerId: string | null,
  docType: DocType,
): AppRole[] {
  if (!rows) return [];
  const dealerRow = rows.find((r) => r.dealer_id === dealerId && r.doc_type === docType);
  if (dealerRow) return dealerRow.approver_roles;
  const defRow = rows.find((r) => r.dealer_id === null && r.doc_type === docType);
  return defRow?.approver_roles ?? [];
}

// ---------- Number generator ----------
export async function generateNumber(workspaceId: string, dealerId: string, docType: DocType): Promise<string> {
  return unwrap(
    await callRpc<string>({
      fn: "next_purchase_number",
      params: {
        _ws: workspaceId,
        _dealer: dealerId,
        _doc_type: docType,
      },
    }),
  );
}

// ---------- Profile lookups (for approver / creator names) ----------
export function useProfileMap(userIds: (string | null | undefined)[]) {
  const ids = Array.from(new Set(userIds.filter((v): v is string => !!v))).sort();
  return useQuery({
    queryKey: ["profile-map", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const data = unwrap(
        await selectByIds<{ id: string; full_name: string | null }>({
          table: "profiles",
          columns: "id, full_name",
          column: "id",
          ids,
        }),
      );
      return new Map(data.map((r) => [r.id, r.full_name ?? ""] as const));
    },
  });
}
