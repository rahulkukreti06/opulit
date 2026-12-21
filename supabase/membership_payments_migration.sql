-- Run once in the Supabase SQL editor after schema.sql.
begin;

create table if not exists public.membership_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  membership_id uuid references public.memberships(id) on delete set null,
  member_name text not null,
  paid_at date not null,
  amount numeric(12,2),
  method text check (method in ('Cash', 'UPI', 'Card', 'Bank transfer', 'Other')),
  note text check (length(note) <= 250),
  due_at date,
  source text not null check (source in ('previous', 'signup', 'payment')),
  created_at timestamptz not null default now(),
  check (source <> 'payment' or (amount is not null and amount > 0 and method is not null and due_at > paid_at))
);
create index if not exists membership_payment_history_idx
  on public.membership_payments (membership_id, paid_at desc, created_at desc);
alter table public.membership_payments enable row level security;
revoke all on public.membership_payments from anon, authenticated;
grant select on public.membership_payments to authenticated;
drop policy if exists "Owners read membership payments" on public.membership_payments;
create policy "Owners read membership payments" on public.membership_payments for select
  using (exists (select from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- A current plan fee is not evidence of the amount paid in the past.
insert into public.membership_payments (business_id, membership_id, member_name, paid_at, source)
select m.business_id, m.id, m.name, m.last_paid_at, 'previous'
from public.memberships m
where m.last_paid_at is not null and not exists (
  select from public.membership_payments p where p.membership_id = m.id
);

create or replace function public.log_membership_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.paid_monthly and new.last_paid_at is not null then
    insert into public.membership_payments
      (business_id, membership_id, member_name, paid_at, amount, due_at, source)
    values (new.business_id, new.id, new.name, new.last_paid_at, new.monthly_fee, new.next_payment_due_at, 'signup');
  end if;
  return new;
end;
$$;
revoke all on function public.log_membership_signup() from public, anon, authenticated;
drop trigger if exists membership_signup_payment on public.memberships;
create trigger membership_signup_payment after insert on public.memberships
  for each row execute function public.log_membership_signup();

create or replace function public.record_membership_payment(
  p_id uuid, p_member uuid, p_amount numeric, p_paid date, p_method text,
  p_note text, p_due date, p_expected_due date
) returns public.memberships language plpgsql security definer set search_path = '' as $$
declare
  member public.memberships;
begin
  select m.* into member from public.memberships m
    join public.businesses b on b.id = m.business_id
    where m.id = p_member and b.owner_id = auth.uid() for update of m;
  if not found then raise exception 'Membership unavailable.'; end if;
  if exists (select from public.membership_payments where id = p_id and membership_id = p_member) then
    return member;
  end if;
  if member.next_payment_due_at is distinct from p_expected_due then
    raise exception 'The expiry date changed. Refresh before recording another payment.';
  end if;
  if p_paid is null or p_paid > (now() at time zone 'Asia/Kolkata')::date or
     p_paid < member.last_paid_at or p_due is null or p_due <= p_paid or
     p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Check the amount, payment date and expiry date.';
  end if;
  insert into public.membership_payments
    (id, business_id, membership_id, member_name, paid_at, amount, method, note, due_at, source)
    values (p_id, member.business_id, member.id, member.name, p_paid, p_amount, p_method,
            nullif(trim(p_note), ''), p_due, 'payment');
  update public.memberships set last_paid_at = p_paid, next_payment_due_at = p_due,
    paid_monthly = true, updated_at = now()
    where id = member.id returning * into member;
  return member;
end;
$$;
revoke all on function public.record_membership_payment(uuid,uuid,numeric,date,text,text,date,date) from public, anon;
grant execute on function public.record_membership_payment(uuid,uuid,numeric,date,text,text,date,date) to authenticated;
commit;
