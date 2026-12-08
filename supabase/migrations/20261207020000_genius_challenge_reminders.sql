-- Hourly Genius Challenge reminder check (6 PM local, nothing logged -> Klaviyo "Missed Day" event).
-- The Authorization header is the project's public anon key (needed because the function verifies JWTs);
-- the x-cron-key from gc_config is what actually unlocks the "remind" action.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'genius-challenge-reminders',
  '0 * * * *',
  $$
  select net.http_post(
    url     := 'https://rbtilezwxucnqefukbzi.supabase.co/functions/v1/genius-challenge',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJidGlsZXp3eHVjbnFlZnVrYnppIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3NDQyMzYsImV4cCI6MjA4ODMyMDIzNn0.yRmFkjOQYwwdusuqfC67dh3IRusXJdBZiD2gvLydakI',
                 'x-cron-key', (select value from public.gc_config where key = 'cron_key')),
    body    := '{"action":"remind"}'::jsonb
  )
  $$
);
