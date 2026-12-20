alter table public.businesses add column if not exists invoice_profile jsonb not null default '{}'::jsonb;
