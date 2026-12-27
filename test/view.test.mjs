import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import fixtures from './fixtures/contracts.json' with { type: 'json' }

const load = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
const flatten = nodes => nodes.flatMap(node => [node, ...flatten(node.children ?? [])])
const reads = ['search', 'blocks', 'tables', 'views', 'fields', 'records']

function parameters(action, state) {
  return Object.fromEntries(Object.entries(action.input).map(([key, ref]) => {
    assert.equal(ref, '$state.' + key)
    assert.equal(typeof state[key], 'string', key)
    return [key, state[key]]
  }))
}

for (const region of ['feishu', 'lark']) {
  const view = load('views/' + region + '.json')
  const controls = flatten(view.layout)
  const results = controls.filter(node => node.type === 'result')
  const { operations } = load('connectors/' + region + '.json')
  const accepted = fixtures.filter(f => f.connector === region && f.caller === 'view' &&
    f.expect === 'accept' && f.output)
  const action = id => view.actions.find(item => item.id === id)

  test(region + ' opens without a request and offers only an explicit folder read', () => {
    assert.equal(view.presentationVersion, 4)
    assert.equal(view.title, '@l10n:view.' + region + '.name')
    assert.equal(view.accessibility, '@l10n:page.' + region + '.access')
    assert.deepEqual(Object.keys(view).sort(),
      ['accessibility', 'actions', 'emptyState', 'errorState', 'layout', 'presentationVersion', 'state', 'title'])
    assert.deepEqual(controls.filter(n => n.type === 'binding').map(n => n.title),
      ['@l10n:page.' + region + '.account'])
    assert.ok(controls.some(n => n.text === '@l10n:page.' + region + '.hint'))
    assert.deepEqual(controls.filter(n => n.id).map(n => n.id), ['resource', 'query', 'page'])
    assert.equal(controls.find(n => n.id === 'resource').required, true)
    assert.deepEqual(controls.filter(n => n.type !== 'result' && n.action).map(n => [n.type, n.action]),
      [['input', 'search'], ['input', 'search'], ['input', 'search'], ['button', 'search']])
    for (const node of controls) {
      assert.ok(['binding', 'form', 'text', 'group', 'input', 'button', 'result'].includes(node.type))
      for (const key of ['source', 'documents', 'initialField', 'createAction', 'target']) assert.ok(!(key in node))
      for (const key of ['title', 'text', 'accessibility']) if (key in node) assert.match(node[key], /^@l10n:page\./)
    }
    const resource = region + '.team.folder'
    const state = { ...view.state, resource, file: 'unrelated', text: 'not for search' }
    assert.deepEqual(parameters(action('search'), state), { resource, query: '', page: '1' })
    const changed = { ...state, resource: region + '.other.folder', query: '日程', page: '2' }
    assert.deepEqual(parameters(action('search'), changed), { resource: changed.resource, query: '日程', page: '2' })
  })

  test(region + ' projects only the declared inputs and visible result fields', () => {
    assert.deepEqual(view.actions.map(a => a.id), operations.map(op => op.id))
    assert.deepEqual(results.map(n => n.action), view.actions.map(a => a.id))
    const keys = new Set()
    for (const { id, operation, input, name } of view.actions) {
      const op = operations.find(o => o.id === id)
      assert.equal(operation, id)
      assert.equal(op.connection, region)
      assert.ok(op.availability.includes('view'))
      assert.equal(name, '@l10n:page.action.' + id)
      assert.deepEqual(Object.keys(input).sort(), Object.keys(op.input.properties).sort())
      for (const key in input) {
        keys.add(key)
        assert.equal(view.state[key], key === 'page' ? '1' : '')
      }
      const result = results.find(n => n.action === id)
      assert.equal(result.itemsKey, 'items')
      assert.equal(result.title, '@l10n:page.result.' + id)
      assert.deepEqual(Object.keys(result.columns), result.fields)
      for (const key of ['id', 'title']) assert.ok(result.fields.includes(key))
      for (const [key, column] of Object.entries(result.columns)) {
        assert.ok(key in op.output.properties.items.items.properties)
        assert.match(column.label, /^@l10n:page\.column\./)
        // The lines and path renderers add a direct pasteboard export button.
        assert.ok(!['lines', 'path'].includes(column.format))
        assert.ok(!['options', 'before', 'version', 'schema', 'revision'].includes(key))
      }
      assert.equal(result.fields.includes('link'), ['search', 'blocks', 'records'].includes(id))
      assert.equal(result.fields.includes('editable'), ['fields', 'records'].includes(id))
      const cases = accepted.filter(f => f.operation === id)
      if (reads.includes(id)) assert.deepEqual(cases.map(f => f.output.status).sort(),
        ['empty', 'offline', 'ok', 'partial', 'rateLimited'])
      for (const { input: sample, output } of cases) {
        const projected = parameters(action(id), { ...view.state, ...sample, secret: 'excluded' })
        for (const [key, value] of Object.entries(projected)) assert.equal(value, sample[key] ?? view.state[key])
        assert.equal(output.resource, projected.resource)
        assert.equal(output.source, region)
        for (const item of output.items) {
          const shown = Object.fromEntries(result.fields.filter(k => k in item).map(k => [k, item[k]]))
          assert.equal(shown.id, item.id)
          assert.equal(shown.title, item.title)
          if (result.fields.includes('link')) assert.equal(shown.link, item.link)
        }
      }
    }
    assert.deepEqual(new Set(Object.keys(view.state)), keys)
  })

  test(region + ' requires a fresh selection and shows each edit receipt separately', () => {
    const cell = ['resource', 'file', 'table', 'view', 'field', 'fieldName', 'schema', 'value']
    const required = {
      append: ['resource', 'file', 'document', 'revision', 'version', 'text'],
      create: cell,
      update: [...cell, 'record', 'version', 'before']
    }
    for (const [id, fields] of Object.entries(required)) {
      assert.deepEqual(Object.keys(action(id).input), fields)
      const selected = accepted.find(f => f.operation === id && f.output.verified)
      const draft = { ...view.state, ...selected.input, query: 'private', link: 'untrusted', page: '17' }
      assert.deepEqual(parameters(action(id), draft), selected.input)
      for (const field of fields) {
        const missing = { ...draft }
        delete missing[field]
        assert.throws(() => parameters(action(id), missing), { code: 'ERR_ASSERTION' })
      }
      const receipt = selected.output.items[0]
      assert.equal(selected.output.id, receipt.id)
      const result = results.find(n => n.action === id)
      if (id === 'append') {
        assert.equal(receipt.title, draft.text)
        assert.notEqual(selected.output.revision, draft.revision)
      } else {
        assert.ok(result.fields.includes('value'))
        assert.equal(receipt.value, draft.value)
        if (id === 'update') assert.equal(receipt.id, draft.record)
      }
      assert.ok(controls.every(n => n.type === 'result' || n.action !== id))
    }
    assert.ok(controls.some(n => n.text === '@l10n:page.unknown'))
    assert.ok(controls.some(n => n.text === '@l10n:page.review'))
    assert.ok(controls.some(n => n.text === '@l10n:page.recover'))
  })
}
