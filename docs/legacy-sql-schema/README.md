# Archived Legacy SQL Schema Reference

This directory is a **read-only historical archive** of the original PostgreSQL SQL migrations (139 files previously in `supabase/migrations/` and 1 file previously in `drizzle/migrations/`).

It is **not connected to any database** and is not executed by the application. It is preserved strictly as a schema blueprint for rebuilding the 61 tables, foreign keys, RPC behaviors, and business rules on the next database provider — including:

- Multi-tenant dealership schema (`workspaces`, `locations`, `vehicle_units`, `load_plans`, `load_plan_items`, sales pipeline, service operations, etc.)
- Dispatch retention from September 2026 onward (`20260926100750_cc516135-1714-46e1-98e6-bd88431b646a.sql`)
- Monthly completed sales archival (`20260922100148_0d07762b-0e7e-4bfb-b268-8a56006aa65b.sql`)
