-- Superseded by archive_invoice_migration.sql. Never reinstall the stock reversal RPC.
drop function if exists public.discard_invoice(uuid, uuid);
