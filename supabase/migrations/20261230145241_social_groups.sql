-- Only the authenticated Edge handler can project membership, invites and conversations.
create table public.commit_groups (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references public.commit_accounts(id) on delete cascade,
 name text not null check (length(name) between 1 and 48),
 members uuid[] not null,
 token uuid unique,
 revision bigint not null default 1,
 details jsonb not null,
 constraint owner_is_member check (owner = any(members))
);
create index commit_groups_members on public.commit_groups using gin(members);
alter table public.commit_groups enable row level security;
revoke all on public.commit_groups from public, anon, authenticated;
grant select,insert,update,delete on public.commit_groups to service_role;
