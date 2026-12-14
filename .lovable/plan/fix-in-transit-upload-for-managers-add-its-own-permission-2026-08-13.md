# Fix In-Transit upload for managers + add its own permission

## What I confirmed

- The permission "Manage purchase data" (`purchases.data.manage`) is already ON for Admin, Senior Manager, General Manager and Manager in Honda — so the button appearing for managers is correct.
- The import itself fails for everyone except Admin. Cause: the import runs under the signed-in user's own rights and, as part of creating the purchase, it has to take the next document number from the purchase numbering settings. Writing to those settings is restricted to Admin only, so a manager's upload stops there with an error, while an Admin's goes through.

## Plan

1. **Make document numbering work for any allowed member**
   - The numbering routine will run with elevated rights internally, after checking the caller is a member of the company. The numbering settings page stays Admin-only for editing; only the automatic "next number" step is allowed for others.

2. **Give In-Transit upload its own switch in Roles & Permissions**
   - Add a new permission under Purchases: "Upload in-transit stock file".
   - Defaults: on for Senior Manager, General Manager and Manager; off for Executive, Officer and Staff. Admin always allowed.
   - Backfill existing companies so anyone who currently has "Manage purchase data" also gets the new permission — nobody loses access.

3. **Enforce it in both places**
   - The upload action on Purchases → In Transit is shown/enabled based on the new permission.
   - The database import routine checks the same new permission (falling back to the existing one) before writing, so it cannot be bypassed.

4. **Show real errors**
   - When an import is refused or fails, display the actual reason (permission, duplicate frame/engine, missing catalog link) instead of a generic "failed" message.

## Verification

- Sign in as Manager and General Manager and upload an all-new transit file — units appear as In Transit for the correct dealer.
- Turn the new permission off for Manager in Roles & Permissions and confirm the upload button disappears and a direct attempt is refused.
- Re-upload the same file and confirm it is reported as already imported, not failed.

## Technical notes

- `public.next_purchase_number` becomes `SECURITY DEFINER` with `search_path = public`, keeping its existing membership check.
- New permission key `purchases.transit.upload` added to `src/lib/roles.ts` (defaults + migration backfill into `role_permissions`).
- `public.import_supplier_vehicle_units` permission check updated to accept `purchases.transit.upload` or `purchases.data.manage`.
- `purchases.in-transit.tsx` / `SupplierImportDialog.tsx` gate on the new key and surface the RPC error message.
