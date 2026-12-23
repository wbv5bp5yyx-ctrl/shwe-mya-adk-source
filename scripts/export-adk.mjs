import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const root = process.cwd()
const out = resolve(root, 'dist/shwe-mya-adk-backup.adk')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function run(command, args, label) {
  console.log(`\n==> ${label}\n${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${label} failed (exit code ${result.status ?? 'unknown'}).`)
  }
}

const [major] = process.versions.node.split('.').map(Number)
if (major < 22) {
  throw new Error(`Node.js 22+ is required. Current version: ${process.versions.node}`)
}

mkdirSync(dirname(out), { recursive: true })
if (existsSync(out)) rmSync(out)

try {
  run(npm, ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], 'Generate local lockfile')
  run(npm, ['ci', '--no-audit', '--no-fund'], 'Install pinned dependencies')
  run(npm, ['run', 'verify:versions'], 'Verify pinned CLI and Runtime')
  run(npm, ['run', 'adk:version'], 'Verify ADK CLI executable')
  run(npm, ['run', 'test:adapters'], 'Run adapter regression tests')
  run(npm, ['run', 'typecheck'], 'Run TypeScript typecheck')
  run(npm, ['run', 'adk:check'], 'Validate ADK project')
  run(npm, ['run', 'adk:build'], 'Build ADK project')
  run(npm, ['run', 'adk:export'], 'Export credential-free ADK archive')

  if (!existsSync(out) || statSync(out).size === 0) {
    throw new Error('ADK export command completed but the archive is missing or empty.')
  }
  console.log(`\nSUCCESS: ${out} (${statSync(out).size} bytes)`)
} catch (error) {
  console.error(`\nEXPORT STOPPED: ${error.message}`)
  process.exitCode = 1
}
