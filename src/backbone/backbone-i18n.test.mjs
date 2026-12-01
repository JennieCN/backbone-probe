import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const src = fs.readFileSync(path.resolve('src/backbone/backbone-i18n.ts'), 'utf8')

test('backbone-i18n zh and en dictionaries have exact key parity and non-empty values', () => {
  const zhMatch = src.match(/zh:\s*\{([\s\S]*?)\},\s*en:\s*\{/)
  const enMatch = src.match(/en:\s*\{([\s\S]*?)\},\s*\}\s*as const/)
  assert.ok(zhMatch, 'zh dictionary block found')
  assert.ok(enMatch, 'en dictionary block found')

  const extractKeys = (block) =>
    [...block.matchAll(/^\s*([a-zA-Z0-9_]+):\s*'([^']+)'/gm)].map((m) => [m[1], m[2]])

  const zhEntries = extractKeys(zhMatch[1])
  const enEntries = extractKeys(enMatch[1])
  assert.ok(zhEntries.length >= 60, `expected >= 60 zh keys, got ${zhEntries.length}`)
  assert.deepEqual(
    zhEntries.map(([k]) => k),
    enEntries.map(([k]) => k),
    'zh and en dictionaries must define identical keys in order',
  )
  for (const [k, v] of [...zhEntries, ...enEntries]) {
    assert.ok(v.trim().length > 0, `empty translation for key ${k}`)
  }
})
