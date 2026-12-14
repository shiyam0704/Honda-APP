
-- Assistant conversations
CREATE TABLE public.assistant_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  title TEXT NOT NULL DEFAULT 'New chat',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assistant_conversations_ws_user_idx
  ON public.assistant_conversations(workspace_id, user_id, updated_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_conversations TO authenticated;
GRANT ALL ON public.assistant_conversations TO service_role;
ALTER TABLE public.assistant_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "assistant_conv_owner_all"
  ON public.assistant_conversations
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TRIGGER assistant_conversations_updated_at
  BEFORE UPDATE ON public.assistant_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Assistant plans
CREATE TABLE public.assistant_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.assistant_conversations(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  created_by UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('transactional','master')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','applied','failed')),
  summary TEXT NOT NULL DEFAULT '',
  ops JSONB NOT NULL DEFAULT '[]'::jsonb,
  confirm_token TEXT,
  results JSONB,
  applied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assistant_plans_conv_idx ON public.assistant_plans(conversation_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_plans TO authenticated;
GRANT ALL ON public.assistant_plans TO service_role;
ALTER TABLE public.assistant_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "assistant_plans_owner_all"
  ON public.assistant_plans
  FOR ALL TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

CREATE TRIGGER assistant_plans_updated_at
  BEFORE UPDATE ON public.assistant_plans
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Assistant messages
CREATE TABLE public.assistant_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.assistant_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  content TEXT NOT NULL DEFAULT '',
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  plan_id UUID REFERENCES public.assistant_plans(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assistant_messages_conv_idx ON public.assistant_messages(conversation_id, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_messages TO authenticated;
GRANT ALL ON public.assistant_messages TO service_role;
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "assistant_msg_owner_all"
  ON public.assistant_messages
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.assistant_conversations c
    WHERE c.id = conversation_id AND c.user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.assistant_conversations c
    WHERE c.id = conversation_id AND c.user_id = auth.uid()
  ));

-- Storage policies for assistant-uploads bucket
-- Path convention: {workspace_id}/{user_id}/{uuid}-{filename}
CREATE POLICY "assistant_uploads_owner_select"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'assistant-uploads'
    AND (storage.foldername(name))[2] = auth.uid()::text);

CREATE POLICY "assistant_uploads_owner_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'assistant-uploads'
    AND (storage.foldername(name))[2] = auth.uid()::text);

CREATE POLICY "assistant_uploads_owner_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'assistant-uploads'
    AND (storage.foldername(name))[2] = auth.uid()::text);
