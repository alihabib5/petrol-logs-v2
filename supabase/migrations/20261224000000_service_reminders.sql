-- Safri: which service reminders were already emailed, so each is sent once.
-- item_hash is a SHA-256 hash; no plate, km or part name is stored. Only the server (api/service-reminder.mjs on Vercel, with the secret key) uses this table:
-- row level security is on with no policies, so the browser's publishable key can neither read nor write it.

create table if not exists public.service_reminders (
  user_key   text not null,                  -- "google:<id>" or "account:<id>"
  item_hash  text not null,
  sent_at    timestamptz not null default now(),
  primary key (user_key, item_hash)
);

create index if not exists service_reminders_sent_at on public.service_reminders (sent_at);

alter table public.service_reminders enable row level security;

-- Marks reminders as sent and returns only the ones that are new. At most 40 per user and 150 in total per day, so that reminders
-- plus account emails (300) stay below Gmail's daily allowance (about 500). Safe to run again over an older version.
create or replace function public.claim_service_reminders(p_user text, p_hashes text[])
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('claim_service_reminders'));   -- one at a time, so the counts are exact
  if (select count(*) from public.service_reminders r
      where r.user_key = p_user and r.sent_at > now() - interval '1 day') >= 40
     or (select count(*) from public.service_reminders r where r.sent_at > now() - interval '1 day') >= 150 then
    raise exception 'daily limit reached';
  end if;
  return query
    insert into public.service_reminders as r (user_key, item_hash)
    select p_user, h from unnest(p_hashes) as h
    on conflict do nothing
    returning r.item_hash;
end;
$$;

-- Only the server may call it.
revoke execute on function public.claim_service_reminders(text, text[]) from public, anon, authenticated;
grant execute on function public.claim_service_reminders(text, text[]) to service_role;
grant select, insert, delete on public.service_reminders to service_role;
