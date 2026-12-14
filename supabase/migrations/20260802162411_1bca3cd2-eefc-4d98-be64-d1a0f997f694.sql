CREATE UNIQUE INDEX IF NOT EXISTS employees_workspace_email_unique
  ON public.employees (workspace_id, lower(email))
  WHERE email IS NOT NULL AND btrim(email) <> '';