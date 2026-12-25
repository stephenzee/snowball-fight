/* global process */
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const servers = []
function server(args) {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log = (log + data).slice(-12000) })
  servers.push(child)
  return { child, getLog: () => log }
}
async function ready(url, running) {
  for (let i = 0; i < 150; i++) {
    if (running.child.exitCode !== null) throw new Error(running.getLog())
    try { if ((await fetch(url)).ok) return } catch { /* Wait for this test-owned server to bind. */ }
    await delay(100)
  }
  throw new Error(`Test server did not become ready: ${url}\n${running.getLog()}`)
}
async function run(script, env) {
  const child = spawn(process.execPath, [script], { stdio: 'inherit', env: { ...process.env, ...env } })
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve) })
  if (code !== 0) throw new Error(`${script} failed with exit code ${code}`)
}
try {
  const dev = server(['--host', '127.0.0.1', '--port', '5174', '--strictPort'])
  await ready('http://127.0.0.1:5174/', dev)
  await run('tests/game.browser.mjs', { SNOWDAY_URL: 'http://127.0.0.1:5174/' })
  const preview = server(['preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'])
  await ready('http://127.0.0.1:4173/snowball-fight/', preview)
  await run('tests/site.browser.mjs', { SNOWDAY_SITE_URL: 'http://127.0.0.1:4173/snowball-fight/' })
} finally {
  await Promise.all(servers.map(async child => {
    if (child.exitCode !== null) return
    child.kill('SIGTERM')
    for (let i = 0; i < 30 && child.exitCode === null; i++) await delay(100)
    if (child.exitCode === null) child.kill('SIGKILL')
  }))
  console.log('Temporary browser-test servers stopped.')
}
