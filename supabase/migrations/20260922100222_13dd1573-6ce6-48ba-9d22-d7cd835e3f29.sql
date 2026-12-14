REVOKE EXECUTE ON FUNCTION public.archive_completed_sales(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_completed_sales(uuid) TO service_role;