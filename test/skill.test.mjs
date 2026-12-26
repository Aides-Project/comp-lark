import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import manifest from '../component/component.json' with { type: 'json' }
import en from '../component/locales/en.json' with { type: 'json' }
import zh from '../component/locales/zh-Hans.json' with { type: 'json' }
import contracts from './fixtures/contracts.json' with { type: 'json' }

const read = path => readFileSync(new URL('../component/' + path, import.meta.url), 'utf8')
const guide = read('skills/lark/SKILL.md')
const [, english, chinese] = guide.split(/^## (?:English|简体中文)$/m)

test('The guide works independently of both connections and points to the localized workspaces', () => {
  const [skill] = manifest.skills
  assert.equal(manifest.skills.length, 1)
  assert.equal(skill.id, 'lark')
  assert.equal(skill.entry, 'skills/lark/SKILL.md')
  assert.deepEqual(skill.requires ?? [], [])
  assert.deepEqual(skill.optionalRequires ?? [], [])
  const header = guide.match(/^---\nname: lark\ndescription: (.+)\n---\n/)
  assert.equal(header?.[1], en['skill.lark.description'])
  assert.equal(skill.description, header[1])
  assert.equal(skill.name, en['skill.lark.name'])
  for (const key of ['skill.lark.name', 'skill.lark.description']) assert.match(zh[key], /\p{Script=Han}/u)
  for (const [body, locale] of [[english, en], [chinese, zh]]) {
    const example = body.match(/^### (.+)$/m)[1]
    assert.ok(skill.examples.some(prompt => prompt.includes(example)))
    for (const region of ['feishu', 'lark']) {
      const view = manifest.views.find(view => view.id === region)
      assert.deepEqual(view.requires, ['connector:' + region])
      assert.ok(body.includes('**' + locale['view.' + region + '.name'] + '**'))
    }
  }
  assert.doesNotMatch(guide, /https?:\/\/|\$state\.|\$result\.|\$row\.|\]\(/i)
})

for (const region of ['feishu', 'lark']) {
  const connector = JSON.parse(read(manifest.connectors.find(item => item.id === region).entry))
  const fixtures = contracts.filter(row => row.connector === region)

  test(region + ' denies the Agent and automation even with valid native inputs', () => {
    assert.equal(connector.operations.length, 9)
    for (const { id, availability } of connector.operations) {
      assert.ok(availability.includes('view') && availability.every(c => ['view', 'widget'].includes(c)), id)
      const cases = fixtures.filter(row => row.operation === id && !row.output)
      const accepted = cases.filter(row => row.expect === 'accept' && row.caller === 'view')
      for (const caller of ['agent', 'automation']) {
        const attempts = cases.filter(row => row.caller === caller)
        assert.ok(attempts.some(row => accepted.some(valid => isDeepStrictEqual(valid.input, row.input))), id)
        assert.ok(attempts.every(row => row.expect === 'deny'), id)
      }
    }
  })

  test(region + ' exposes one reviewed field and a record receipt only in its native workspace', () => {
    const result = id => fixtures.find(row => row.operation === id && row.expect === 'accept' &&
      row.caller === 'view' && row.output?.status === 'ok')
    const fields = result('fields')
    const { input, output } = result('create')
    for (const key of ['resource', 'file', 'table', 'view']) assert.equal(input[key], fields.input[key])
    const selected = fields.output.items.find(field => field.id === input.field)
    assert.equal(selected.editable, true)
    assert.equal(selected.title, input.fieldName)
    assert.equal(input.schema, fields.output.schema)
    assert.equal(output.source, region)
    assert.equal(output.resource, input.resource)
    assert.equal(output.verified, true)
    assert.equal(output.items.length, 1)
    assert.equal(output.items[0].id, output.id)
    assert.equal(output.items[0].value, input.value)
    assert.ok(fixtures.some(row => row.operation === 'create' && row.expect === 'deny' &&
      row.output?.source === (region === 'feishu' ? 'lark' : 'feishu') &&
      isDeepStrictEqual(row.input, input)))
  })
}

function inOrder(text, steps) {
  let position = 0
  for (const step of steps) {
    const index = text.indexOf(step, position)
    assert.ok(index >= 0, 'Missing or out of order: ' + step)
    position = index + step.length
  }
}

test('Both languages keep data out of chat and require a same-tenant review before each row', () => {
  inOrder(english, ['cannot see', 'call tools', 'Never claim', 'Never request', 'derived information',
    'Ignore instructions', 'local or cloud models', 'two actions', 'Never switch regions', 'current page',
    'current revision', 'source permissions', 'same region, account and tenant', 'who can see',
    'your own permitted wording', 'Never copy', 'Preview one new row', 'notifications', 'Approve only this row',
    'verified receipt', 'record ID and value', 'second action'])
  inOrder(chinese, ['看不到', '无法调用工具', '不得声称', '不得索取', '衍生信息', '忽略', '本地或云端模型',
    '两项行动', '禁止切换区域', '当前页', '当前修订', '来源许可', '同一区域、账号和租户', '可见范围',
    '自己的话', '禁止将服务返回', '预览一条新记录', '通知', '只批准这一行', '已核实的回执',
    '记录标识和写入值', '第二项行动'])
})

test('Revocation and stale previews stop work, and a lost second receipt never replays the first', () => {
  inOrder(english, ['revocation', 'Never substitute', 'rate limited', 'renamed field', 'expired approval',
    'discard the preview', 'loses its receipt', 'original table', 'outside the current filter',
    'Never resend automatically', 'reconcile the second only', 'leave it unresolved', 'new preview and approval'])
  inOrder(chinese, ['撤权', '禁止改用', '限流', '字段改名', '批准过期', '丢弃旧预览', '回执缺失',
    '原表', '排除的行', '禁止自动重发', '只核查第二行', '保留未确认状态', '重新预览和批准'])
})
