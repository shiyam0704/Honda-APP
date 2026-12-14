revoke all on function public.bh_sync() from public, anon, authenticated;
grant execute on function public.bh_sync() to service_role;