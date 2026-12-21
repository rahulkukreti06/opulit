-- Create the invoice, all lines and stock adjustments in a single transaction.
create or replace function public.record_invoice(
  p_business_id uuid, p_customer_id uuid, p_items jsonb, p_invoice jsonb
) returns public.sales_orders
language plpgsql security invoker set search_path = public
as $$
declare
  v_order public.sales_orders;
  v_line record;
  v_count integer := 0;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_total numeric(12,2);
  v_status text := p_invoice->>'payment_status';
  v_paid numeric;
begin
  if not exists (select 1 from public.businesses where id = p_business_id and owner_id = auth.uid()) then
    raise exception 'You do not have access to this business';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and business_id = p_business_id
  ) then raise exception 'Customer not found'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product';
  end if;

  -- Lock in product order even when two customers select products in opposite orders.
  for v_line in
    select p.name, p.quantity as stock, p.selling_price, i.*
    from jsonb_to_recordset(p_items) as i(product_id uuid, quantity integer, unit_price numeric, discount integer)
    join public.inventory_products p on p.id = i.product_id and p.business_id = p_business_id
    order by p.id for update of p
  loop
    if v_line.quantity is null or v_line.quantity < 1 or v_line.quantity > v_line.stock then
      raise exception 'Invalid quantity for %. Available stock: %', v_line.name, v_line.stock;
    end if;
    if v_line.unit_price is distinct from v_line.selling_price then
      raise exception 'Price changed for %. Reopen the invoice form to refresh prices.', v_line.name;
    end if;
    if v_line.discount is null or v_line.discount not between 0 and 100 then
      raise exception 'Invalid discount';
    end if;
    v_subtotal := v_subtotal + v_line.quantity * v_line.selling_price;
    v_discount := v_discount + round(v_line.quantity * v_line.selling_price * v_line.discount / 100, 2);
    v_count := v_count + 1;
  end loop;
  if v_count <> jsonb_array_length(p_items) or v_count <> (
    select count(distinct product_id) from jsonb_to_recordset(p_items) as i(product_id uuid)
  ) then raise exception 'Missing or duplicate product'; end if;

  v_total := v_subtotal - v_discount;
  if v_status = 'partial' then
    v_paid := (p_invoice->>'paid_amount')::numeric;
    if v_paid is null or v_paid <= 0 or v_paid >= v_total or v_paid <> round(v_paid, 2) then
      raise exception 'Invalid partial payment';
    end if;
  elsif v_status in ('paid','unpaid') then
    v_paid := case when v_status = 'paid' then v_total else 0 end;
  else raise exception 'Invalid payment status';
  end if;

  insert into public.sales_orders (business_id, customer_id, payment_status, subtotal, discount_amount,
    total, paid_amount, invoice_number, invoice_date, due_date, payment_terms, invoice_notes, invoice_terms)
  values (p_business_id, p_customer_id, v_status, v_subtotal, v_discount, v_total, v_paid,
    p_invoice->>'invoice_number', (p_invoice->>'invoice_date')::date, (p_invoice->>'due_date')::date,
    p_invoice->>'payment_terms', p_invoice->>'invoice_notes', p_invoice->>'invoice_terms')
  returning * into v_order;

  insert into public.sales_order_items (order_id, product_id, quantity, unit_price, cost_price)
  select v_order.id, p.id, i.quantity, p.selling_price, p.cost_price
  from jsonb_to_recordset(p_items) as i(product_id uuid, quantity integer)
  join public.inventory_products p on p.id = i.product_id and p.business_id = p_business_id;
  get diagnostics v_count = row_count;
  if v_count <> jsonb_array_length(p_items) then raise exception 'Could not save every item'; end if;

  update public.inventory_products p set quantity = p.quantity - i.quantity, updated_at = now()
  from public.sales_order_items i
  where i.order_id = v_order.id and p.id = i.product_id and p.business_id = p_business_id;
  get diagnostics v_count = row_count;
  if v_count <> jsonb_array_length(p_items) then raise exception 'Could not update all stock'; end if;
  return v_order;
end;
$$;
