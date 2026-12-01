import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BACKBONE_3D_ZOOM_MAX,
  BACKBONE_ZOOM_MAX,
  BACKBONE_ZOOM_MIN,
  globeDistanceForZoom,
  radarRadiusForZoom,
  radarZoomForRadius,
  wheelZoomFactor,
} from './zoom-math.ts'

test('globeDistanceForZoom is strictly decreasing across full [0.75, 24] range with zero dead zone', () => {
  let prev = Infinity
  for (const z of [0.75, 1.0, 1.18, 1.8, 2.5, 3.4, 5.0, 8.5, 14.0, 20.0, BACKBONE_3D_ZOOM_MAX]) {
    const d = globeDistanceForZoom(z)
    assert.ok(d < prev, `expected globeDistanceForZoom(${z})=${d} < prev=${prev}`)
    prev = d
  }
  assert.ok(globeDistanceForZoom(BACKBONE_ZOOM_MIN) > 395)
  assert.ok(globeDistanceForZoom(BACKBONE_3D_ZOOM_MAX) > 105 && globeDistanceForZoom(BACKBONE_3D_ZOOM_MAX) < 115)
})

test('radarRadiusForZoom and radarZoomForRadius are exact inverses across full [0.75, 3.4] range', () => {
  let prev = Infinity
  for (let z = BACKBONE_ZOOM_MIN; z <= BACKBONE_ZOOM_MAX + 1e-9; z += 0.1) {
    const r = radarRadiusForZoom(z)
    assert.ok(r < prev, `expected radarRadiusForZoom(${z.toFixed(2)})=${r} < prev=${prev}`)
    const back = radarZoomForRadius(r)
    assert.ok(Math.abs(back - Math.min(z, BACKBONE_ZOOM_MAX)) < 1e-6)
    prev = r
  }
})

test('wheelZoomFactor zooms in on scroll up / pinch out and zooms out on scroll down', () => {
  const up = wheelZoomFactor({ deltaY: -100, deltaMode: 0 })
  const down = wheelZoomFactor({ deltaY: 100, deltaMode: 0 })
  assert.ok(up > 1.15 && up < 1.35)
  assert.ok(down < 0.88 && down > 0.7)
  assert.ok(Math.abs(up * down - 1) < 1e-9)

  const pinchOut = wheelZoomFactor({ deltaY: -12, deltaMode: 0, ctrlKey: true })
  assert.ok(pinchOut > 1.05)
})
