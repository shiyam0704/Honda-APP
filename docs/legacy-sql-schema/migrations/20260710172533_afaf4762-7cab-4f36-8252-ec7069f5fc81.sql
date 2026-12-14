
REVOKE ALL ON FUNCTION public.next_purchase_number(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_purchase_number(uuid, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.post_purchase_stock_delta(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.trg_purchase_stock_posting() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_purchase_delete_reverse() FROM PUBLIC, anon, authenticated;
