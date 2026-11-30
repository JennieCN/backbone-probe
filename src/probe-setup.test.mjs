import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SETUP_PLACEHOLDER,
  backendRequiresToken,
  missingSetupVars,
  parseProbeBackend,
  resolveProbeOrigin,
  setupErrorMessage,
} from './probe-setup.ts'

const token = 'real-token'
const origin = 'https://panel.example.com'

test('两项都填好时不提示', () => {
  assert.deepEqual(missingSetupVars({ MMWX_ORIGIN: origin, PROBE_TOKEN: token }), [])
  assert.deepEqual(missingSetupVars({ MMWX_ORIGIN: 'http://localhost:8080', PROBE_TOKEN: token }), [])
})

test('占位值、空值和没创建的变量都算没填', () => {
  assert.deepEqual(missingSetupVars({ MMWX_ORIGIN: SETUP_PLACEHOLDER, PROBE_TOKEN: SETUP_PLACEHOLDER }), ['MMWX_ORIGIN', 'PROBE_TOKEN'])
  assert.deepEqual(missingSetupVars({}), ['MMWX_ORIGIN', 'PROBE_TOKEN'])
  assert.deepEqual(missingSetupVars({ MMWX_ORIGIN: '  ', PROBE_TOKEN: '' }), ['MMWX_ORIGIN', 'PROBE_TOKEN'])
  assert.deepEqual(missingSetupVars({ MMWX_ORIGIN: origin, PROBE_TOKEN: ` ${SETUP_PLACEHOLDER} ` }), ['PROBE_TOKEN'])
})

test('主控地址缺协议或不是 HTTPS 时提示地址', () => {
  for (const value of ['panel.example.com', 'http://panel.example.com']) {
    assert.deepEqual(missingSetupVars({ MMWX_ORIGIN: value, PROBE_TOKEN: token }), ['MMWX_ORIGIN'])
  }
})

test('提示文案列出设置项名称', () => {
  assert.match(setupErrorMessage('MMWX_ORIGIN,PROBE_TOKEN'), /MMWX_ORIGIN、PROBE_TOKEN/)
})

test('支持主流后端类型解析与别名', () => {
  assert.equal(parseProbeBackend(undefined), 'mmwx')
  assert.equal(parseProbeBackend('mmwx'), 'mmwx')
  assert.equal(parseProbeBackend('komari'), 'komari')
  assert.equal(parseProbeBackend('KOMARI'), 'komari')
  assert.equal(parseProbeBackend('nezha'), 'nezha')
  assert.equal(parseProbeBackend('nezha-v1'), 'nezha')
  assert.equal(parseProbeBackend('nezha-v0'), 'nezha-v0')
  assert.equal(parseProbeBackend('serverstatus'), 'serverstatus')
  assert.equal(parseProbeBackend('serverstatus-rust'), 'serverstatus')
  assert.equal(parseProbeBackend('ssr'), 'serverstatus')
  assert.equal(parseProbeBackend('hotaru'), 'serverstatus')
})

test('公开后端（Komari / 哪吒 v1 / ServerStatus）无需 PROBE_TOKEN，且兼容 MMWX_ORIGIN 占位值', () => {
  assert.equal(backendRequiresToken('mmwx'), true)
  assert.equal(backendRequiresToken('nezha-v0'), true)
  assert.equal(backendRequiresToken('komari'), false)
  assert.equal(backendRequiresToken('nezha'), false)
  assert.equal(backendRequiresToken('serverstatus'), false)

  for (const backend of ['komari', 'nezha', 'serverstatus']) {
    assert.deepEqual(
      missingSetupVars({
        PROBE_BACKEND: backend,
        PROBE_ORIGIN: 'https://status.example.com',
        MMWX_ORIGIN: SETUP_PLACEHOLDER,
        PROBE_TOKEN: SETUP_PLACEHOLDER,
      }),
      [],
    )
    // 也允许直接改掉预建的 MMWX_ORIGIN 而不新建 PROBE_ORIGIN
    assert.deepEqual(
      missingSetupVars({
        PROBE_BACKEND: backend,
        MMWX_ORIGIN: 'https://status.example.com',
        PROBE_TOKEN: SETUP_PLACEHOLDER,
      }),
      [],
    )
    assert.deepEqual(missingSetupVars({ PROBE_BACKEND: backend }), ['PROBE_ORIGIN'])
  }

  assert.deepEqual(
    missingSetupVars({ PROBE_BACKEND: 'nezha-v0', PROBE_ORIGIN: 'https://v0.example.com' }),
    ['PROBE_TOKEN'],
  )
  assert.deepEqual(
    missingSetupVars({ PROBE_BACKEND: 'nezha-v0', PROBE_ORIGIN: 'https://v0.example.com', PROBE_TOKEN: token }),
    [],
  )
  assert.equal(resolveProbeOrigin({ PROBE_ORIGIN: 'https://a.example', MMWX_ORIGIN: 'https://b.example' }), 'https://a.example')
  assert.equal(resolveProbeOrigin({ PROBE_ORIGIN: SETUP_PLACEHOLDER, MMWX_ORIGIN: 'https://b.example' }), 'https://b.example')
})
