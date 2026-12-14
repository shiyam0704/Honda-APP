# Stop random sign-outs and speed up page loading

## What is causing it
- Every screen part that needs the signed-in user asks the server "who am I?" again when it opens. On a weak mobile network one of those checks can fail, and the app then treats the person as signed out and sends them to the sign-in page. That is the "automatic check out".
- Those repeated server checks also slow down every page opening.
- Company permissions and settings are re-downloaded every 60 seconds, even when nothing has changed.

## Changes
1. **Only sign out on a real sign-out** — the app reads the saved session on the phone instantly. It moves someone to the sign-in page only when they press Log out or the session has really ended. A failed network check no longer counts.
2. **One shared sign-in check** — the user is looked up once for the whole app instead of once per screen part.
3. **Fewer background downloads** — company permissions refresh every 10 minutes and when the app comes back to the screen, instead of every minute. Changes made by an admin still apply after a refresh or within 10 minutes.
4. **Keep the session alive** — the session is refreshed automatically when the phone wakes up or the app is reopened.

## Result
Employees stay signed in on mobile, and pages open faster because they skip the repeated sign-in checks.

## Technical notes
- `use-workspace.ts`: replace per-hook `supabase.auth.getUser()` with `getSession()` (local storage, no network), held in one module-level store / context shared by all consumers. Set user to null only on the `SIGNED_OUT` event; ignore transient null sessions during `TOKEN_REFRESHED`.
- `ws-bundle` query: `refetchInterval` 60s → 10 min, `staleTime` 5 min, `refetchOnWindowFocus: true` for this key only.
- `_authenticated/route.tsx` and `c_.$slug.auth.tsx`: use `getSession()` for the routing check.
- Add `visibilitychange` handler calling `supabase.auth.startAutoRefresh()` / `stopAutoRefresh()`.
- Verify: typecheck, browser check that going offline then back does not redirect to sign-in, and count fewer auth requests per page open.
