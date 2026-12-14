import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Users } from "lucide-react";
import { CrudPage } from "@/components/app/CrudPage";
import { TextField, SelectField, TextArea } from "@/components/app/FormFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { useWorkspaceFormat } from "@/lib/format";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";

interface Customer {
  id: string;
  workspace_id: string;
  dealer_id: string | null;
  name: string;
  mobile: string | null;
  alt_mobile: string | null;
  email: string | null;
  gender: string | null;
  date_of_birth: string | null;
  marriage_date: string | null;
  relative_name: string | null;
  relation: string | null;
  customer_category: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country: string | null;
  temp_address_line1: string | null;
  temp_address_line2: string | null;
  temp_city: string | null;
  temp_state: string | null;
  temp_zip: string | null;
  notes: string | null;
}

const GENDERS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
];

const RELATIONS = [
  { value: "S/O", label: "S/O — Son of" },
  { value: "D/O", label: "D/O — Daughter of" },
  { value: "W/O", label: "W/O — Wife of" },
  { value: "C/O", label: "C/O — Care of" },
];

export const Route = createFileRoute("/c/$slug/sales/customers")({
  head: () => ({
    meta: [
      { title: "Customers — Smart Work Plus" },
      { name: "description", content: "Customer master with contact, birthday and anniversary details for sales." },
      { property: "og:title", content: "Customers — Smart Work Plus" },
      { property: "og:description", content: "Customer master with contact, birthday and anniversary details." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CustomersPage,
});

function CustomersPage() {
  const { currentWorkspace } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { formatDate } = useWorkspaceFormat();
  const { dealers, byId } = useLocations(wsId);
  const dealerOptions = useMemo(
    () => dealers.map((d) => ({ value: d.id, label: locationLabel(d) })),
    [dealers],
  );

  return (
    <CrudPage<Customer>
      title="Customers"
      subtitle="Customer master — contact, birthday, anniversary & address"
      icon={Users}
      table="customers"
      viewPerm="sales.customers.view"
      managePerm="sales.customers.manage"
      columns={[
        { header: "Name", cell: (r) => <span className="font-medium">{r.name}</span>, sortValue: (r) => r.name },
        { header: "Mobile", cell: (r) => <span className="font-mono text-xs">{r.mobile ?? "—"}</span>, sortValue: (r) => r.mobile ?? "" },
        { header: "Birthday", cell: (r) => <span className="text-xs">{r.date_of_birth ? formatDate(r.date_of_birth) : "—"}</span>, sortValue: (r) => r.date_of_birth ?? "" },
        { header: "Anniversary", cell: (r) => <span className="text-xs">{r.marriage_date ? formatDate(r.marriage_date) : "—"}</span>, sortValue: (r) => r.marriage_date ?? "" },
        { header: "City", cell: (r) => <span className="text-xs">{r.city ?? "—"}</span>, sortValue: (r) => r.city ?? "" },
        { header: "Category", cell: (r) => <span className="text-xs">{r.customer_category ?? "—"}</span>, sortValue: (r) => r.customer_category ?? "" },
        {
          header: "Dealer",
          cell: (r) => {
            const d = r.dealer_id ? byId.get(r.dealer_id) : null;
            return <span className="text-xs">{d ? locationLabel(d) : "—"}</span>;
          },
          sortValue: (r) => {
            const d = r.dealer_id ? byId.get(r.dealer_id) : null;
            return d ? locationLabel(d) : "";
          },
        },
      ]}
      transformPayload={(s) => {
        const out: Record<string, unknown> = { ...s };
        for (const k of ["dealer_id", "date_of_birth", "marriage_date"]) {
          if (!out[k]) out[k] = null;
        }
        return out;
      }}
      formInitial={(r) => ({
        name: r?.name ?? "",
        mobile: r?.mobile ?? "",
        alt_mobile: r?.alt_mobile ?? "",
        email: r?.email ?? "",
        gender: r?.gender ?? "",
        date_of_birth: r?.date_of_birth ?? "",
        marriage_date: r?.marriage_date ?? "",
        relative_name: r?.relative_name ?? "",
        relation: r?.relation ?? "",
        customer_category: r?.customer_category ?? "",
        dealer_id: r?.dealer_id ?? "",
        address_line1: r?.address_line1 ?? "",
        address_line2: r?.address_line2 ?? "",
        city: r?.city ?? "",
        state: r?.state ?? "",
        zip: r?.zip ?? "",
        country: r?.country ?? "",
        temp_address_line1: r?.temp_address_line1 ?? "",
        temp_address_line2: r?.temp_address_line2 ?? "",
        temp_city: r?.temp_city ?? "",
        temp_state: r?.temp_state ?? "",
        temp_zip: r?.temp_zip ?? "",
        notes: r?.notes ?? "",
      })}
      renderForm={(s, set) => (
        <>
          <TextField label="Customer name" value={s.name} onChange={(v) => set({ name: v })} required />
          <TextField label="Mobile" value={s.mobile} onChange={(v) => set({ mobile: v })} />
          <TextField label="Alternate mobile" value={s.alt_mobile} onChange={(v) => set({ alt_mobile: v })} />
          <TextField label="Email" type="email" value={s.email} onChange={(v) => set({ email: v })} />
          <SelectField label="Gender" value={s.gender} onChange={(v) => set({ gender: v })} options={GENDERS} />
          <TextField label="Date of birth" type="date" value={s.date_of_birth} onChange={(v) => set({ date_of_birth: v })} />
          <TextField label="Marriage date" type="date" value={s.marriage_date} onChange={(v) => set({ marriage_date: v })} />
          <SelectField label="Relation" value={s.relation} onChange={(v) => set({ relation: v })} options={RELATIONS} />
          <TextField label="Relative name" value={s.relative_name} onChange={(v) => set({ relative_name: v })} />
          <TextField label="Customer category" value={s.customer_category} onChange={(v) => set({ customer_category: v })} />
          <SelectField label="Dealer" value={s.dealer_id} onChange={(v) => set({ dealer_id: v })} options={dealerOptions} />

          <div className="pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Permanent address</div>
          <TextField label="Address line 1" value={s.address_line1} onChange={(v) => set({ address_line1: v })} />
          <TextField label="Address line 2" value={s.address_line2} onChange={(v) => set({ address_line2: v })} />
          <TextField label="City" value={s.city} onChange={(v) => set({ city: v })} />
          <TextField label="State" value={s.state} onChange={(v) => set({ state: v })} />
          <TextField label="Zip / PIN" value={s.zip} onChange={(v) => set({ zip: v })} />
          <TextField label="Country" value={s.country} onChange={(v) => set({ country: v })} />

          <div className="pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Temporary address</div>
          <TextField label="Address line 1" value={s.temp_address_line1} onChange={(v) => set({ temp_address_line1: v })} />
          <TextField label="Address line 2" value={s.temp_address_line2} onChange={(v) => set({ temp_address_line2: v })} />
          <TextField label="City" value={s.temp_city} onChange={(v) => set({ temp_city: v })} />
          <TextField label="State" value={s.temp_state} onChange={(v) => set({ temp_state: v })} />
          <TextField label="Zip / PIN" value={s.temp_zip} onChange={(v) => set({ temp_zip: v })} />

          <TextArea label="Notes" value={s.notes} onChange={(v) => set({ notes: v })} />
        </>
      )}
    />
  );
}
