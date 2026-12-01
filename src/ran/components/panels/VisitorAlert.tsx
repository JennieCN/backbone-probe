import { useEffect, useMemo, useRef, useState } from 'react'
import { useVisitorInfo } from '@/hooks/useVisitorInfo'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { contentFs } from '@/utils/fontScale'

interface Props {
  /** false 直接不渲染 — 由 Overview 透传后台 theme_settings.visitor_alert 开关 */
  enabled: boolean
}

/**
 * VisitorAlert — 首页右下角访客连接状态胶囊与可展开详情浮卡。
 *
 * 默认折叠为右下角紧凑徽标（外部连接 · 城市 · 运营商），避免首次加载遮挡图表或移动首屏；
 * 点击可展开完整浮卡，点击 × 或按 Esc 收起。移动端展开时与 12px 卡片网格左右边距对齐。
 */
export function VisitorAlert({ enabled }: Props) {
  if (!enabled) return null
  return <VisitorAlertInner />
}

function VisitorAlertInner() {
  const { data, loading } = useVisitorInfo(true)
  const isMobile = useIsMobile()
  const [expanded, setExpanded] = useState(false)
  const sessionStartRef = useRef<string>(formatTime(new Date()))

  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  const tier = useMemo(() => {
    if (!data) return 'unknown' as const
    if (data.risk === null || data.proxy === 'unknown') return 'unscored' as const
    if (data.risk > 50) return 'bad' as const
    if (data.risk > 20 || data.proxy === 'yes') return 'warn' as const
    return 'good' as const
  }, [data])

  const tierLabel = {
    good: 'TIER I · CLEAN',
    warn: 'TIER II · OBSERVE',
    bad: 'TIER III · BLOCK',
    unscored: 'LOCAL · UNSCORED',
    unknown: 'PROBING …',
  }[tier]

  const stateLabel = {
    good: 'VERIFIED',
    warn: data?.proxy === 'yes' ? 'RELAYED' : 'FLAGGED',
    bad: 'ELEVATED',
    unscored: 'OBSERVED',
    unknown: '— — —',
  }[tier]

  const accent =
    tier === 'good'
      ? 'var(--signal-good)'
      : tier === 'warn'
        ? 'var(--signal-warn)'
        : tier === 'bad'
          ? 'var(--signal-bad)'
          : tier === 'unscored'
            ? 'var(--signal-info)'
            : 'var(--accent)'

  const ipText = data?.ip || (loading ? '— · — · — · —' : 'UNKNOWN')
  const location = data ? [data.city, data.country].filter(Boolean).join(', ') || '—' : 'resolving …'
  const coords =
    data?.lat !== undefined && data?.lon !== undefined
      ? `${data.lat.toFixed(3)} / ${data.lon.toFixed(3)}`
      : loading
        ? '— / —'
        : '—'
  const isp = data?.isp || (loading ? 'querying …' : '—')
  const linkType = !data ? '—' : data.proxy === 'yes' ? 'RELAYED' : data.proxy === 'no' ? 'DIRECT' : 'UNSCORED'
  const routeZh = !data ? '—' : tier === 'good' ? '直连验证' : data.proxy === 'yes' ? '链路异常' : tier === 'unscored' ? '本地识别' : '已标记'
  const ipv4Tag = data?.ip && data.ip.includes(':') ? 'IPv6' : data?.ip ? 'IPv4' : '—'

  const compactSummary = useMemo(() => {
    if (!data) return loading ? 'resolving …' : ''
    const parts = [data.city || data.country, data.isp].filter(Boolean)
    return parts.length > 0 ? parts.join(' · ') : data.ip
  }, [data, loading])

  if (!expanded) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          position: 'fixed',
          bottom: isMobile ? 12 : 16,
          right: isMobile ? 12 : 20,
          zIndex: 9000,
          maxWidth: isMobile ? 'calc(100vw - 24px)' : 320,
        }}
      >
        <button
          type="button"
          aria-expanded={false}
          aria-label="EXTERNAL CONNECTION"
          onClick={() => setExpanded(true)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            maxWidth: '100%',
            padding: isMobile ? '6px 10px' : '6px 11px',
            background: 'var(--bg-2)',
            color: 'var(--fg-1)',
            border: '1px solid var(--edge-mid)',
            borderRadius: 'var(--radius-sm)',
            boxShadow: `
              inset 0 1px 0 var(--edge-bright),
              inset 0 -1px 0 var(--edge-engrave),
              0 4px 14px rgba(0,0,0,0.2)
            `,
            fontFamily: 'var(--font-mono)',
            fontSize: contentFs(10),
            letterSpacing: '0.06em',
            cursor: 'pointer',
            lineHeight: 1.2,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: accent,
              boxShadow: `0 0 4px ${accent}`,
              flexShrink: 0,
              animation: 'ranVaPulse 1.8s ease-in-out infinite',
            }}
          />
          <span
            style={{
              color: 'var(--fg-2)',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            EXTERNAL CONNECTION
          </span>
          {compactSummary && (
            <>
              <span aria-hidden style={{ color: 'var(--fg-3)', fontFamily: 'var(--font-sans)', flexShrink: 0 }}>
                ·
              </span>
              <span
                title={compactSummary}
                style={{
                  color: 'var(--fg-0)',
                  fontFamily: 'var(--font-sans)',
                  fontWeight: 500,
                  letterSpacing: 'normal',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                }}
              >
                {compactSummary}
              </span>
            </>
          )}
          <span
            aria-hidden
            style={{
              color: 'var(--fg-3)',
              fontSize: 9,
              flexShrink: 0,
              marginLeft: 2,
            }}
          >
            ▴
          </span>
        </button>

        <style>{`
          @keyframes ranVaPulse {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.35; }
          }
        `}</style>
      </div>
    )
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        bottom: isMobile ? 12 : 16,
        right: isMobile ? 12 : 20,
        left: isMobile ? 12 : undefined,
        zIndex: 9000,
        maxWidth: isMobile ? undefined : 'calc(100vw - 40px)',
        maxHeight: 'calc(100vh - 24px)',
        overflowY: 'auto',
      }}
    >
      <div
        style={{
          width: isMobile ? '100%' : 360,
          maxWidth: '100%',
          background: 'var(--bg-2)',
          color: 'var(--fg-0)',
          fontFamily: 'var(--font-sans)',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: `
            inset 0 0 0 1px var(--edge-mid),
            inset 0 1px 0 var(--edge-bright),
            inset 0 -1px 0 var(--edge-engrave),
            0 1px 0 rgba(255,255,255,0.04),
            0 8px 24px rgba(0,0,0,0.32),
            0 24px 48px rgba(0,0,0,0.22)
          `,
        }}
      >
        {/* 4 角小 crosshair */}
        {(
          [
            { top: 4, left: 4 },
            { top: 4, right: 4 },
            { bottom: 4, left: 4 },
            { bottom: 4, right: 4 },
          ] as const
        ).map((p, i) => {
          const top = (p as { top?: number }).top !== undefined
          const left = (p as { left?: number }).left !== undefined
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: (p as { top?: number }).top,
                bottom: (p as { bottom?: number }).bottom,
                left: (p as { left?: number }).left,
                right: (p as { right?: number }).right,
                width: 5,
                height: 5,
                borderTop: top ? `1px solid ${accent}` : 'none',
                borderBottom: !top ? `1px solid ${accent}` : 'none',
                borderLeft: left ? `1px solid ${accent}` : 'none',
                borderRight: !left ? `1px solid ${accent}` : 'none',
                opacity: 0.7,
                pointerEvents: 'none',
                transition: 'border-color 0.4s ease',
              }}
            />
          )
        })}

        {/* ─── Title bar ─── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 12px',
            background: 'var(--bg-1)',
            borderBottom: '1px solid var(--edge-engrave)',
            boxShadow: 'inset 0 1px 0 var(--edge-bright)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 6,
                height: 6,
                background: 'var(--accent)',
                boxShadow: '0 0 4px var(--accent)',
              }}
            />
            <span
              style={{
                fontSize: contentFs(9),
                fontFamily: 'var(--font-mono)',
                color: 'var(--fg-3)',
                letterSpacing: '0.18em',
              }}
            >
              EXTERNAL CONNECTION · OBSERVED
            </span>
          </div>
          <button
            type="button"
            aria-label="Close"
            aria-expanded={true}
            onClick={() => setExpanded(false)}
            style={{
              width: 18,
              height: 18,
              background: 'transparent',
              border: '1px solid var(--edge-mid)',
              color: 'var(--fg-2)',
              fontSize: 11,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              lineHeight: 1,
              transition: 'color 0.15s, border-color 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--fg-0)'
              e.currentTarget.style.borderColor = 'var(--edge-bright)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--fg-2)'
              e.currentTarget.style.borderColor = 'var(--edge-mid)'
            }}
          >
            ×
          </button>
        </div>

        {/* ─── Tier banner — 凹陷读数窗工艺 ─── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 12px',
            background: 'var(--bg-inset)',
            borderBottom: '1px solid var(--edge-engrave)',
            boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.18)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: accent,
                boxShadow: `0 0 6px ${accent}`,
                animation: 'ranVaPulse 1.6s ease-in-out infinite',
                transition: 'background 0.4s ease',
              }}
            />
            <span
              style={{
                fontSize: contentFs(11),
                fontFamily: 'var(--font-mono)',
                color: accent,
                fontWeight: 600,
                letterSpacing: '0.12em',
                transition: 'color 0.4s ease',
              }}
            >
              {tierLabel}
            </span>
          </div>
          <span
            style={{
              fontSize: contentFs(9),
              fontFamily: 'var(--font-mono)',
              color: 'var(--fg-3)',
              letterSpacing: '0.15em',
            }}
          >
            RISK · <span style={{ color: 'var(--fg-1)' }}>{data?.risk ?? '—'}</span>/100
          </span>
        </div>

        {/* ─── 焦点地图(只在有坐标时挂载) ─── */}
        {data?.lat !== undefined && data?.lon !== undefined && (
          <div
            style={{
              padding: 8,
              background: 'var(--bg-1)',
              borderBottom: '1px solid var(--edge-engrave)',
            }}
          >
            <div className="precision-inset" style={{ overflow: 'hidden' }}>
              <iframe
                src={`./map.html?embed=visitor&lat=${data.lat}&lon=${data.lon}`}
                title="Visitor Location"
                loading="lazy"
                style={{
                  display: 'block',
                  width: '100%',
                  aspectRatio: '2.6 / 1',
                  border: 'none',
                  background: 'var(--bg-1)',
                }}
              />
            </div>
          </div>
        )}

        {/* ─── HERO: SOURCE ADDRESS + STATE 独立框 ─── */}
        <div style={{ padding: '12px 12px 10px', borderBottom: '1px solid var(--edge-engrave)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: contentFs(9),
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--fg-3)',
                  letterSpacing: '0.18em',
                  marginBottom: 4,
                }}
              >
                SOURCE ADDRESS
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: contentFs(22),
                  fontWeight: 600,
                  color: 'var(--fg-0)',
                  letterSpacing: '0.02em',
                  lineHeight: 1,
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {ipText}
              </div>
              <div
                style={{
                  fontSize: contentFs(9),
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--fg-3)',
                  letterSpacing: '0.12em',
                  marginTop: 4,
                }}
              >
                {ipv4Tag}
                {data?.country && ` · ${data.country.toUpperCase()}`}
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: 4,
                padding: '6px 8px',
                border: '1px solid var(--edge-engrave)',
                background: 'var(--bg-1)',
                minWidth: 78,
                marginLeft: 8,
              }}
            >
              <span
                style={{
                  fontSize: contentFs(8),
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--fg-3)',
                  letterSpacing: '0.18em',
                }}
              >
                STATE
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: contentFs(11),
                  color: accent,
                  fontWeight: 600,
                  letterSpacing: '0.05em',
                  transition: 'color 0.4s ease',
                }}
              >
                {stateLabel}
              </span>
            </div>
          </div>
        </div>

        {/* ─── Detail rows ─── */}
        <div
          style={{
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {/* LOCATION + COORDS */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="LOCATION" value={location} />
            <Field label="COORDS" value={coords} mono />
          </div>

          {/* CARRIER */}
          <Field label="CARRIER" value={isp} title={data?.isp} />

          {/* ROUTE + LINK TYPE */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="ROUTE" value={routeZh} />
            <Field
              label="LINK TYPE"
              value={linkType}
              mono
              valueColor={data?.proxy === 'yes' ? 'var(--signal-warn)' : 'var(--accent-bright)'}
              bold
            />
          </div>

          {/* TIER · RISK · SESSION 三栏凹陷读数窗 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 4,
              padding: '6px 8px',
              background: 'var(--bg-inset)',
              border: '1px solid var(--edge-engrave)',
              boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.16)',
              marginTop: 2,
            }}
          >
            <ReadCell label="TIER" value={tier === 'good' ? 'I' : tier === 'warn' ? 'II' : tier === 'bad' ? 'III' : '—'} valueColor={accent} />
            <ReadCell
              label="RISK"
              value={data?.risk !== null && data?.risk !== undefined ? `${data.risk}` : '—'}
              border
              valueColor={accent}
            />
            <ReadCell label="SESSION" value={sessionStartRef.current} border />
          </div>
        </div>
      </div>

      <style>{`
        @keyframes ranVaPulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.35; }
        }
      `}</style>
    </div>
  )
}

function Field({
  label,
  value,
  title,
  mono,
  valueColor,
  bold,
}: {
  label: string
  value: string
  title?: string
  mono?: boolean
  valueColor?: string
  bold?: boolean
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: contentFs(9),
          fontFamily: 'var(--font-mono)',
          color: 'var(--fg-3)',
          letterSpacing: '0.15em',
          marginBottom: 2,
        }}
      >
        {label}
      </div>
      <div
        title={title}
        style={{
          fontSize: contentFs(11),
          color: valueColor ?? 'var(--fg-1)',
          fontFamily: mono ? 'var(--font-mono)' : 'var(--font-sans)',
          fontWeight: bold ? 600 : 500,
          letterSpacing: bold && mono ? '0.08em' : 'normal',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {value}
      </div>
    </div>
  )
}

function ReadCell({
  label,
  value,
  valueColor,
  border,
}: {
  label: string
  value: string
  valueColor?: string
  border?: boolean
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        borderLeft: border ? '1px solid var(--edge-engrave)' : 'none',
        paddingLeft: border ? 8 : 0,
      }}
    >
      <span
        style={{
          fontSize: contentFs(8),
          fontFamily: 'var(--font-mono)',
          color: 'var(--fg-3)',
          letterSpacing: '0.15em',
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontSize: contentFs(13),
          fontFamily: 'var(--font-mono)',
          color: valueColor ?? 'var(--fg-0)',
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          transition: 'color 0.4s ease',
        }}
      >
        {value}
      </span>
    </div>
  )
}

function formatTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}
