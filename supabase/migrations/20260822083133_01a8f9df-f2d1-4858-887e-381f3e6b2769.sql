CREATE OR REPLACE FUNCTION public.assert_transfer_member(_ws uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
     WHERE m.workspace_id = _ws AND m.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Not allowed for this company';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.assert_transfer_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_transfer_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.post_stock_transfer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dispatch_stock_transfer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_stock_transfer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_stock_transfer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_stock_transfer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_stock_transfer(uuid) TO authenticated;