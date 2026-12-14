import { createFileRoute } from "@tanstack/react-router";
import { Building2 } from "lucide-react";
import { CrudPage } from "@/components/app/CrudPage";
import { TextField } from "@/components/app/FormFields";

interface Department { id: string; name: string; head: string | null }

export const Route = createFileRoute("/c/$slug/settings/departments")({
  head: () => ({ meta: [{ title: "Departments — Smart Work Plus" }] }),
  component: DeptPage,
});

function DeptPage() {
  return (
    <CrudPage<Department>
      title="Departments"
      subtitle="Company org structure"
      icon={Building2}
      table="departments"
      viewPerm="departments.view"
      managePerm="departments.manage"
      columns={[
        { header: "Name", cell: (r) => <span className="font-medium">{r.name}</span>, sortValue: (r) => r.name },
        { header: "Head", cell: (r) => <span className="text-xs">{r.head ?? "—"}</span>, sortValue: (r) => r.head ?? "" },
      ]}
      formInitial={(r) => ({ name: r?.name ?? "", head: r?.head ?? "" })}
      renderForm={(s, set) => (
        <>
          <TextField label="Name" value={s.name} onChange={(v) => set({ name: v })} required />
          <TextField label="Head (name)" value={s.head} onChange={(v) => set({ head: v })} />
        </>
      )}
    />
  );
}
