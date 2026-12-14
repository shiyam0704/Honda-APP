# Employee sign-in stays on the company URL

## Problem

When an employee opens `https://smsit.store/c/sms` and is not signed in, the app sends them to the company sign-in page but then loses track of where they were going. After a successful sign-in they land on a generic dashboard route, and if anything about the workspace lookup fails they fall back to the platform admin login at `/auth` — which is not for employees.

Two confirmed causes:

1. **No intended-destination memory.** The company shell redirects to the sign-in page without recording the page the employee originally requested, so there is nothing to return to after login.
2. **Company access is never verified against the URL.** The company sign-in page currently signs the user in and jumps to `/c/<slug>/dashboard` without checking that this user actually belongs to the company in the URL (the membership check is commented out). The workspace record itself is only readable by members, so a user who signed in at the wrong company URL ends up with an empty workspace and the "not a member" screen instead of a clear message.

## What will change

**1. Remember where the employee was going**

- The company shell adds the requested path as a `redirect` value when sending an unauthenticated visitor to `/c/<slug>/auth`.
- After a successful sign-in, the employee is sent back to that exact page (validated to be inside the same `/c/<slug>` area), defaulting to that company's dashboard.
- Signing out returns to the same company sign-in page (already the behaviour) and clears the stored destination.

**2. Map the signed-in user to the company in the URL before granting access**

- On sign-in, the app checks membership of the company named by the slug:
  - **Member (any role) or platform admin** → continue to the intended page.
  - **Not a member, but a member of other companies** → stay on the sign-in page with a clear message ("This account does not have access to <Company>") and, when there is exactly one company they can use, offer a direct link to it. The session is signed out so no half-logged-in state remains.
  - **No memberships at all** → message asking them to contact their admin; session signed out.
- The company shell performs the same mapping on every load, so a bookmarked deep link by a non-member shows the access message rather than the ambiguous "No workspace yet" card.

**3. Never bounce an employee to the platform admin login**

- Every redirect on a `/c/<slug>` page (unauthenticated, session expiry, access denied, sign out) goes to `/c/<slug>/auth`. The platform login `/auth` remains reachable only by typing it directly.
- The distinction between "company does not exist" and "you don't have access to this company" is made explicit, because the two currently look the same.

## Technical notes

- The membership lookup runs through a server function using the security-definer path (same approach as the existing `get_workspace_branding` used by the company sign-in page), because `workspaces` and `workspace_members` are readable only by existing members under RLS — a non-member cannot tell "missing" from "no access" using client queries alone.
- Files touched: `src/routes/c.$slug.tsx` (redirect with intended path, access-denied state), `src/routes/c_.$slug.auth.tsx` (re-enable membership verification, honour `redirect`), `src/hooks/use-workspace.ts` (distinguish missing company vs access denied), and a small addition to `src/lib/branding.functions.ts` or a sibling server function for the slug-to-membership check.
- Employee logins already create `workspace_members` rows when provisioned from the employees page, so re-enabling the check does not lock out existing employees; platform admins keep universal access.
- No database schema changes, and the `redirect` value is restricted to same-origin paths under the current company slug.
