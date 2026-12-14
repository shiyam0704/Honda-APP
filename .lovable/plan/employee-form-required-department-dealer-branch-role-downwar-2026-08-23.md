# Employee form: required Department / Dealer / Branch / Role + downward-only roles

## 1. No blank "—" in the employee form

On Employees → Basic Details, the add/edit form currently lets Department, Dealer, Branch and Role sit on a blank "—" option, so employees can be saved with no department or location.

Changes:

- **Department** — no "—" option. Shows "Select department" as a non-selectable placeholder and is required; if the company has exactly one department it is preselected.
- **Dealer and Branch** — no "—" option; both required. The first available dealer (and its first branch) is preselected, and a manager whose scope is locked to one dealer/branch gets those preselected as today.
- **Role** — no "—" option when the Login Access section is shown. Defaults to the lowest role (Staff) for a new employee, so a login is never created with an empty role.
- Saving is blocked with a clear message if Department, Dealer, Branch or Role is empty (for example when the company has no departments or branches set up yet) instead of writing an incomplete record.

Existing employees that already have blanks are not changed automatically — the missing value simply has to be picked the next time that employee is edited.

## 2. Role can only be given downward

A user may only assign roles strictly **below their own** level. Order, highest to lowest: Admin, Senior Manager, General Manager, Manager, Executive, Officer, Staff.

| Signed-in user | Can assign |
| --- | --- |
| Admin | Senior Manager → Staff |
| Senior Manager | General Manager → Staff |
| General Manager | Manager → Staff |
| Manager | Executive, Officer, Staff |
| Executive and below | no role assignment (Login Access section stays hidden) |

- The Role dropdown only lists allowed roles; Admin remains unassignable for everyone (as today).
- When editing an employee whose current role is at or above the signed-in user's level, the role is shown read-only and cannot be changed or downgraded.
- The same rule is applied on save and on the employee import, so a higher role cannot be set by editing the request or the spreadsheet.

## Technical notes

- `src/lib/roles.ts`: add `ROLE_RANK` (admin 0 → staff 6) and a helper `assignableRolesFor(role: AppRole | null)` returning `ASSIGNABLE_ROLES` filtered to ranks strictly greater than the caller's rank.
- `src/routes/c.$slug/employees.basic.tsx`:
  - `roleOptions` from `assignableRolesFor(role)` (role from `useWorkspace()`); `canAssignRole` additionally requires a non-empty list.
  - Department `SelectField` gets `allowEmpty={false}` plus a disabled placeholder option; auto-select when only one department exists.
  - `DealerBranchSelect` gets `required noEmpty` (props already supported).
  - Role `SelectField` gets `allowEmpty={false}`; default `role` in `formInitial` for a new record is `"staff"`; existing higher-or-equal role renders as static text.
  - Guard in `onAfterSave` (and before the row upsert via `transformPayload`-adjacent validation) throwing a readable error when a required field is missing or the chosen role outranks the caller.
- `src/lib/employees-xlsx.ts`: reject role values that the importing user is not allowed to assign, in addition to the existing `admin` rejection.

## Verification

- Add an employee as a Manager: Role dropdown lists only Executive, Officer, Staff; Department/Dealer/Branch come pre-filled with no "—".
- Try saving with department cleared in a company with several departments: save is blocked with a message.
