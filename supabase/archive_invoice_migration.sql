-- Recorded sales (completed or void) have no draft state. Keep their items
-- and inventory history intact even for deletes that bypass row policies.
alter table public.sales_orders add column if not exists archived_at timestamptz default null;

drop function if exists public.discard_invoice(uuid, uuid);

create or replace function public.prevent_sales_order_deletion()
returns trigger language plpgsql as $$
begin
  raise exception 'Recorded invoices cannot be deleted. Archive them instead.'
    using errcode = '23514';
end;
$$;

drop trigger if exists protect_recorded_invoices on public.sales_orders;
create trigger protect_recorded_invoices
  before delete on public.sales_orders
  for each row execute function public.prevent_sales_order_deletion();

drop trigger if exists prevent_sales_truncate on public.sales_orders;
create trigger prevent_sales_truncate
  before truncate on public.sales_orders
  for each statement execute function public.prevent_sales_order_deletion();
