REVOKE EXECUTE ON FUNCTION public.can_manage_transfer_dealer(uuid,uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.transfer_dealer_label(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.assert_transfer_side(uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_stock_transfer_guard() FROM PUBLIC, anon, authenticated;