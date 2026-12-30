alter table public.commit_alerts add column if not exists read_at timestamptz;

-- Each side of a new connection gets its own private inbox entry.
create or replace function public.commit_connection_alert() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.commit_alerts(owner,key,message)
    select new.id,'friend:' || a.id,'You and ' || a.name || ' are now friends.'
    from public.commit_accounts a
    where a.id = any(new.friends) and not (a.id = any(old.friends))
    on conflict (owner,key) do nothing;
  return new;
end $$;
revoke all on function public.commit_connection_alert() from public,anon,authenticated;
create trigger commit_connection_alert after update of friends on public.commit_accounts
for each row when (old.friends is distinct from new.friends)
execute function public.commit_connection_alert();
