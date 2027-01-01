-- Lets api/delete-account.mjs (on Vercel, with the secret key) remove a Google sign-in record.
-- The browser's publishable key still has no access: row level security stays on with no policies.
grant select, delete on public.app_users to service_role;
grant select, delete on public.service_reminders to service_role;
