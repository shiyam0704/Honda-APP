create table public.tmp_ak_u(frame text,engine text,model_id uuid,variant_id uuid,colour_id uuid,model_name text,model_variant text,colour_name text,model_category text,model_code text,hsn_code text,mtoc text,emission_norms text,manufacturing_date date,dispatch_date date,dlr_invoice_date date,mrn_date date,load_ref text,hmsi_invoice_no text,truck_number text,transporter_name text,inventory_location text,location_id uuid);
create table public.tmp_ak_s(number text,invoice_date date,frame text,cust_name text,mobile text,email text,emp_id uuid,dse text,purchase_type text,financier text,hypothecation text,booklet_number text,reference_no text,area_incharge text,division_area text,network_name text,pdsa boolean,rider boolean,booking_date date,perm_reg text,temp_reg text,engine text,model_id uuid,variant_id uuid,colour_id uuid,gender text,customer_category text,addr1 text,addr2 text,city text,state text,zip text,taddr1 text,tcity text);
grant select, insert on public.tmp_ak_u to authenticated;
grant select, insert on public.tmp_ak_s to authenticated;
grant all on public.tmp_ak_u to service_role;
grant all on public.tmp_ak_s to service_role;
alter table public.tmp_ak_u enable row level security;
alter table public.tmp_ak_s enable row level security;