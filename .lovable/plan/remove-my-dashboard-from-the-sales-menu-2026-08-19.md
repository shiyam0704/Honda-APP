# Remove "My Dashboard" from the Sales menu

My Dashboard stays as a top-level sidebar item only; it is removed from the Sales landing page tiles.

## Change

- `src/routes/c.$slug/sales.index.tsx`: delete the `my-dashboard` tile (and its now-unused `UserRound` icon import and the `dashboard.self` exception in the permission filter, so the tile list filters purely by permission).
- No change to `src/lib/nav.ts` — the top-level "My Dashboard" entry and its route permission stay exactly as they are, so the page and its sidebar link keep working.

## Installed apps

Installed company apps load the live site, so they pick this up automatically once the app is published. Users may need to close and reopen the installed app once to clear the cached page.
