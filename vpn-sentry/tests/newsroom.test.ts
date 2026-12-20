import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'

test('regional roles cannot cross cities or grant themselves access', async () => {
  const db = new PGlite()
  const id = '00000000-0000-0000-0000-000000000001'
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key); insert into auth.users values ('${id}');
 create function auth.uid() returns uuid language sql as $$ select '${id}'::uuid $$;
 grant usage on schema auth to authenticated;
 create table city_config(slug text primary key); insert into city_config values ('a'),('b');`)
    await db.exec(readFileSync('supabase/migrations/20261214000100_newsroom.sql', 'utf8'))
    await db.exec(`insert into news_team values ('${id}','a','reporter');set role authenticated`)
    const permissions = async () =>
      (
        await db.query(
          "select can_report('a') as a, can_report('b') as b, can_report('a',true) as edit"
        )
      ).rows[0]
    expect(await permissions()).toEqual({ a: true, b: false, edit: false })
    await expect(db.exec(`insert into news_team values ('${id}','b','editor')`)).rejects.toThrow()
    await db.exec('reset role; delete from news_team; set role authenticated')
    expect(await permissions()).toEqual({ a: false, b: false, edit: false })
  } finally {
    await db.close()
  }
}, 30000)

test('a source is revocable and publishing needs editorial review of the exact text', async () => {
  const db = new PGlite()
  const id = '00000000-0000-0000-0000-000000000001'
  try {
    await db.exec(`create role anon;create role authenticated; create schema auth; create schema private;
 create table auth.users(id uuid primary key);insert into auth.users values ('${id}');
 create function auth.uid() returns uuid language sql as $$ select '${id}'::uuid $$;
 grant usage on schema auth to authenticated;
 create table city_config(slug text primary key);insert into city_config values ('a');
 create table posts(id bigint generated always as identity primary key,title text,body text,cidade text,published_at timestamptz,user_id uuid);
 alter table posts enable row level security;
 create table channels(id uuid,owner_id uuid);insert into channels values ('${id}','${id}');
 create table private.clip_submissions(id uuid primary key,channel_id uuid,canonical_url text,approved_at timestamptz);
 insert into private.clip_submissions values ('${id}','${id}','test',now());
 create table private.clip_detections(submission_id uuid,phrase_text text,start_ms int,end_ms int);`)
    for (const f of ['100_newsroom', '200_publication', '300_pitches'])
      await db.exec(readFileSync('supabase/migrations/20261214000' + f + '.sql', 'utf8'))
    await db.exec(`insert into news_team values ('${id}','a','reporter');set role authenticated;
 insert into news_sources(clip,city) values ('${id}','a');
 insert into pitches(city,title,body) values ('a','Title','Body')`)
    const publish = (body: string) =>
      db.query(`select publish_pitch(id,$1,'Title') from pitches`, [body])
    expect((await db.query('select * from available_evidence()')).rows).toHaveLength(1)
    expect((await db.query('select * from posts')).rows).toHaveLength(0)
    await expect(publish('Body')).rejects.toThrow()
    await db.exec(
      "delete from news_sources;reset role;update news_team set role='editor';set role authenticated"
    )
    expect((await db.query('select * from available_evidence()')).rows).toHaveLength(0)
    await expect(publish('Stale')).rejects.toThrow()
    await publish('Body')
    await expect(publish('Body')).rejects.toThrow()
    await db.exec('reset role;set role anon')
    expect((await db.query('select title from posts')).rows).toEqual([{ title: 'Title' }])
    await expect(db.query('select * from pitches')).rejects.toThrow()
  } finally {
    await db.close()
  }
}, 30000)
