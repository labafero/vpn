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
