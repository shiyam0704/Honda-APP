# Insurance status meaning + data correction

## Status definitions
- **Applied** — papers submitted to the agency, policy not yet issued (no policy number yet).
- **Active** — policy issued (policy number available).
- **Cancelled** — policy cancelled.

## What changes

1. **Data correction**: all 325 existing insurance records currently sit in "Applied" and every one of them already has a policy number. They will be set to **Active**.
2. **New entries from an invoice**: when converting an invoice to insurance, the record defaults to **Active** if a policy number is entered, otherwise **Applied**.
3. **Editing**: if a record in "Applied" is later saved with a policy number, it flips to **Active** automatically (manual override to Cancelled always respected).
4. **Wording**: short helper text under the status field explaining the three meanings, so users pick correctly.
5. Registration (Register button) continues to work from any non-cancelled policy — no change to the pipeline.

## Technical notes
- Data update on `public.sales_insurances`: `status = 'active'` where status = 'applied' and policy_number is present.
- `src/components/sales/ConvertInvoiceToInsuranceDialog.tsx`: derive status from policy number instead of hardcoding `"applied"`.
- `src/routes/c.$slug/sales.insurance.tsx`: same derivation in the form payload, plus status help text; STATUS list unchanged.
