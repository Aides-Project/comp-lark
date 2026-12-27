import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import manifest from '../component/component.json' with { type: 'json' }
import fixtures from './fixtures/contracts.json' with { type: 'json' }

const regions = { feishu: 'feishu.cn', lark: 'larksuite.com' }
const read = entry => JSON.parse(readFileSync(new URL('../component/' + entry, import.meta.url)))
const operations = ['search', 'blocks', 'append', 'tables', 'views', 'fields', 'records', 'create', 'update']
const write = { append: 'update', create: 'create', update: 'update' }

test('one installation with independent regional accounts', () => {
  assert.equal(manifest.id, 'lark')
  assert.equal(manifest.minAidesVersion, '0.8.6')
  assert.deepEqual(manifest.connectors.map(c => c.id), Object.keys(regions))
  assert.deepEqual(new Set(fixtures.map(f => f.connector)), new Set(Object.keys(regions)))
})

for (const { id, entry } of manifest.connectors) {
  const connector = read(entry)
  const ops = Object.fromEntries(connector.operations.map(op => [op.id, op]))
  const cases = key => fixtures.filter(f => f.connector === id && f.operation === key)

  test(id + ' binds each action to the regional service, folder and caller', () => {
    assert.equal(entry, 'connectors/' + id + '.json')
    assert.deepEqual(Object.keys(connector).sort(), ['connections', 'operations', 'resources'])
    assert.deepEqual(connector.connections, [{ id, origin: 'https://open.' + regions[id] }])
    assert.deepEqual(connector.resources, [{ id: 'folder', type: 'resource' }])
    assert.deepEqual(connector.operations.map(op => op.id), operations)
    for (const op of connector.operations) {
      const action = write[op.id] ?? 'read'
      assert.equal(op.connection, id)
      assert.deepEqual(op.resources, ['folder'])
      assert.deepEqual(op.execution, { adapter: 'host', version: 1, capability: 'service', action, profile: { id } })
      assert.deepEqual(op.effects, [action, 'outbound'])
      assert.deepEqual(op.availability, op.id === 'records' ? ['view', 'widget'] : ['view'])
      assert.ok(op.aliases.some(s => /\p{Script=Han}/u.test(s)))
      assert.ok(op.input.required.includes('resource'))
      assert.equal(op.input.properties.resource.format, 'resource')
      assert.equal(op.input.additionalProperties, false)
      assert.equal(op.output.additionalProperties, false)
      assert.deepEqual(op.output.required.toSorted(), ['asOf', 'items', 'resource', 'source', 'status'])
      assert.deepEqual(op.output.properties.source.enum, [id])
      assert.equal(op.output.properties.items.items.additionalProperties, false)
    }
  })

  test(id + ' rejects swapped sources and unintended callers in every contract', () => {
    for (const op of connector.operations) {
      const rows = cases(op.id)
      for (const caller of ['view', 'widget', 'agent', 'automation']) {
        const expect = op.availability.includes(caller) ? 'accept' : 'deny'
        assert.ok(rows.some(f => f.caller === caller && f.expect === expect && !f.output), op.id + ' ' + caller)
      }
      assert.ok(rows.some(f => f.expect === 'deny' && f.output && f.output.source !== id))
      for (const { input, output } of rows.filter(row => row.expect === 'accept')) {
        assert.ok(input.resource.startsWith(id + '.'))
        if (!output) continue
        assert.equal(output.source, id)
        assert.equal(output.resource, input.resource)
        for (const { link } of output.items) {
          if (link) assert.equal(new URL(link).hostname, 'org.' + regions[id])
        }
      }
    }
  })

  test(id + ' binds every edit to a reviewed document revision or field and row', () => {
    const field = ['resource', 'file', 'table', 'view', 'field', 'fieldName', 'schema', 'value']
    const inputs = {
      append: ['resource', 'file', 'document', 'revision', 'version', 'text'],
      create: field, update: [...field, 'record', 'before', 'version']
    }
    for (const [key, keys] of Object.entries(inputs)) {
      const op = ops[key]
      assert.deepEqual(op.input.required.toSorted(), keys.toSorted())
      assert.deepEqual(Object.keys(op.input.properties).sort(), keys.toSorted())
      const valid = cases(key).find(f => f.output && f.expect === 'accept')
      assert.equal(valid.output.verified, true)
      assert.equal(valid.output.items.length, 1)
      assert.equal(valid.output.id, valid.output.items[0].id)
      for (const name of ['schema', 'version', 'before', 'revision'].filter(name => keys.includes(name))) {
        assert.ok(cases(key).some(f => f.expect === 'deny' && !(name in f.input)))
      }
    }
    assert.deepEqual(ops.fields.output.properties.items.items.properties.editable, { type: 'boolean' })
    assert.equal(ops.records.output.properties.items.items.properties.version.minLength, 64)
  })

  test(id + ' distinguishes an empty page from interrupted access and limits widget output', () => {
    for (const op of connector.operations.filter(op => !write[op.id])) {
      for (const caller of op.availability) {
        const accepted = cases(op.id).filter(row => row.caller === caller && row.output && row.expect === 'accept')
        assert.deepEqual(accepted.map(f => f.output.status).sort(), ['empty', 'offline', 'ok', 'partial', 'rateLimited'])
        for (const { output } of accepted) {
          if (output.status === 'partial') assert.equal(output.next, '2')
          if (output.status === 'rateLimited') assert.ok(output.retryAfter > 0)
          if (caller === 'widget') {
            assert.equal(output.schema, undefined)
            for (const row of output.items) assert.deepEqual(Object.keys(row).sort(), ['id', 'link', 'title'])
          }
        }
      }
    }
  })
}
