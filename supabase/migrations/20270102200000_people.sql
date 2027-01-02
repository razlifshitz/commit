-- A request grants no access. Only the authenticated Edge function invokes this API.
create table public.commit_friend_requests(
 sender uuid not null references public.commit_accounts(id) on delete cascade,
 recipient uuid not null references public.commit_accounts(id) on delete cascade,
 primary key(sender,recipient), check(sender<>recipient)
);
create unique index commit_request_pair on public.commit_friend_requests(least(sender,recipient), greatest(sender,recipient));
create index commit_request_recipient on public.commit_friend_requests(recipient);
alter table public.commit_friend_requests enable row level security;
revoke all on public.commit_friend_requests from public,anon,authenticated;
grant select,insert,delete on public.commit_friend_requests to service_role;

create function public.commit_clear_request() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='commit_accounts' then
  delete from public.commit_friend_requests where
   (sender=new.id and recipient=any(new.friends)) or (recipient=new.id and sender=any(new.friends));
 else
  delete from public.commit_friend_requests r where r.sender=any(old.members) and r.recipient=any(old.members)
   and not exists(select from public.commit_groups g where g.members @> array[r.sender,r.recipient]);
 end if;
 return null;
end $$;
create trigger commit_group_request_cleanup after update of members or delete on public.commit_groups
 for each row execute function public.commit_clear_request();
create trigger commit_link_request_cleanup after update of friends on public.commit_accounts
 for each row when (new.friends is distinct from old.friends) execute function public.commit_clear_request();
create function public.commit_clear_request_alert() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.commit_alerts where owner=old.recipient and key='request:'||old.sender;
 return null;
end $$;
create trigger commit_request_alert_cleanup after delete on public.commit_friend_requests
 for each row execute function public.commit_clear_request_alert();

create function public.commit_friend_action(actor uuid,peer uuid,operation text) returns void language plpgsql set search_path='' as $$
declare label text;
begin
 if actor=peer or operation not in ('request','accept','decline','cancel') or operation is null then raise exception 'Invalid operation';end if;
 -- Serialize with membership changes, then lock both accounts in the same order as commit_pair.
 perform id from public.commit_groups where members @> array[actor,peer] order by id for share;
 if not found then raise exception 'No shared group';end if;
 perform id from public.commit_accounts where id in (actor,peer) order by id for update;
 select name into label from public.commit_accounts where id=actor and not(peer=any(friends));
 if not found then raise exception 'Already connected';end if;
 if operation='request' then
  insert into public.commit_friend_requests values(actor,peer);
  insert into public.commit_alerts(owner,key,message) values(peer,'request:'||actor,label||' sent you a friend request.');
 else
  delete from public.commit_friend_requests where
   (operation='cancel' and sender=actor and recipient=peer) or
   (operation<>'cancel' and sender=peer and recipient=actor);
  if not found then raise exception 'Request unavailable';end if;
 end if;
 update public.commit_accounts set revision=revision+1,
   friends=case when operation='accept' then array_append(friends,case when id=actor then peer else actor end) else friends end
 where id in (actor,peer);
end $$;
revoke all on function public.commit_clear_request(),public.commit_clear_request_alert(),public.commit_friend_action(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.commit_friend_action(uuid,uuid,text) to service_role;
