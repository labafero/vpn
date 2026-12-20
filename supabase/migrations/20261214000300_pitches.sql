create table public.pitches(
 id uuid primary key default gen_random_uuid(),
 city text not null references public.city_config(slug),
 title text not null check(length(trim(title))>0),
 body text not null default '',
 author uuid not null default auth.uid() references auth.users,
 post_id bigint unique references public.posts on delete set null,
 unique(id,city)
);
create table public.news_sources(
 clip uuid references private.clip_submissions on delete cascade,
 city text references public.city_config(slug),
 contributor uuid not null default auth.uid() references auth.users on delete cascade,
 expires_at timestamptz not null default (now()+interval '30 days'),
 primary key(clip,city)
);
create table public.pitch_sources(
 pitch uuid, city text, clip uuid,
 primary key(pitch,clip),
 foreign key(pitch,city) references public.pitches(id,city) on delete cascade,
 foreign key(clip,city) references public.news_sources on delete cascade
);
alter table public.pitches enable row level security;
alter table public.news_sources enable row level security;
alter table public.pitch_sources enable row level security;
revoke all on public.pitches, public.news_sources, public.pitch_sources from public,anon,authenticated;
grant select,insert(city,title,body),update(title,body) on public.pitches to authenticated;
grant select,insert(clip,city),delete on public.news_sources to authenticated;
grant select,insert,delete on public.pitch_sources to authenticated;
create function public.owns_evidence(item uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from private.clip_submissions s join public.channels c on c.id=s.channel_id
 where s.id=item and c.owner_id=auth.uid() and s.approved_at is not null);
$$;
create policy share_source on public.news_sources for insert to authenticated with check(public.owns_evidence(clip) and contributor=auth.uid());
create policy my_sources on public.news_sources for select to authenticated using(contributor=auth.uid());
create policy withdraw_source on public.news_sources for delete to authenticated using(contributor=auth.uid());
create policy staff_drafts on public.pitches for select to authenticated using(public.can_report(city));
create policy submit_draft on public.pitches for insert to authenticated with check(public.can_report(city));
create policy edit_draft on public.pitches for update to authenticated using(post_id is null and public.can_report(city) and (author=auth.uid() or public.can_report(city,true)));
create policy link_evidence on public.pitch_sources for all to authenticated using(public.can_report(city));
create function public.available_evidence() returns table(clip uuid,city text,link text,marks text)
language sql stable security definer set search_path='' as $$
 select n.clip,n.city,s.canonical_url,
 (select string_agg(d.phrase_text||' ('||d.start_ms||'–'||d.end_ms||' ms)',', ' order by d.start_ms) from private.clip_detections d where d.submission_id=s.id)
 from public.news_sources n join private.clip_submissions s on n.clip=s.id
 join public.channels c on c.id=s.channel_id and c.owner_id=n.contributor
 where s.approved_at is not null and n.expires_at>now() and public.can_report(n.city);
$$;
create function public.publish_pitch(item uuid, reviewed_body text, reviewed_title text) returns bigint
language plpgsql security definer set search_path='' as $$
declare draft public.pitches; article bigint;
begin
 select * into strict draft from public.pitches where id=item for update;
 if not public.can_report(draft.city,true) or draft.post_id is not null or length(trim(draft.body))=0
 or draft.body is distinct from reviewed_body or draft.title is distinct from reviewed_title then
 raise exception 'Revisão indisponível'; end if;
 insert into public.posts(title,body,cidade,published_at,user_id) values(draft.title,draft.body,draft.city,now(),auth.uid()) returning id into article;
 update public.pitches set post_id=article where id=item;
 return article;
end $$;
revoke all on function public.owns_evidence(uuid),public.available_evidence(),public.publish_pitch(uuid,text,text) from public,anon;
grant execute on function public.owns_evidence(uuid),public.available_evidence(),public.publish_pitch(uuid,text,text) to authenticated;
create function private.withdraw_unapproved() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.news_sources where clip=new.id;
 return new;
end $$;
create trigger withdraw_unapproved after update of approved_at on private.clip_submissions
 for each row when(new.approved_at is null) execute function private.withdraw_unapproved();
