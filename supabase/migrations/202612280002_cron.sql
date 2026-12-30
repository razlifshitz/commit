create index if not exists commit_devices_owner on public.commit_devices(owner);
create index if not exists commit_alerts_created on public.commit_alerts(created);
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('commit-tick','*/5 * * * *', $job$
 select net.http_post(
 url:='https://YOUR_PROJECT_REF.supabase.co/functions/v1/commit',
 headers:=jsonb_build_object('Content-Type','application/json','x-commit-cron',(select value #>> '{}' from public.commit_config where key='cron')),
 body:='{}'::jsonb,timeout_milliseconds:=45000
 );
$job$);
