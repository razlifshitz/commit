-- Server-only lifecycle and operational data. No user payloads in monitoring.
create table public.commit_deletions(id uuid primary key, requested timestamptz not null default now());
create table public.commit_health(code text primary key, last_seen timestamptz not null default now(), hits bigint not null default 1);
alter table public.commit_deletions enable row level security;
alter table public.commit_health enable row level security;
revoke all on public.commit_deletions,public.commit_health from public,anon,authenticated;
grant select,insert,update,delete on public.commit_deletions,public.commit_health to service_role;
alter table public.commit_devices add column device_id uuid not null default gen_random_uuid();
alter table public.commit_alerts add column accepted uuid[] not null default '{}',
 add column receipts uuid[] not null default '{}', add column displayed uuid[] not null default '{}';
create index commit_pending_push on public.commit_alerts(owner,created) where not sent;
create index commit_receipts on public.commit_alerts using gin(receipts);

create function public.commit_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select from public.commit_deletions where id=new.id) then raise exception 'Deletion pending'; end if;
 return new;
end $$;
create trigger commit_guard before insert on public.commit_accounts for each row execute function public.commit_guard();

-- A join in flight must still have a valid principal after deletion.
create function public.commit_check_members() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(
   select 1 from (select unnest(new.members) as id union select jsonb_array_elements_text(new.details->'requests')::uuid) ids
   where not exists(select from public.commit_accounts a where a.id=ids.id)
 ) then raise exception 'Account unavailable'; end if;
 return new;
end $$;
create trigger commit_check_members before insert or update on public.commit_groups for each row execute function public.commit_check_members();

create function public.commit_disconnect(people jsonb, clubs jsonb, removing uuid) returns void language plpgsql set search_path='' as $$
declare item jsonb; ids uuid[]; target uuid;
begin
 if removing is not null then
  lock table public.commit_groups in share row exclusive mode;
 end if;
 for item in select value from jsonb_array_elements(people) order by value->>'id' loop
  target:=(item->>'id')::uuid;
  update public.commit_accounts set snapshot=item->'snapshot', revision=revision+1,
   friends=array(select jsonb_array_elements_text(item->'friends')::uuid),
   partner=(item->>'partner')::uuid, wake_at=now(),
   invite=case when (item->>'revoke')::boolean then null else invite end
   where id=target and revision=(item->>'revision')::int;
  if not found then raise exception 'Account changed'; end if;
  insert into public.commit_alerts(owner,key,message)
    select target,'unassigned:'||goal_id,'A goal ended because its last reviewer left. Any open stakes were returned.'
    from jsonb_array_elements_text(item->'stopped') as goal_id
    on conflict(owner,key) do nothing;
  delete from public.commit_alerts where owner=target and key in (select jsonb_array_elements_text(item->'purge'));
 end loop;
 for item in select value from jsonb_array_elements(clubs) order by value->>'id' loop
  target:=(item->>'id')::uuid;
  ids:=array(select jsonb_array_elements_text(item->'members')::uuid);
  if cardinality(ids)=0 then
   delete from public.commit_groups where id=target and revision=(item->>'revision')::bigint;
  else
   update public.commit_groups set owner=(item->>'owner')::uuid,members=ids,token=null,
    details=item->'details',revision=revision+1 where id=target and revision=(item->>'revision')::bigint;
  end if;
  if not found then raise exception 'Group changed'; end if;
  delete from public.commit_alerts where (cardinality(ids)=0 or owner=(item->>'departed')::uuid) and key like 'social:'||target||':%';
 end loop;
 if removing is not null then
  if exists(select from public.commit_groups where removing=any(members)) then raise exception 'Membership changed'; end if;
  update public.commit_groups set details=jsonb_set(details,'{requests}',(details->'requests')-removing::text), revision=revision+1
   where (details->'requests') ? removing::text;
  insert into public.commit_deletions(id) values(removing);
  delete from public.commit_accounts where id=removing;
  if not found then raise exception 'Account unavailable'; end if;
 end if;
end $$;
create function public.commit_signal(kind text) returns void language sql set search_path='' as $$
 insert into public.commit_health as h(code) values(kind) on conflict(code) do update set last_seen=now(),hits=h.hits+1;
$$;
create function public.commit_displayed(ticket uuid) returns void language sql set search_path='' as $$
 update public.commit_alerts set displayed=array_append(displayed,ticket)
 where receipts @> array[ticket] and not ticket=any(displayed);
$$;
revoke all on function public.commit_disconnect(jsonb,jsonb,uuid),public.commit_signal(text),public.commit_displayed(uuid),public.commit_guard(),public.commit_check_members() from public,anon,authenticated;
grant execute on function public.commit_disconnect(jsonb,jsonb,uuid),public.commit_signal(text),public.commit_displayed(uuid) to service_role;
