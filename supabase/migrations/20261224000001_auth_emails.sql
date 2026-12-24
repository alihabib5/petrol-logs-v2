-- Safri: limits for the sign-up and password reset emails (api/auth-email.mjs on Vercel), so nobody can use Safri to flood an
-- inbox or use up Gmail's daily allowance (about 500). Only keyed hashes are stored, never an address, and rows go after a day.
-- Row level security is on with no policies: the browser's publishable key can neither read nor write this table.

create table if not exists public.auth_email_sends (
  id          bigint generated always as identity primary key,
  email_hash  text not null,
  ip_hash     text not null,
  sent_at     timestamptz not null default now()
);

alter table public.auth_email_sends enable row level security;

-- Counts one email. Returns 'ok', or which limit was reached: 'email' (5 an hour, 10 a day to one address),
-- 'ip' (20 an hour, 40 a day from one connection) or 'day' (300 a day in total).
create or replace function public.claim_auth_email(p_email text, p_ip text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('claim_auth_email'));       -- one at a time, so the counts are exact
  delete from public.auth_email_sends s where s.sent_at < now() - interval '1 day';
  if (select count(*) from public.auth_email_sends s where s.email_hash = p_email and s.sent_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.auth_email_sends s where s.email_hash = p_email) >= 10 then
    return 'email';
  elsif (select count(*) from public.auth_email_sends s where s.ip_hash = p_ip and s.sent_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.auth_email_sends s where s.ip_hash = p_ip) >= 40 then
    return 'ip';
  elsif (select count(*) from public.auth_email_sends) >= 300 then
    return 'day';
  end if;
  insert into public.auth_email_sends (email_hash, ip_hash) values (p_email, p_ip);
  return 'ok';
end;
$$;

-- Only the server may call it.
revoke execute on function public.claim_auth_email(text, text) from public, anon, authenticated;
grant execute on function public.claim_auth_email(text, text) to service_role;
