Make sign-out visible in mobile view

Current state
- The workspace shell (`src/routes/c.$slug.tsx`) renders a desktop sidebar that contains a "Sign out" button at the bottom.
- On mobile, it renders a fixed bottom nav with up to 4 primary tabs + a "More" tab that opens the same sidebar drawer.
- The sign-out button is therefore hidden behind two taps: "More" → scroll to the bottom of the drawer. When a user has 4 or fewer allowed top-level modules, the "More" tab is not rendered at all, making sign-out completely unreachable on mobile.

Goal
- Provide a one-tap, always-visible sign-out option in the mobile layout without removing the desktop sidebar sign-out.

Changes
1. Add a mobile header action.
   - In the existing mobile header (currently showing only the company mark and dealer/branch name), add a right-side icon button using a user/avatar icon.
   - Tapping it opens a small bottom sheet or dropdown menu that shows:
     - signed-in email,
     - current role,
     - workspace name,
     - a red/primary "Sign out" button.
2. Keep the bottom nav focused on navigation.
   - Do not replace the "More" tab with sign-out; keep the current 4+More pattern for module access.
   - The new sign-out action lives in the top bar, so it is visible on every page regardless of how many modules the user has.
3. Reuse existing logout logic.
   - Use the existing `logout()` function in `src/routes/c.$slug.tsx` (cancel queries, clear cache, `supabase.auth.signOut()`, redirect to `/c/$slug/auth`).
   - No server-side or permission changes are required.
4. Use project UI components.
   - Use the existing `Sheet` or `DropdownMenu` primitives (`src/components/ui/sheet.tsx`, `src/components/ui/dropdown-menu.tsx`) and Lucide `User` / `LogOut` icons.
   - Ensure dark-mode readability by using the project's semantic tokens (`bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`).

Verification
- Open the preview in mobile viewport and confirm:
  - a user/profile icon appears in the top mobile header,
  - tapping it opens a menu with the sign-out option,
  - sign-out redirects to the company sign-in page.
