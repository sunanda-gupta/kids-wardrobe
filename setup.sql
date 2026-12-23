-- Run once in Supabase: SQL Editor, paste everything, press Run.
create table public.children (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  data jsonb not null,
  primary key (user_id, id)
);
create table public.items (like public.children including all);
alter table public.items
  add foreign key (user_id) references auth.users on delete cascade;

-- Each family can only see and change its own rows
alter table public.children enable row level security;
alter table public.items enable row level security;

create policy "own children" on public.children for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own items" on public.items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.children, public.items from anon;
grant select, insert, update, delete on public.children, public.items to authenticated;
