-- Vercel Hobby crons run once a day, so retries and resends waited until 8 AM. The database now calls the
-- same protected route every 5 minutes, with CRON_SECRET kept in Vault as 'cron_secret' (no secret: 401, nothing sent).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('deliver-emails', '*/5 * * * *', $$
  select net.http_get(
    url := 'https://cozy-palace-six.vercel.app/api/notifications/run',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 60000)
$$);
