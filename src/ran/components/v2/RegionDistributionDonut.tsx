/**
 * RegionDistributionDonut — multi-slice donut chart showing region split,
 * plus a labeled legend to the right.
 *
 * Layout:
 *   ╭───╮   深圳   8  (44.4%)
 *   │ 5 │   香港   3  (16.7%)
 *   ╰───╯   ...
 *
 * Geometry: each slice is rendered as a stroked SVG arc using
 * stroke-dasharray. Stroke caps are butt (default) so adjacent slices butt
 * up cleanly with no rounding at boundaries.
 */

import type { RegionSlice } from '@/hooks/v2'
import { Etch } from '@/components/atoms/Etch'
import { SerialPlate } from '@/components/atoms/SerialPlate'
import { contentFs } from '@/utils/fontScale'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { useElementWidth } from '@/hooks/useElementWidth'
import { regionToLocalizedName } from '@/utils/region'

interface Props {
  slices: RegionSlice[]
  /** Header title (default "REGION DISTRIBUTION") */
  title?: string
  /** Serial code (default "R01") */
  serial?: string
  /** Donut size in px (default 120) */
  size?: number
}

export function RegionDistributionDonut({
  slices,
  title = 'REGION DISTRIBUTION',
  serial = 'R01',
  size = 120,
}: Props) {
  const isMobile = useIsMobile()
  const [bodyRef, bodyWidth] = useElementWidth<HTMLDivElement>(260)
  const stacked = isMobile || bodyWidth < 310
  const donutSize = stacked && !isMobile ? Math.min(size, 108) : size
  const total = slices.reduce((s, x) => s + x.count, 0)

  const thickness = 14
  const r = (donutSize - thickness) / 2
  const c = 2 * Math.PI * r

  // Pre-compute dash offsets so slices butt against each other in order.
  let cumulative = 0
  const segments = slices.map((slc) => {
    const length = slc.ratio * c
    const offset = -cumulative
    cumulative += length
    return { ...slc, length, offset }
  })

  return (
    <div className="precision-card" style={{ padding: '14px 18px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <Etch>{title}</Etch>
        <SerialPlate>{serial}</SerialPlate>
      </div>

      <div
        ref={bodyRef}
        style={{
          display: 'flex',
          flexDirection: stacked ? 'column' : 'row',
          alignItems: 'center',
          gap: stacked ? 12 : 16,
        }}
      >
        {/* Donut */}
        <div style={{ position: 'relative', width: donutSize, height: donutSize, flexShrink: 0 }}>
          <svg width={donutSize} height={donutSize} viewBox={`0 0 ${donutSize} ${donutSize}`}>
            {/* Track */}
            <circle
              cx={donutSize / 2}
              cy={donutSize / 2}
              r={r}
              fill="none"
              stroke="var(--bg-inset)"
              strokeWidth={thickness}
            />
            {/* Slices */}
            {segments.map((seg, i) => (
              <circle
                key={seg.name + i}
                cx={donutSize / 2}
                cy={donutSize / 2}
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth={thickness}
                strokeDasharray={`${seg.length} ${c - seg.length}`}
                strokeDashoffset={seg.offset}
                transform={`rotate(-90 ${donutSize / 2} ${donutSize / 2})`}
              />
            ))}
          </svg>
          {/* Center */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1,
            }}
          >
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontVariantNumeric: 'tabular-nums',
                fontSize: contentFs(donutSize < 114 ? 24 : 28),
                fontWeight: 500,
                color: 'var(--fg-0)',
                letterSpacing: '-0.02em',
                lineHeight: 1,
              }}
            >
              {total}
            </span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: contentFs(8.5),
                letterSpacing: '0.14em',
                color: 'var(--fg-3)',
              }}
            >
              NODES
            </span>
          </div>
        </div>

        {/* Legend */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            minWidth: 0,
            width: stacked ? '100%' : 'auto',
          }}
        >
          {segments.map((seg) => {
            const displayName = regionToLocalizedName(seg.name) ?? seg.name
            return (
              <div
                key={seg.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontFamily: 'var(--font-mono)',
                  fontSize: contentFs(11),
                }}
              >
                <span
                  style={{
                    width: 9,
                    height: 9,
                    background: seg.color,
                    borderRadius: 1,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: 'var(--fg-1)',
                    fontFamily: 'var(--font-sans)',
                    whiteSpace: 'normal',
                    wordBreak: 'keep-all',
                    lineHeight: 1.3,
                  }}
                  title={displayName}
                >
                  {displayName}
                </span>
                <span
                  style={{
                    color: 'var(--fg-0)',
                    fontWeight: 500,
                    fontVariantNumeric: 'tabular-nums',
                    minWidth: 20,
                    textAlign: 'right',
                    flexShrink: 0,
                  }}
                >
                  {seg.count}
                </span>
                <span
                  style={{
                    color: 'var(--fg-3)',
                    fontSize: contentFs(10),
                    minWidth: 46,
                    textAlign: 'right',
                    flexShrink: 0,
                  }}
                >
                  ({(seg.ratio * 100).toFixed(1)}%)
                </span>
              </div>
            )
          })}
          {slices.length === 0 && (
            <div
              style={{
                color: 'var(--fg-3)',
                fontFamily: 'var(--font-mono)',
                fontSize: contentFs(11),
              }}
            >
              No region data
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
