CREATE TRIGGER trg_audit_vehicle_units
AFTER UPDATE OF hmsi_load_ref, location_id, dealer_id, vehicle_status, physical_status, received_date, dispatch_date
ON public.vehicle_units
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();