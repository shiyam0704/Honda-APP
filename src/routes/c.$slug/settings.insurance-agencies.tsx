import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { CrudPage } from "@/components/app/CrudPage";
import { SelectField, TextField } from "@/components/app/FormFields";

interface Agency {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  active: boolean;
}

export const Route = createFileRoute("/c/$slug/settings/insurance-agencies")({
  head: () => ({ meta: [{ title: "Insurance Agencies — Smart Work Plus" }] }),
  component: AgenciesPage,
});

function AgenciesPage() {
  return (
    <CrudPage<Agency>
      title="Insurance Agencies"
      subtitle="Agencies available when converting an invoice to insurance"
      icon={ShieldCheck}
      table="insurance_agencies"
      viewPerm="sales.insurance.view"
      managePerm="sales.insurance.manage"
      stableGroup={(r) => (r.active ? 0 : 1)}
      rowClassName={(r) => (r.active ? "" : "opacity-60")}
      columns={[
        { header: "Agency", cell: (r) => <span className="font-medium">{r.name}</span>, sortValue: (r) => r.name },
        { header: "Contact", cell: (r) => <span className="text-xs">{r.contact_name ?? "—"}</span>, sortValue: (r) => r.contact_name ?? "" },
        { header: "Phone", cell: (r) => <span className="text-xs">{r.phone ?? "—"}</span>, sortValue: (r) => r.phone ?? "" },
        {
          header: "Status",
          cell: (r) => (
            <span className={`text-xs ${r.active ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
              {r.active ? "Active" : "Inactive"}
            </span>
          ),
          sortValue: (r) => (r.active ? 1 : 0),
        },
      ]}
      formInitial={(r) => ({
        name: r?.name ?? "",
        contact_name: r?.contact_name ?? "",
        phone: r?.phone ?? "",
        active: r ? (r.active ? "yes" : "no") : "yes",
      })}
      transformPayload={(s) => ({
        name: String(s.name ?? "").trim(),
        contact_name: String(s.contact_name ?? "").trim() || null,
        phone: String(s.phone ?? "").trim() || null,
        active: s.active !== "no",
      })}
      renderForm={(s, set) => (
        <>
          <TextField label="Agency name" value={s.name} onChange={(v) => set({ name: v })} required />
          <TextField label="Contact person" value={s.contact_name} onChange={(v) => set({ contact_name: v })} />
          <TextField label="Phone" value={s.phone} onChange={(v) => set({ phone: v })} />
          <SelectField
            label="Status"
            value={s.active}
            allowEmpty={false}
            onChange={(v) => set({ active: v })}
            options={[
              { value: "yes", label: "Active" },
              { value: "no", label: "Inactive" },
            ]}
          />
        </>
      )}
    />
  );
}
