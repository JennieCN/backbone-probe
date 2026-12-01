import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BACKBONE_ZOOM_MAX,
  BACKBONE_ZOOM_MIN,
  globeDistanceForZoom,
  radarRadiusForZoom,
  radarZoomForRadius,
  wheelZoomFactor,
} from './zoom-math.ts'

test('globeDistanceForZoom is strictly decreasing across full [0.75, 3.4] range with zero dead zone', () => {
  const samples = [0.75, 1.0, 1.18, 1.5, 2.0, 2.5, 2.65, 2.9, 3.2, 3.4]
  let prev = Infinity
  for (const z of samples) {
    const d = globeDistanceForZoom(z)
    assert.ok(d < prev - 3, `expected distance at zoom ${z} (${d}) < previous (${prev})`)
    assert.ok(d > 110, `camera must stay outside globe radius 100 (got ${d})`)
    prev = d
  }
})

test('radarRadiusForZoom and radarZoomForRadius are exact inverses across full [0.75, 3.4] range', () => {
  for (const z of [BACKBONE_ZOOM_MIN, 0.9, 1.18, 1.75, 2.4, 2.9, BACKBONE_ZOOM_MAX]) {
    const r = radarRadiusForZoom(z)
    const back = radarZoomForRadius(r)
    assert.ok(Math.abs(back - z) < 1e-6, `roundtrip failed for zoom=${z}: r=${r}, back=${back}`)
  }
  assert.ok(radarRadiusForZoom(2.4) > radarRadiusForZoom(3.4) + 15, 'no upper dead zone in radar zoom')
  assert.ok(radarRadiusForZoom(0.75) > radarRadiusForZoom(0.95) + 15, 'no lower dead zone in radar zoom')
})

test('wheelZoomFactor zooms in on scroll up / pinch out and zooms out on scroll down', () => {
  assert.ok(wheelZoomFactor({ deltaY: -40, deltaMode: 0 }) > 1)
  assert.ok(wheelZoomFactor({ deltaY: 40, deltaMode: 0 }) < 1)
  assert.ok(wheelZoomFactor({ deltaY: -20, deltaMode: 0, ctrlKey: true }) > wheelZoomFactor({ deltaY: -20, deltaMode: 0 }))
})
