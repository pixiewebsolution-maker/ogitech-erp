-- Deleting a whole quotation or invoice (e.g. a withdrawn draft, or maintenance) cascades to its lines. At that point the
-- parent row is already gone, so the lock check must only apply while the parent still exists.
create or replace function app.quotation_items_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare qid uuid := coalesce(new.quotation_id, old.quotation_id); st text;
begin
  select status into st from quotations where id = qid;
  if st is null then return null; end if;
  if st <> 'draft' then raise exception 'the quotation is locked; return it to draft to edit lines'; end if;
  perform app.recalc_quotation(qid);
  return null;
end $$;

create or replace function app.invoice_items_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare iid uuid := coalesce(new.invoice_id, old.invoice_id); st text;
begin
  select status into st from invoices where id = iid;
  if st is null then return null; end if;
  if st <> 'draft' then raise exception 'an issued invoice cannot be edited'; end if;
  perform app.recalc_invoice(iid);
  return null;
end $$;
