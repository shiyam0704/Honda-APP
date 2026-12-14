ALTER TABLE public.products DROP COLUMN IF EXISTS sale_price, DROP COLUMN IF EXISTS cost_price;

ALTER TABLE public.purchase_items DROP COLUMN IF EXISTS unit_price, DROP COLUMN IF EXISTS total;
ALTER TABLE public.purchase_order_items DROP COLUMN IF EXISTS unit_price, DROP COLUMN IF EXISTS total;

ALTER TABLE public.purchases DROP COLUMN IF EXISTS total, DROP COLUMN IF EXISTS paid_by, DROP COLUMN IF EXISTS payment_ref;
ALTER TABLE public.purchase_orders DROP COLUMN IF EXISTS total;

ALTER TABLE public.sales DROP COLUMN IF EXISTS total;

ALTER TABLE public.sales_bookings DROP COLUMN IF EXISTS price, DROP COLUMN IF EXISTS advance, DROP COLUMN IF EXISTS balance;

ALTER TABLE public.sales_invoices
  DROP COLUMN IF EXISTS ex_showroom,
  DROP COLUMN IF EXISTS discount,
  DROP COLUMN IF EXISTS insurance,
  DROP COLUMN IF EXISTS accessories,
  DROP COLUMN IF EXISTS other_charges,
  DROP COLUMN IF EXISTS total;

ALTER TABLE public.leads DROP COLUMN IF EXISTS value;

ALTER TABLE public.vehicle_units
  DROP COLUMN IF EXISTS hmsi_invoice_amount,
  DROP COLUMN IF EXISTS net_dealer_price,
  DROP COLUMN IF EXISTS dealer_billing_price,
  DROP COLUMN IF EXISTS ex_showroom_price,
  DROP COLUMN IF EXISTS cgst_amount,
  DROP COLUMN IF EXISTS sgst_amount,
  DROP COLUMN IF EXISTS igst_amount,
  DROP COLUMN IF EXISTS credit_of_gst;