import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readWorkspaces, selectChecks } from './affected.mjs'

export function selectDeployments(files, lockChanges, workspaces = readWorkspaces()) {
  const paths = files.filter((file) => file !== 'pnpm-lock.yaml')
  if (paths.length !== files.length) {
    // Turbo compares resolved dependencies, including transitive changes.
    const packages = lockChanges()
    const changed = workspaces.filter((w) => packages.some((item) => item.name === w.name))
    if (!changed.length) return selectChecks([], workspaces, true).apps
    for (const w of changed) paths.push(w.path + '/package.json')
  }
  return selectChecks(paths, workspaces).apps
}

function shouldBuild() {
  if (process.env.VERCEL_ENV !== 'production') return false
  const base = process.env.VERCEL_GIT_PREVIOUS_SHA
  if (!/^[a-f0-9]{40}$/.test(base ?? '')) return true
  // Vercel runs ignoreCommand in each project's Root Directory, before install.
  const app = JSON.parse(readFileSync('package.json', 'utf8')).name
  process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
  const workspaces = readWorkspaces()
  if (!workspaces.some((w) => w.name === app && w.scripts?.build)) return true
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  if (base === head) return true
  const files = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, head], {
    encoding: 'utf8'
  })
    .split('\0')
    .filter(Boolean)
  const apps = selectDeployments(
    files,
    () => {
      const output = execFileSync(
        'npx',
        [
          '--yes',
          'turbo@2.11.17',
          'query',
          'affected',
          '--packages',
          '--base',
          base,
          '--head',
          head
        ],
        { encoding: 'utf8', timeout: 30000 }
      )
      return JSON.parse(output).data.affectedPackages.items
    },
    workspaces
  )
  console.log('Affected apps', apps)
  return apps.includes(app)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Vercel interprets 0 as skip and 1 as build.
  try {
    process.exitCode = shouldBuild() ? 1 : 0
  } catch {
    console.log('Comparison unavailable. Proceeding with build.')
    process.exitCode = 1
  }
}
