# Financier and Hypothecation as master-list dropdowns

Today Financier and Hypothecation on invoices are free-text boxes, so the same finance company gets typed several ways and dashboards split it. Make both pick-lists, managed in Settings just like Insurance Agencies.

## New settings pages

Two new pages under Settings, both styled exactly like Insurance Agencies (name, contact person, phone, Active/Inactive, per company):

- **Financiers** — the finance companies used on invoices.
- **Hypothecations** — the hypothecation names used on invoices.

Both appear as cards on the Settings page and are visible to anyone who can view/manage invoices.

## On the invoice forms

Applies to both the Add/Edit invoice form and the Convert allocation to invoice dialog, when Purchase type = Finance:

- **Financier** becomes a dropdown of active financiers, plus an **Others** entry at the end.
  - Choosing **Others** reveals a free-text "Financier name" box so an unlisted company can still be recorded.
- **Hypothecation** becomes a dropdown of active hypothecation names, plus an **Others** entry.
  - Choosing **Others** reveals a free-text "Hypothecation name" box.
- Switching Purchase type back to Cash clears all finance fields as it does today.

Existing invoices keep whatever text they already have: when an old value is not in the master list, it is shown as the selected option so editing an invoice never silently wipes the value.

## Seed both lists from existing invoice data

The new lists are not started empty — they are filled from what is already on your invoices, per company:

- **Financiers** (11 names in use today): Kotak Mahindra Prime, Shriram Finance, HDFC Bank, Muthoot Capital, Cholamandalam, L&T Financial Services, Hinduja Leyland Finance, Bandhan Bank, Bajaj Finance, Tata Capital. The 87 invoices already saved as literal "Others" stay as they are and are not added as a name.
- **Hypothecations** (22 names in use today), including Kotak Mahindra Prime, Shriram Finance, Bajaj Finance, HDFC Bank, Muthoot Capital, Cholamandalam, RBL Bank, Smart Credit India, L&T Finance, Jana Small Finance Bank, Hinduja Leyland, SMFG India Credit, Bandhan Bank, Canara Bank, Union Bank, Bank of India, Tata Capital, Karur Vysya Bank, HDB Financial Services.

Near-duplicate spellings that clearly refer to the same company (for example "KOTAK MAHINDRA PRIME LIMITED" vs "KOTAK MAHINDRA PRIME LTD", "BAJAJ FINANCE LIMITED" vs "BAJAJ  FINANCE LTD") are seeded once, and the older invoices are updated to the single agreed spelling so the finance charts stop splitting them. Blank and null values are ignored.


## Technical notes

- Migration creates `public.financiers` and `public.hypothecations` (id, workspace_id, name, contact_name, phone, active, timestamps) with GRANTs to `authenticated`/`service_role`, RLS enabled and the same workspace-member policies used by `insurance_agencies`.
- New routes `settings.financiers.tsx` and `settings.hypothecations.tsx` reuse `CrudPage` with `viewPerm: "sales.invoices.view"` / `managePerm: "sales.invoices.manage"` (matching existing invoice permission keys); cards added to `settings.index.tsx`.
- A shared hook/component (e.g. `src/components/sales/FinanceSelects.tsx`) loads both lists once and renders the dropdown + "Others" free-text pattern, mirroring the `agencyOptions` logic in `ConvertInvoiceToInsuranceDialog.tsx`.
- `sales_invoices.financier` and `hypothecation` stay text columns — the resolved name (list value or the Others text) is what gets saved, so the Invoices list, sales dashboard finance chart and exports need no change.
- Seeding runs as data SQL after the migration: `INSERT ... SELECT DISTINCT` from `sales_invoices` grouped by `workspace_id` (excluding null/blank and the literal "Others"), followed by targeted `UPDATE`s that normalise the near-duplicate spellings listed above.

