-- Run in the Supabase SQL editor before using payroll tracking.
create table if not exists public.staff_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  staff_name text not null,
  payroll_month date not null check (extract(day from payroll_month) = 1),
  amount numeric(12,2) not null check (amount > 0),
  paid_at date not null,
  method text not null check (method in ('Cash', 'Bank transfer', 'UPI', 'Other')),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists staff_payments_business_month_idx on public.staff_payments(business_id, payroll_month);
alter table public.staff_payments enable row level security;
drop policy if exists "Owners can view staff payments" on public.staff_payments;
create policy "Owners can view staff payments" on public.staff_payments for select
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists "Owners can record staff payments" on public.staff_payments;
create policy "Owners can record staff payments" on public.staff_payments for insert
  with check (exists (select 1 from public.businesses b join public.staff s on s.business_id = b.id where b.id = staff_payments.business_id and b.owner_id = auth.uid() and s.id = staff_payments.staff_id));
