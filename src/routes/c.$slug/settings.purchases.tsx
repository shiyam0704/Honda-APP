import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save } from "lucide-react";
import {
  insertOne,
  listPurchaseApprovalConfig,
  listPurchaseNumberConfig,
  unwrap,
  updateById,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { useWorkspace } from "@/hooks/use-workspace";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { DOC_LIST, type DocType } from "@/lib/purchases";
import type { AppRole } from "@/lib/roles";

export const Route = createFileRoute("/c/$slug/settings/purchases")({
  head: () => ({ meta: [{ title: "Purchases Settings — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="settings.purchases">
      <PurchasesSettings />
    </AccessGuard>
  ),
});

const ALL_ROLES: AppRole[] = ["senior_manager", "general_manager", "manager", "executive", "officer", "staff"];

interface NumberCfg { id: string; workspace_id: string; dealer_id: string | null; doc_type: DocType; prefix: string; next_seq: number }
interface ApprovalCfg { id: string; workspace_id: string; dealer_id: string | null; doc_type: DocType; approver_roles: AppRole[] }

function PurchasesSettings() {
  const { currentWorkspace } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { dealers } = useLocations(wsId);
  const qc = useQueryClient();
  const [scope, setScope] = useState<string>(""); // "" = workspace default; else dealerId

  const numCfg = useQuery({
    queryKey: ["purchase_number_config", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      return unwrap(await listPurchaseNumberConfig<NumberCfg>(wsId!));
    },
  });
  const appCfg = useQuery({
    queryKey: ["purchase_approval_config", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      return unwrap(await listPurchaseApprovalConfig<ApprovalCfg>(wsId!));
    },
  });

  const scopedNum = useMemo(() => {
    const scopeVal = scope || null;
    return new Map<DocType, NumberCfg | null>(DOC_LIST.map((d) => {
      const row = (numCfg.data ?? []).find((r) => r.doc_type === d.key && r.dealer_id === scopeVal) ?? null;
      return [d.key, row];
    }));
  }, [numCfg.data, scope]);
  const scopedApp = useMemo(() => {
    const scopeVal = scope || null;
    return new Map<DocType, ApprovalCfg | null>(DOC_LIST.map((d) => {
      const row = (appCfg.data ?? []).find((r) => r.doc_type === d.key && r.dealer_id === scopeVal) ?? null;
      return [d.key, row];
    }));
  }, [appCfg.data, scope]);

  const saveNumber = useMutation({
    mutationFn: async (p: { docType: DocType; prefix: string; next_seq: number }) => {
      const existing = scopedNum.get(p.docType);
      if (existing) {
        unwrap(
          await updateById({
            table: "purchase_number_config",
            id: existing.id,
            patch: { prefix: p.prefix, next_seq: p.next_seq },
          }),
        );
      } else {
        unwrap(
          await insertOne({
            table: "purchase_number_config",
            values: {
              workspace_id: wsId, dealer_id: scope || null, doc_type: p.docType,
              prefix: p.prefix, next_seq: p.next_seq,
            },
          }),
        );
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["purchase_number_config", wsId] }); toast.success("Saved"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const saveApproval = useMutation({
    mutationFn: async (p: { docType: DocType; roles: AppRole[] }) => {
      const existing = scopedApp.get(p.docType);
      if (existing) {
        unwrap(
          await updateById({
            table: "purchase_approval_config",
            id: existing.id,
            patch: { approver_roles: p.roles },
          }),
        );
      } else {
        unwrap(
          await insertOne({
            table: "purchase_approval_config",
            values: {
              workspace_id: wsId, dealer_id: scope || null, doc_type: p.docType, approver_roles: p.roles,
            },
          }),
        );
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["purchase_approval_config", wsId] }); toast.success("Saved"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  return (
    <div>
      <PageHeader
        title="Purchases Settings"
        subtitle="Numbering prefixes and approval roles per dealer"
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Scope:</span>
            <select
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="">Workspace default</option>
              {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
            </select>
          </div>
        }
      />
      <div className="p-4 sm:p-6 space-y-6">
        <section className="glass rounded-2xl p-4 shadow-card">
          <h2 className="text-sm font-semibold mb-3">Numbering</h2>
          <p className="text-xs text-muted-foreground mb-3">
            {scope ? "Overrides workspace default for the selected dealer. Leave empty to fall back." : "Applies workspace-wide unless a dealer overrides it."}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {DOC_LIST.map((d) => {
              const row = scopedNum.get(d.key);
              return (
                <NumberRow
                  key={d.key}
                  label={d.singular}
                  defaultPrefix={d.prefixDefault}
                  row={row}
                  onSave={(prefix, next_seq) => saveNumber.mutate({ docType: d.key, prefix, next_seq })}
                />
              );
            })}
          </div>
        </section>

        <section className="glass rounded-2xl p-4 shadow-card">
          <h2 className="text-sm font-semibold mb-3">Approvers</h2>
          <p className="text-xs text-muted-foreground mb-3">
            Select which roles are allowed to approve each stage. Admins always can.
          </p>
          <div className="space-y-3">
            {DOC_LIST.map((d) => {
              const row = scopedApp.get(d.key);
              return (
                <ApprovalRow
                  key={d.key}
                  label={d.singular}
                  row={row}
                  onSave={(roles) => saveApproval.mutate({ docType: d.key, roles })}
                />
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function NumberRow({ label, defaultPrefix, row, onSave }: {
  label: string; defaultPrefix: string; row: NumberCfg | null | undefined;
  onSave: (prefix: string, next_seq: number) => void;
}) {
  const [prefix, setPrefix] = useState(row?.prefix ?? defaultPrefix);
  const [seq, setSeq] = useState(row?.next_seq ?? 1);
  return (
    <div className="rounded-lg border border-glass-border p-3 space-y-2">
      <div className="text-sm font-medium">{label}</div>
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <label className="text-xs text-muted-foreground">Prefix</label>
          <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} className="h-9" />
        </div>
        <div className="w-28">
          <label className="text-xs text-muted-foreground">Next #</label>
          <Input type="number" min={1} value={seq} onChange={(e) => setSeq(Number(e.target.value) || 1)} className="h-9" />
        </div>
        <Button size="sm" className="self-end" onClick={() => onSave(prefix, seq)}>
          <Save className="h-3.5 w-3.5" /> Save
        </Button>
      </div>
      <div className="text-[11px] text-muted-foreground font-mono">
        Preview: {prefix}{String(seq).padStart(4, "0")}
      </div>
    </div>
  );
}

function ApprovalRow({ label, row, onSave }: {
  label: string; row: ApprovalCfg | null | undefined;
  onSave: (roles: AppRole[]) => void;
}) {
  const [roles, setRoles] = useState<AppRole[]>(row?.approver_roles ?? []);
  function toggle(r: AppRole) {
    setRoles((rs) => rs.includes(r) ? rs.filter((x) => x !== r) : [...rs, r]);
  }
  return (
    <div className="rounded-lg border border-glass-border p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-sm font-medium">{label}</div>
        <Button size="sm" onClick={() => onSave(roles)}>
          <Save className="h-3.5 w-3.5" /> Save
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {ALL_ROLES.map((r) => {
          const active = roles.includes(r);
          return (
            <button
              key={r}
              type="button"
              onClick={() => toggle(r)}
              className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                active
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-transparent border-glass-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {r.replace(/_/g, " ")}
            </button>
          );
        })}
      </div>
    </div>
  );
}
