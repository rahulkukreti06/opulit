-- Discard a recorded invoice and return its items to stock atomically.
create or replace function public.discard_invoice(p_business_id uuid, p_order_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_order public.sales_orders;
  v_item record;
begin
  if not exists (select 1 from public.businesses where id = p_business_id and owner_id = auth.uid()) then
    raise exception 'You do not have access to this business';
  end if;

  select * into v_order from public.sales_orders
    where id = p_order_id and business_id = p_business_id for update;
  if not found then raise exception 'Invoice not found'; end if;

  for v_item in
    select product_id, sum(quantity)::integer as quantity
    from public.sales_order_items where order_id = p_order_id group by product_id
    order by product_id
  loop
    update public.inventory_products
      set quantity = quantity + v_item.quantity, updated_at = now()
      where id = v_item.product_id and business_id = p_business_id;
    if not found then raise exception 'Could not restore stock for invoice item'; end if;
  end loop;

  delete from public.sales_orders where id = p_order_id and business_id = p_business_id;
  if not found then raise exception 'Could not discard invoice'; end if;
end;
$$;
