CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('high','medium','low')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed')),
  due_date date,
  due_time time,
  recurrence jsonb,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  assigned_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tasks_ws_due_idx ON public.tasks (workspace_id, due_date);
CREATE INDEX tasks_ws_assigned_idx ON public.tasks (workspace_id, assigned_to);
CREATE INDEX tasks_ws_creator_idx ON public.tasks (workspace_id, created_by);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT ALL ON public.tasks TO service_role;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.task_visible(_ws uuid, _assigned uuid, _creator uuid, _dept uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT private.is_workspace_member(auth.uid(), _ws)
     AND (
       private.scope_level(_ws) <> 'own'
       OR _creator = auth.uid()
       OR (_assigned IS NOT NULL AND _assigned = private.my_employee(_ws))
       OR (_dept IS NOT NULL AND _dept = (
             SELECT e.department_id FROM public.employees e
             WHERE e.id = private.my_employee(_ws)))
     )
$$;

CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated
  USING (private.task_visible(workspace_id, assigned_to, created_by, department_id));

CREATE POLICY tasks_insert ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id) AND created_by = auth.uid());

CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated
  USING (
    private.is_workspace_member(auth.uid(), workspace_id)
    AND (
      created_by = auth.uid()
      OR (assigned_to IS NOT NULL AND assigned_to = private.my_employee(workspace_id))
      OR private.scope_level(workspace_id) <> 'own'
    )
  );

CREATE POLICY tasks_delete ON public.tasks FOR DELETE TO authenticated
  USING (
    private.is_workspace_member(auth.uid(), workspace_id)
    AND (created_by = auth.uid() OR private.scope_level(workspace_id) = 'all')
  );

CREATE TRIGGER tasks_set_updated_at BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.task_subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  is_completed boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX task_subtasks_task_idx ON public.task_subtasks (task_id, sort_order);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_subtasks TO authenticated;
GRANT ALL ON public.task_subtasks TO service_role;
ALTER TABLE public.task_subtasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY task_subtasks_select ON public.task_subtasks FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE POLICY task_subtasks_insert ON public.task_subtasks FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE POLICY task_subtasks_update ON public.task_subtasks FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE POLICY task_subtasks_delete ON public.task_subtasks FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE TRIGGER task_subtasks_set_updated_at BEFORE UPDATE ON public.task_subtasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
