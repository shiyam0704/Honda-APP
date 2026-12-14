import { createFileRoute } from "@tanstack/react-router";
import { TextField, SelectField } from "@/components/app/FormFields";
import { PurchaseDocPage } from "@/components/purchases/PurchaseDocPage";
import { ymd } from "@/lib/dashboard";

export const Route = createFileRoute("/c/$slug/purchases/requests")({
  head: () => ({ meta: [{ title: "Purchase Requests — Smart Work Plus" }] }),
  component: RequestsPage,
});

const MONTH_ABBR = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

type Fortnight = { value: string; label: string };

function fortnightAt(monthIdx: number, half: 0 | 1): Fortnight {
  const abbr = MONTH_ABBR[monthIdx];
  const full = MONTH_FULL[monthIdx];
  const prefix = half === 0 ? "first" : "second";
  const word = half === 0 ? "First" : "Second";
  return { value: `${prefix}-${abbr}`, label: `${word} of ${full}` };
}

function upcomingPeriodOptions(now = new Date()): Fortnight[] {
  const day = now.getDate();
  let month = now.getMonth();
  let half: 0 | 1 = day <= 15 ? 0 : 1;
  const out: Fortnight[] = [];
  for (let i = 0; i < 6; i++) {
    // advance one fortnight
    if (half === 0) {
      half = 1;
    } else {
      half = 0;
      month = (month + 1) % 12;
    }
    out.push(fortnightAt(month, half));
  }
  return out;
}

function optionsForRow(currentValue: string | null | undefined, taken?: Set<string>, isEditing = false): (Fortnight & { disabled?: boolean })[] {
  const base = upcomingPeriodOptions();
  const withStatus = base.map((o) => ({
    ...o,
    disabled: taken?.has(o.value) && (!isEditing || o.value !== currentValue),
    label: taken?.has(o.value) && (!isEditing || o.value !== currentValue) ? `${o.label} — approved request exists` : o.label,
  }));
  if (currentValue && !base.some((o) => o.value === currentValue)) {
    return [{ value: currentValue, label: currentValue }, ...withStatus];
  }
  return withStatus;
}

function RequestsPage() {
  return (
    <PurchaseDocPage
      docType="request"
      showLoadPrevious
      extraFieldsInitial={(r) => ({
        period: r?.period ?? upcomingPeriodOptions()[0].value,
        date: r?.date ?? ymd(new Date()),
        remark: r?.remark ?? "",
        status: r?.status ?? "draft",
      })}
      renderExtraFields={(s, set, ctx) => (
        <>
          <SelectField
            label="Period *"
            value={s.period}
            onChange={(v) => set({ period: v })}
            options={optionsForRow(s.period as string | null | undefined, ctx?.takenPeriods, ctx?.isEditing)}
          />
          <TextField label="Date *" type="date" value={s.date} onChange={(v) => set({ date: v })} required />
        </>
      )}
    />
  );
}
