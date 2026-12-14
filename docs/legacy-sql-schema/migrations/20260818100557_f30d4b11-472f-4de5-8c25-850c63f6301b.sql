UPDATE public.role_permissions SET allowed = false
WHERE permission_key = 'sales.insurance.delete' AND role IN ('executive','general_manager','manager','officer','staff');
UPDATE public.role_permissions SET allowed = false
WHERE permission_key = 'sales.insurance.manage' AND role IN ('officer','staff');