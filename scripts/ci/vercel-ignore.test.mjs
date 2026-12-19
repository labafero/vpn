import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { readWorkspaces } from './affected.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { selectDeployments } from './vercel-ignore.mjs'

const select = (files, lock) => selectDeployments(files, lock).sort()
test('selects individual apps and shared package consumers', () => {
  for (const name of ['monitor', 'site', 'news', 'sentry']) {
    assert.deepEqual(select(['vpn-' + name + '/server/index.ts']), ['@vpn/' + name])
  }
  assert.deepEqual(select(['packages/auth/src/index.ts']), [
    '@vpn/monitor',
    '@vpn/news',
    '@vpn/site'
  ])
  assert.deepEqual(select(['docs/a.md', 'README.md']), [])
  assert.equal(select(['pnpm-workspace.yaml']).length, 4)
})

test('lockfile changes add affected packages without hiding direct changes', () => {
  const lock = () => [{ name: '@vpn/sentry' }]
  assert.deepEqual(select(['pnpm-lock.yaml', 'vpn-site/app.vue'], lock), [
    '@vpn/sentry',
    '@vpn/site'
  ])
  assert.equal(select(['pnpm-lock.yaml'], () => []).length, 4)
  assert.equal(select(['pnpm-lock.yaml'], () => [{ name: '//' }]).length, 4)
})

test('Vercel skips previews and builds on missing history or same-SHA redeploy', () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  for (const cwd of ['vpn-monitor', 'vpn-site', 'vpn-news', 'vpn-sentry']) {
    const { ignoreCommand } = JSON.parse(readFileSync(cwd + '/vercel.json', 'utf8'))
    function run(env, base) {
      return spawnSync('sh', ['-c', ignoreCommand], {
        cwd,
        env: { ...process.env, VERCEL_ENV: env, VERCEL_GIT_PREVIOUS_SHA: base }
      }).status
    }
    assert.equal(run('preview', head), 0)
    assert.equal(run('production', ''), 1)
    assert.equal(run('production', head), 1)
  }
})

test('production compares all commits since the last successful build of each app', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'vpn-deploy-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const commit = () => {
    git('add', '.')
    git('-c', 'user.name=CI', '-c', 'user.email=ci@example.invalid', 'commit', '-qm', 'test')
    return git('rev-parse', 'HEAD')
  }
  git('init', '-q')
  for (const file of [
    'scripts/ci/vercel-ignore.mjs',
    'scripts/ci/affected.mjs',
    ...readWorkspaces().map((w) => w.path + '/package.json')
  ]) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    copyFileSync(file, join(root, file))
  }
  const base = commit()
  writeFileSync(join(root, 'vpn-monitor', 'page.vue'), 'changed')
  const monitor = commit()
  writeFileSync(join(root, 'README.md'), 'notes')
  commit()
  function run(app, previous) {
    return spawnSync(process.execPath, ['../scripts/ci/vercel-ignore.mjs'], {
      cwd: join(root, app),
      env: { ...process.env, VERCEL_ENV: 'production', VERCEL_GIT_PREVIOUS_SHA: previous }
    }).status
  }
  assert.equal(run('vpn-monitor', base), 1)
  assert.equal(run('vpn-monitor', monitor), 0)
  assert.equal(run('vpn-news', base), 0)
  assert.equal(run('vpn-site', 'a'.repeat(40)), 1)
})
