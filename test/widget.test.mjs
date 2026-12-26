import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import fixtures from './fixtures/contracts.json' with { type: 'json' }

const read = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
const controls = nodes => nodes.flatMap(n => [n, ...controls(n.children ?? [])])

for (const region of ['feishu', 'lark']) {
  const widget = read('widgets/' + region + '.json')
  const { operations } = read('connector/' + region + '.json')
  const records = operations.find(op => op.id === 'records')
  const samples = fixtures.filter(f => f.caller === 'widget' && f.connector === region)
  const accepted = samples.filter(f => f.operation === 'records' && f.expect === 'accept' && f.output)
  const nodes = controls(widget.layout)

  test(region + ' opens only its own workspace and reads only its own records', () => {
    assert.equal(widget.presentationVersion, 4)
    assert.equal(widget.target, region)
    assert.equal(widget.title, '@l10n:widget.' + region + '.name')
    assert.equal(widget.accessibility, '@l10n:tile.' + region + '.access')
    assert.deepEqual(operations.filter(op => op.availability.includes('widget')), [records])
    assert.equal(records.connection, region)
    assert.equal(records.execution.profile.id, region)
    assert.deepEqual(records.effects, ['read', 'outbound'])
    assert.deepEqual(records.output.properties.source.enum, [region])
    for (const op of operations.filter(op => op !== records)) {
      assert.ok(samples.some(s => s.operation === op.id && s.expect === 'deny'), op.id)
    }
    for (const key of ['actions', 'navigation', 'refresh', 'state', 'chat']) assert.ok(!(key in widget))
    for (const node of nodes) {
      assert.ok(['list', 'text', 'row', 'binding'].includes(node.type))
      for (const key of ['action', 'target', 'reference', 'documents', 'asset', 'arguments']) assert.ok(!(key in node))
      if (node.source) assert.equal(node.source, 'records')
    }
  })

  test(region + ' requires one folder, Base, table and saved view without defaults or filters', () => {
    const schema = widget.configuration
    assert.equal(schema.type, 'object')
    assert.equal(schema.additionalProperties, false)
    assert.deepEqual(schema.required, ['resource', 'file', 'table', 'view'])
    assert.deepEqual(schema.required, records.input.required)
    assert.deepEqual(Object.keys(schema.properties), schema.required)
    for (const key of schema.required) {
      const { title, description, ...shape } = schema.properties[key]
      assert.deepEqual(shape, records.input.properties[key])
      const label = '@l10n:tile.' + (key === 'resource' ? region + '.folder' : key)
      assert.equal(title, label)
      assert.equal(description, label + 'Hint')
    }
    assert.deepEqual(widget.dataSources, [{
      id: 'records', name: widget.title, operation: 'records',
      input: { resource: '$state.resource', file: '$state.file', table: '$state.table', view: '$state.view' }
    }])
    const [source] = widget.dataSources
    for (const { input, output } of accepted) {
      const state = { ...input, query: 'secret', field: 'fldPrivate', page: '8', value: 'secret', link: 'secret' }
      const resolved = Object.fromEntries(Object.entries(source.input).map(([k, v]) => [k, state[v.slice(7)]]))
      assert.deepEqual(resolved, input)
      assert.ok(resolved.resource.startsWith(region + '.'))
      assert.equal(output.resource, input.resource)
      assert.equal(output.source, region)
    }
  })
}
