import { createFileRoute } from "@tanstack/react-router";
import { TextField } from "@/components/app/FormFields";
import { PurchaseDocPage } from "@/components/purchases/PurchaseDocPage";
import { ymd } from "@/lib/dashboard";

export const Route = createFileRoute("/c/$slug/purchases/orders")({
  head: () => ({ meta: [{ title: "Purchase Orders — Smart Work Plus" }] }),
  component: OrdersPage,
});

function OrdersPage() {
  return (
    <PurchaseDocPage
      docType="order"
      extraFieldsInitial={(r) => ({
        supplier: r?.supplier ?? "",
        date: r?.date ?? ymd(new Date()),
        remark: r?.remark ?? "",
        status: r?.status ?? "draft",
        load_plan_id: r?.load_plan_id ?? null,
        purchase_request_id: r?.purchase_request_id ?? null,
      })}

      renderExtraFields={(s, set) => (
        <>
          <TextField label="Supplier *" value={s.supplier} onChange={(v) => set({ supplier: v })} required />
          <TextField label="Date *" type="date" value={s.date} onChange={(v) => set({ date: v })} required />
        </>
      )}
    />
  );
}
