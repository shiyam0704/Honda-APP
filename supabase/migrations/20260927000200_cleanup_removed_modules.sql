-- =============================================================================
-- Clean up removed Assistant, Service, and Marketing modules (idempotent)
-- =============================================================================

-- 1. Drop dedicated Service tables (FK-safe order)
DROP TABLE IF EXISTS public.service_calls CASCADE;
DROP TABLE IF EXISTS public.service_feedback CASCADE;
DROP TABLE IF EXISTS public.service_complaints CASCADE;
DROP TABLE IF EXISTS public.service_followups CASCADE;
DROP TABLE IF EXISTS public.service_appointments CASCADE;
DROP TABLE IF EXISTS public.service_vehicles CASCADE;
DROP TABLE IF EXISTS public.service_capacity CASCADE;
DROP TABLE IF EXISTS public.service_types CASCADE;

-- 2. Drop dedicated Assistant tables (FK-safe order)
DROP TABLE IF EXISTS public.assistant_messages CASCADE;
DROP TABLE IF EXISTS public.assistant_plans CASCADE;
DROP TABLE IF EXISTS public.assistant_conversations CASCADE;

-- 3. Remove assistant-uploads storage policies (if previously created)
DROP POLICY IF EXISTS "assistant uploads read own" ON storage.objects;
DROP POLICY IF EXISTS "assistant uploads insert own" ON storage.objects;
DROP POLICY IF EXISTS "assistant uploads delete own" ON storage.objects;

-- 4. Remove retired permission grants for Assistant, Service, and Marketing
DELETE FROM public.role_permissions
WHERE permission_key IN (
  'assistant.use',
  'service.view',
  'service.manage',
  'service.appointments.manage',
  'service.followups.manage',
  'service.complaints.manage',
  'service.feedback.manage',
  'settings.service',
  'marketing.view',
  'marketing.manage'
);
