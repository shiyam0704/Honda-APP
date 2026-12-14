# Capture Lead form: cascading model → variant → colour, and required Dealer/Branch/Executive

## What changes

1. **Colour follows the chosen variant.** Today Model narrows Variant, but the Colour list shows every active colour in the company. Colour will be limited to the colours that actually exist as active products for the selected model + variant. With no model/variant chosen yet, Colour stays disabled with a hint to pick a model first. Changing model or variant clears a colour that is no longer valid.

2. **Dealer, Branch and Executive become required, with no blank "—" option.** All three drop-downs open pre-filled:
   - Dealer / Branch: the signed-in user's own dealer and branch; if the user's scope leaves exactly one dealer (or one branch under that dealer), that one is selected automatically.
   - Executive: the signed-in employee, as today; executives remain locked to their own name.
   The form cannot be saved with any of the three empty, and each shows a `*` in its label.

   When a manager can genuinely choose between several dealers/branches and none can be inferred, the field starts on the first option in the list rather than a blank dash.

## Technical notes

- `src/components/sales/LeadCaptureDialog.tsx`
  - New memo for colour options: read products for the workspace (reuse `useVehicleCatalog` plus a products query keyed by workspace) and build a `variant_id -> Set<colour_id>` / `model_id -> Set<colour_id>` map from active products; fall back to the model-level set when a variant is not picked. Disable the Colour select until a model is set.
  - On model/variant change, reset `colour_id` when it is not in the new allowed set.
  - Validate `dealer_id`, `location_id`, `followed_by` in the save mutation (toast on missing) and mark labels required.
- `src/components/app/DealerBranchFields.tsx`: add an optional prop (e.g. `noEmpty`) that passes `allowEmpty={false}` to both `SelectField`s and auto-selects the single available dealer/branch; used only by the lead dialog so other pages keep the "—" option.
- `src/components/app/SalesEmployeeField.tsx`: accept an optional `required` flag that renders the label with `*` and sets `allowEmpty={false}`.
