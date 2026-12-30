create table public.commit_accounts (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null check (length(name) between 1 and 60),
 partner uuid unique references public.commit_accounts(id) on delete restrict,
 invite uuid unique, expires timestamptz,
 revision integer not null default 0,
 snapshot jsonb not null check (snapshot->>'currency'='ILS'),
 check (partner is distinct from id)
);
create table public.commit_devices (
 endpoint text primary key, owner uuid not null references public.commit_accounts(id) on delete cascade,
 subscription jsonb not null
);
create table public.commit_alerts (
 owner uuid not null references public.commit_accounts(id) on delete cascade,
 key text not null, message text not null, created timestamptz not null default now(),
 sent boolean not null default false, primary key(owner,key)
);
alter table public.commit_accounts enable row level security;
alter table public.commit_devices enable row level security;
alter table public.commit_alerts enable row level security;
revoke all on public.commit_accounts,public.commit_devices,public.commit_alerts from public,anon,authenticated;
grant select,insert,update,delete on public.commit_accounts,public.commit_devices,public.commit_alerts to service_role;

create function public.commit_pair(member uuid, token uuid) returns void language plpgsql set search_path='' as $$
declare other uuid;
begin
 select id into other from public.commit_accounts where invite=token and expires>now();
 if other is null or other=member then raise exception 'Invalid or expired invitation'; end if;
 perform id from public.commit_accounts where id in (member,other) order by id for update;
 update public.commit_accounts set partner=member,invite=null,expires=null,revision=revision+1
 where id=other and invite=token and expires>now() and partner is null;
 if not found then raise exception 'Invitation no longer available'; end if;
 update public.commit_accounts set partner=other,invite=null,expires=null,revision=revision+1
 where id=member and partner is null;
 if not found then raise exception 'Already connected'; end if;
end $$;
revoke all on function public.commit_pair(uuid,uuid) from public,anon,authenticated;
grant execute on function public.commit_pair(uuid,uuid) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('commit-proof','commit-proof',false,163840,array['image/jpeg']);
-- No direct storage policies. All uploads and reads go through the authenticated function.
create table public.commit_config(key text primary key,value jsonb not null);
alter table public.commit_config enable row level security;
revoke all on public.commit_config from public,anon,authenticated;
grant select,insert,update on public.commit_config to service_role;
insert into public.commit_config values ('cron',to_jsonb(gen_random_uuid()::text||gen_random_uuid()::text));
