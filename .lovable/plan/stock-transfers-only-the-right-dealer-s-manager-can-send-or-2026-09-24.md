# Stock transfers: only the right dealer's manager can send or receive

## What changes
- **Create / Dispatch / Cancel a transfer** — only a Manager or General Manager of the **sending** dealer (e.g. a BH manager can only send BH bikes, to AH or a BH branch).
- **Receive a transfer** — only a Manager or General Manager of the **receiving** dealer (a BH to AH transfer can only be received by an AH manager, not the BH manager).
- Executives, Officers and Staff can view transfers but cannot send or receive.
- Admin and Senior Manager keep full access, so they can fix mistakes.
- A manager's dealer comes from their Employees record. A manager with no dealer set cannot send or receive until one is added.

## On screen
- In the "From" box, a manager can only pick their own dealer, and the bike search shows only that dealer's stock.
- The Receive button shows only to managers of the receiving dealer. The sending side sees "Waiting for AH to receive".
- Dispatch/Cancel buttons show only to the sending dealer's managers.
- If someone tries anyway, they get a clear message such as "Only AH managers can receive this transfer".

## Technical details
- New security-definer helper `private.can_manage_dealer(ws, dealer)`: true for admin/platform_admin/senior_manager; true for manager/general_manager when `my_dealer(ws)` = dealer.
- Add checks to `dispatch_stock_transfer` and `cancel_stock_transfer` (source dealer) and `post_stock_transfer` (destination dealer), raising readable exceptions.
- Tighten INSERT/UPDATE policies on `stock_transfers` and `stock_transfer_items` so only source-dealer managers can create or edit drafts.
- `stocks.transfers.tsx`: load the current user's role and dealer, lock the From dealer, filter unit search, and hide or show Dispatch/Receive/Cancel accordingly.
- Verify by signing in as a BH manager and an AH manager.
