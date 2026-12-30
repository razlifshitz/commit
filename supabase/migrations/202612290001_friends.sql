-- Preserve the original partner as the reviewer for goals from before this migration.
alter table public.commit_accounts add column friends uuid[] not null default '{}';
update public.commit_accounts set friends=array[partner], revision=revision+1 where partner is not null;
create or replace function public.commit_pair(member uuid, token uuid) returns void language plpgsql set search_path='' as $$
declare other uuid;
begin
 select id into other from public.commit_accounts where invite=token and expires>now();
 if other is null or other=member then raise exception 'Invalid or expired invitation'; end if;
 perform id from public.commit_accounts where id in (member,other) order by id for update;
 update public.commit_accounts set friends=array_append(friends,member),invite=null,expires=null,revision=revision+1
 where id=other and invite=token and expires>now() and not(member=any(friends));
 if not found then raise exception 'Invitation unavailable'; end if;
 update public.commit_accounts set friends=array_append(friends,other),revision=revision+1
 where id=member and not(other=any(friends));
 if not found then raise exception 'Already connected'; end if;
end $$;
revoke all on function public.commit_pair(uuid,uuid) from public,anon,authenticated;
grant execute on function public.commit_pair(uuid,uuid) to service_role;
