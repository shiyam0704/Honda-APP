ALTER TABLE public.stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_status_chk;

UPDATE public.stock_transfers SET status = 'received' WHERE status = 'posted';

ALTER TABLE public.stock_transfers
  ADD CONSTRAINT stock_transfers_status_chk
  CHECK (status = ANY (ARRAY['draft'::text, 'in_transit'::text, 'received'::text, 'cancelled'::text]));