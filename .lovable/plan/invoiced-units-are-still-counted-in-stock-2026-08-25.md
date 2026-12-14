# Invoiced units are still counted in stock

## What the data shows

10 vehicles invoiced today are still sitting in stock. Their invoices are live (TN14000226V02186-02192, TN14BA0226V00224/225, TN14BB0226V00345), but each unit still reads **allocated / Available** with no sold date. Since an allocated unit is deliberately counted as live stock (it is still in the yard until it is sold), these bikes never dropped out of the available count.

Older invoiced units are fine — they were corrected by hand. Exactly these 10 are wrong, i.e. every invoice raised since the current invoice flow went in.

## Why it happens

When an invoice is saved (from the allocation dialog, the booking dialog, or the Invoices page), the app closes the allocation, booking and lead, and stamps the sold dealer/branch on the unit — but it never changes the unit's own status. So the unit stays "allocated" and keeps counting as stock.

## Fix

1. **Mark the unit sold at invoice time.** Whenever an invoice is created (any of the three paths), the linked unit is set to Sold, with the sold date taken from the invoice date and the sold branch stamped as today.
2. **Reverse on cancel/delete.** Cancelling or deleting the invoice already returns the unit to stock; that path keeps working and clears the sold date.
3. **Safety net in the stock views.** A unit carrying a live invoice is excluded from available stock even if its status was never updated, so a missed status can no longer inflate the count.
4. **Repair the 10 units** from today so the stock figures are correct immediately.

## Technical notes

- `src/lib/invoice-status.ts`: `closeUpstreamForInvoice` also updates `vehicle_units` for the unit (`vehicle_status`/`physical_status` = `Sold`, `sold_date` = invoice date). Called already by `ConvertAllocationToInvoiceDialog`, `ConvertBookingToInvoiceDialog` and `sales.invoices.tsx`, so all paths are covered; `releaseInvoiceUnit` already handles the rollback (add `sold_date: null` clearing is already there).
- Stock screens (`CurrentStockView`, `stocks.dashboard`, `stocks.aged`) pull the set of `vehicle_unit_id`s with a non-cancelled invoice once per workspace and drop them from the availability filter, alongside the existing `isAvailable()` check.
- Data fix: `UPDATE public.vehicle_units SET vehicle_status='Sold', physical_status='Sold', sold_date=<invoice_date>` for the 10 ids joined to their live invoice. No schema change.
