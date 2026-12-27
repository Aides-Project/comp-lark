import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import fixtures from './fixtures/contracts.json' with { type: 'json' }

const read = path => JSON.parse(readFileSync(new URL('../component/' + path, import.meta.url)))
const controls = nodes => nodes.flatMap(n => [n, ...controls(n.children ?? [])])

for (const region of ['feishu', 'lark']) {
  const widget = read('widgets/' + region + '.json')
  const { operations } = read('connectors/' + region + '.json')
  const records = operations.find(op => op.id === 'records')
  const samples = fixtures.filter(f => f.caller === 'widget' && f.connector === region)
  const accepted = samples.filter(f => f.operation === 'records' && f.expect === 'accept' && f.output)
  const nodes = controls(widget.layout)

  test(region + ' previews static follow-up titles and record IDs in three sizes', () => {
    assert.equal(widget.size, 'medium')
    const { version, variants, sample } = widget.widgetPresentation
    assert.equal(version, 1)
    assert.deepEqual(variants, { small: { maxRows: 1 }, medium: { maxRows: 3 }, large: { maxRows: 6 } })
    assert.ok(sample.rows.length > variants.medium.maxRows && sample.rows.length <= variants.large.maxRows)
    for (const language of ['en', 'zh-Hans']) {
      const labels = read('locales/' + language + '.json')
      const ids = new Set()
      for (const row of sample.rows) {
        assert.deepEqual(Object.keys(row).sort(), ['title', 'value'])
        for (const ref of Object.values(row)) assert.ok(ref.startsWith('@l10n:widget.' + region + '.sample.'))
        assert.match(labels[row.title.slice(6)], language === 'en' ? /[a-z]/i : /\p{Script=Han}/u)
        const id = labels[row.value.slice(6)]
        assert.match(id, /^rec[A-Za-z0-9]+$/)
        ids.add(id)
      }
      assert.equal(ids.size, sample.rows.length)
    }
  })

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

  test(region + ' keeps table, view and local check time distinct from the empty and error states', () => {
    const [binding] = nodes.filter(n => n.type === 'binding')
    assert.deepEqual(binding, { type: 'binding', title: '@l10n:tile.' + region + '.connection' })
    assert.equal(widget.emptyState, '@l10n:tile.empty')
    assert.equal(widget.errorState, '@l10n:tile.error')
    assert.equal(widget.layout.at(-1).text, '@l10n:tile.more')
    const headers = nodes.filter(n => n.type === 'text' && n.source)
    assert.deepEqual(headers.map(n => n.fields), [['tableName'], ['viewName'], ['asOf']])
    for (const { fields: [key], columns } of headers) {
      assert.ok(records.output.properties[key])
      assert.ok(nodes.some(n => n.text === columns[key].label))
      assert.match(columns[key].label, /^@l10n:tile\./)
    }
    assert.deepEqual(headers[2].columns.asOf, {
      label: '@l10n:tile.checked', format: 'dateTime', timeZone: 'local'
    })
    // The native dashboard shows incomplete, disconnected and throttled states
    // from status and suppresses the normal empty message while a warning is active.
    assert.deepEqual(accepted.map(s => s.output.status).sort(), ['empty', 'offline', 'ok', 'partial', 'rateLimited'])
    for (const { output } of accepted) {
      assert.ok(Number.isFinite(Date.parse(output.asOf)))
      if (output.status === 'partial') assert.ok(output.next && output.items.length)
      if (['empty', 'offline', 'rateLimited'].includes(output.status)) assert.equal(output.items.length, 0)
      if (output.status === 'rateLimited') assert.ok(output.retryAfter > 0)
      if (['ok', 'partial', 'empty'].includes(output.status)) assert.ok(output.tableName && output.viewName)
    }
  })

  test(region + ' identifies same-title records without displaying links or editable values', () => {
    const lists = nodes.filter(n => n.type === 'list')
    assert.equal(lists.length, 1)
    const [list] = lists
    assert.equal(list.source, 'records')
    assert.deepEqual(list.fields, ['title', 'id'])
    assert.deepEqual(list.columns, {
      title: { label: '@l10n:tile.title' },
      id: { label: '@l10n:tile.id', detail: true }
    })
    const sample = accepted.find(f => f.output.status === 'ok').output.items[0]
    assert.deepEqual(Object.keys(sample).sort(), ['id', 'link', 'title'])
    const input = ['recA', 'recB'].map(id => ({ ...sample, id, title: '跟进 · Review', value: 'private' }))
    const visible = input.map(row => list.fields.map(key => row[key]))
    assert.deepEqual(visible, [['跟进 · Review', 'recA'], ['跟进 · Review', 'recB']])
    assert.ok(nodes.filter(n => n.source).every(n => ['list', 'text'].includes(n.type)))
  })
}
