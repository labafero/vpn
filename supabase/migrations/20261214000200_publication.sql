-- Align the original dump and the policy names used on hosted installations.
drop policy if exists "select own posts" on public.posts;
drop policy if exists "insert own posts" on public.posts;
drop policy if exists "update own posts" on public.posts;
drop policy if exists "delete own posts" on public.posts;
drop policy if exists select_posts on public.posts;
drop policy if exists insert_posts on public.posts;
drop policy if exists update_posts on public.posts;
drop policy if exists delete_posts on public.posts;
alter table public.posts add column section text not null default 'Geral';
grant select on public.posts to anon,authenticated;
grant insert,update,delete on public.posts to authenticated;
create policy read_published on public.posts for select to anon,authenticated using(published_at<=now());
create policy manage_posts on public.posts for all to authenticated
 using(public.can_report(cidade,true))
 with check(public.can_report(cidade,true));
