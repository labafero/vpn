-- Bootstrap only via SQL by a trusted operator. Existing editorial members retain central tools.
create table public.news_owners (
 user_id uuid primary key references auth.users on delete cascade
);
create table public.news_team (
 user_id uuid references auth.users on delete cascade,
 city text references public.city_config(slug) on update cascade on delete cascade,
 role text not null check (role in ('editor','reporter')),
 primary key(user_id,city)
);
alter table public.news_owners enable row level security;
alter table public.news_team enable row level security;
revoke all on public.news_owners,public.news_team from public,anon,authenticated;
grant select on public.news_owners to authenticated;
grant select,insert,delete on public.news_team to authenticated;
create policy owner_self on public.news_owners for select to authenticated using(user_id=(select auth.uid()));
create policy team_self on public.news_team for select to authenticated using(user_id=(select auth.uid()));
create policy team_manage on public.news_team for all to authenticated
 using(exists(select from public.news_owners))
 with check(exists(select from public.news_owners));
create function public.can_report(region text, editing boolean default false)
returns boolean language sql stable security invoker set search_path = '' as $$
 select exists(select from public.news_owners where user_id=auth.uid())
 or exists(select from public.news_team where user_id=auth.uid() and city=region and (not editing or role='editor'));
$$;
revoke all on function public.can_report(text,boolean) from public,anon;
grant execute on function public.can_report(text,boolean) to authenticated;
