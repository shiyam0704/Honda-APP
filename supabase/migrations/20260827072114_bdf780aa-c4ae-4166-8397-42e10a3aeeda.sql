DROP TRIGGER IF EXISTS trg_audit_sales_invoices ON public.sales_invoices;
DROP TRIGGER IF EXISTS trg_audit_sales_insurances ON public.sales_insurances;
DROP TRIGGER IF EXISTS trg_audit_sales_registrations ON public.sales_registrations;

CREATE TRIGGER trg_audit_sales_invoices AFTER UPDATE OR DELETE ON public.sales_invoices FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();
CREATE TRIGGER trg_audit_sales_insurances AFTER UPDATE OR DELETE ON public.sales_insurances FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();
CREATE TRIGGER trg_audit_sales_registrations AFTER UPDATE OR DELETE ON public.sales_registrations FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();