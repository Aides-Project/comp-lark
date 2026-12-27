// Explicit integration test for an unsigned local ZIP and a disposable debug workspace.
// No connection credentials, browser flow, models, regional requests or existing user profile.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const { AIDES_COMPONENT_CLI: cli, AIDES_DEBUG_SERVER: server } = process.env
const zip = process.argv[2]
assert(zip && isAbsolute(cli) && isAbsolute(server))
const { manageRequest, checkInstallation, planWidgetPlacement, checkWidgetPlacement } =
  await import(new URL('./lib/isolated.mts', pathToFileURL(cli)))
const run = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args]))
assert.equal(run('verify', zip, zip + '.sha256').ok, true)
const { manifest, hostRequirements } = run('inspect', zip)
assert.equal(manifest.id, 'lark')
assert.deepEqual(hostRequirements, { service: 1, ecosystemServices: 2, serviceGroups: 1, widgetPresentation: 1 })

const listener = createServer().listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
listener.close()
await once(listener, 'close')
const home = realpathSync(mkdtempSync(join(tmpdir(), 'lark-check-')))
const data = join(home, 'workspace')
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, TMPDIR: home,
  AIDES_DATA_DIR: data, AIDES_TEST_COMPONENT_ROOT: data, AIDES_MODEL_CACHE_DIR: join(home, 'models'),
  AIDES_HOST: '127.0.0.1', AIDES_PORT: String(port)
}
const child = spawn(server, ['serve'], { cwd: home, env, stdio: 'ignore' })
const stopped = once(child, 'exit').catch(() => {})
const interrupt = () => child.kill('SIGTERM')
process.once('SIGINT', interrupt)
process.once('SIGTERM', interrupt)
let token
async function call(route, body, denied = false) {
  const reply = await fetch('http://127.0.0.1:' + port + '/api/v1/' + route, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  const context = [route, body?.action, reply.status].join(' ')
  if (denied) {
    assert.ok([400, 403, 409, 422].includes(reply.status), context)
    return reply.status
  }
  assert.ok(reply.ok, context)
  return reply.json()
}

try {
  for (let i = 0; ; i++) {
    assert(i < 100 && child.pid && child.exitCode === null && child.signalCode === null)
    if (await call('health').then(v => v.status === 'ok', () => false)) break
    await delay(100)
  }
  const code = execFileSync(server, ['invite'], { env, cwd: home, encoding: 'utf8' }).trim()
  token = (await call('pair', { name: 'Lark offline test', code })).token
  assert(token)
  const area = randomUUID().toUpperCase()
  await call('areas', { name: 'Synthetic planning', icon: 'book', id: area })
  const api = (action, fields, denied) =>
    call('components/manage', manageRequest(action, fields, hostRequirements), denied)
  const catalog = () => api('catalog', { area, localeCapability: 3 })
  const change = async (action, fields, denied) => api(action, { revision: (await catalog()).revision, ...fields }, denied)
  const initial = await catalog()
  const { workspaceID } = initial
  assert.equal(initial.installations.length, 0)
  const install = manageRequest('install', { revision: initial.revision, zip: readFileSync(zip).toString('base64') }, hostRequirements)
  const legacy = structuredClone(install)
  delete legacy.hostCapabilities.serviceGroups
  const incompatible = await call('components/manage', legacy, true)
  assert.equal((await catalog()).installations.length, 0)
  const { installation, generation } = await call('components/manage', install)
  checkInstallation(await catalog(), hostRequirements, installation, generation)
  const membership = { area, installation, generation, workspaceID }
  await change('join', membership)
  const [installed] = (await catalog()).installations
  assert.deepEqual(installed.languages, ['en', 'zh-Hans'])
  for (const { id, entry } of manifest.widgets) {
    const { size, widgetPresentation } = JSON.parse(readFileSync(new URL('../component/' + entry, import.meta.url)))
    assert.deepEqual(installed.widgetTemplates[id], { size, widgetPresentation })
    for (const row of widgetPresentation.sample.rows) {
      for (const ref of Object.values(row)) {
        for (const language of installed.languages) assert.ok(installed.locales[language][ref.slice(6)])
      }
    }
  }
  for (const lang of installed.languages) {
    const names = JSON.parse(readFileSync(new URL('../component/locales/' + lang + '.json', import.meta.url)))
    for (const group of ['connectors', 'views', 'widgets', 'skills']) {
      for (const item of manifest[group]) {
        const key = group.slice(0, -1) + '.' + item.id + '.name'
        assert.equal(installed.locales[lang][key], names[key])
      }
    }
    for (const region of ['feishu', 'lark']) {
      const key = 'connector.' + region + '.resourceHint'
      assert.equal(installed.locales[lang][key], names[key])
      assert.ok(names[key].includes(region + '.'))
    }
    assert.equal(installed.locales[lang]['page.open'], undefined)
    for (const region of ['feishu', 'lark']) {
      assert.equal(installed.locales[lang]['tile.' + region + '.folder'], names['tile.' + region + '.folder'])
      assert.equal(installed.locales[lang]['tile.' + region + '.connection'], undefined)
    }
    console.log(lang, 'verified titles and both regional folder hints')
  }

  const regions = process.argv[3] === '--international-first' ? ['lark', 'feishu'] : ['feishu', 'lark']
  const live = new Map()
  const selected = async (kind, entry) => (await catalog()).bindings.find(row => row.kind === kind && row.entry === entry)
  const bind = async (kind, entry, options = {}, denied = false) =>
    change('bind', { binding: { area, installation, kind, entry, enabled: true, ...options } }, denied)
  const pageScope = ({ id, version }) => ({ area, binding: id, version, presentationVersion: 4 })
  const placeWidget = async (entry, connector) => {
    const snapshot = await catalog()
    const matches = snapshot.bindings.filter(row => row.kind === 'widget' && row.entry === entry &&
      row.connector === connector && row.area === area && row.installation === installation)
    assert.equal(matches.length, 1)
    const [widget] = matches
    const request = planWidgetPlacement(snapshot, widget, randomUUID().toUpperCase())
    if (request) {
      assert.equal(await api('page', pageScope(widget), true), 403)
      const receipt = await api('widgetLayout', request)
      checkWidgetPlacement(await catalog(), request, receipt)
      console.log(entry, 'verified hidden page denial and placement receipt')
    }
    return widget.id
  }
  const loadPage = async (entry, kind, expectedID) => {
    const selectedPage = await selected(kind, entry)
    if (kind === 'widget') assert.equal(selectedPage.id, expectedID)
    const scope = pageScope(selectedPage)
    const { page } = await api('page', scope)
    const path = '../component/' + kind + 's/' + entry + '.json'
    const expected = JSON.parse(readFileSync(new URL(path, import.meta.url)))
    if (kind === 'widget') delete expected.widgetPresentation
    assert.deepEqual(page, expected)
    return scope
  }
  const withoutAccount = async (scope, operation, input, widget = false) => {
    const status = await api('invoke', { ...scope, operation, input,
      ...(widget ? { readOnly: true, source: operation } : {}),
      requestID: randomUUID(), timeZone: 'UTC', locale: widget ? 'zh-Hans' : 'en' }, true)
    assert.equal(status, 403)
    return status
  }
  await bind('skill', 'lark')
  assert.deepEqual((await catalog()).bindings.map(row => row.kind), ['skill'])
  for (const entry of regions) {
    const uses = installed.connectors[entry].purposeUses
    assert.equal(Object.keys(uses).length, 9)
    for (const allowed of Object.values(uses)) assert.deepEqual(allowed, ['display'])
    const auth = await api('oauthProfiles', { workspaceID, installation, entry })
    assert.ok(['missingReview', 'untrustedComponent', 'unregistered'].includes(auth.availability), auth.availability)
    assert.equal(auth.profiles.length, 0)
    assert.equal(auth.manualScopes?.length ?? 0, 0)
    const resource = entry + '.tenant.folder'
    const grants = { operations: ['search', 'tables', 'views', 'fields', 'records'],
      resources: [resource], dataPurposes: ['display'] }
    const unknownAccount = await bind('connector', entry, { ...grants, connection: randomUUID().toUpperCase() }, true)
    assert.equal(unknownAccount, 403)
    assert.equal(await selected('connector', entry), undefined)
    await bind('connector', entry, grants)
    const connector = await selected('connector', entry)
    assert.ok(!connector.connection)
    const configuration = { resource, file: 'baseA', table: 'tblA', view: 'vewA' }
    const peer = regions.find(region => region !== entry)
    const wrongRegion = await bind('view', peer, { connector: connector.id }, true)
    assert.equal(wrongRegion, 403)
    const wrongWidget = await bind('widget', peer, { connector: connector.id, configuration }, true)
    assert.equal(wrongWidget, 403)
    assert.equal((await catalog()).bindings.filter(b => b.connector === connector.id && b.kind === 'view').length, 0)
    await bind('view', entry, { connector: connector.id })
    await bind('widget', entry, { connector: connector.id, configuration })
    const widgetID = await placeWidget(entry, connector.id)
    const view = await loadPage(entry, 'view')
    const widget = await loadPage(entry, 'widget', widgetID)
    const search = await withoutAccount(view, 'search', { resource, query: '', page: '1' })
    const records = await withoutAccount(widget, 'records', configuration, true)
    const [enabled] = (await catalog()).installations
    assert.notEqual(enabled.localeStamp, installed.localeStamp)
    for (const lang of installed.languages) {
      for (const key of ['page.' + entry + '.account', 'tile.' + entry + '.connection']) assert.ok(enabled.locales[lang][key])
    }
    live.set(entry, { connector, view, widget })
    console.log({ entry, availability: auth.availability, unknownAccount, wrongRegion, wrongWidget, search, records })
  }
  assert.equal((await catalog()).bindings.length, 7)
  for (const [entry, { connector, view, widget }] of live) {
    for (const page of [view, widget]) {
      await change('remove', { binding: page.binding })
      assert.equal(await api('page', page, true), 403)
    }
    await change('remove', { binding: connector.id })
    const [closed] = (await catalog()).installations
    for (const lang of installed.languages) {
      assert.equal(closed.locales[lang]['page.' + entry + '.account'], undefined)
      // Setup labels remain available for a new binding. Labels specific to live pages must disappear.
      const label = 'tile.' + entry + '.folder'
      assert.equal(closed.locales[lang][label], installed.locales[lang][label])
      assert.equal(closed.locales[lang]['tile.' + entry + '.connection'], undefined)
    }
    live.delete(entry)
    for (const [remaining, sibling] of live) {
      await loadPage(remaining, 'view')
      await loadPage(remaining, 'widget', sibling.widget.binding)
      console.log(remaining, 'still opens independently after removing', entry)
    }
  }
  assert.deepEqual((await catalog()).bindings.map(row => row.kind), ['skill'])
  await change('leave', membership)
  await change('uninstall', { installation })
  const final = await catalog()
  assert.equal(final.installations.length, 0)
  assert.equal(final.bindings.length, 0)
  console.log({ incompatible, uninstalled: true, remainingBindings: final.bindings.length })
} finally {
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await stopped
    clearTimeout(timer)
  }
  rmSync(home, { recursive: true, force: true })
}
