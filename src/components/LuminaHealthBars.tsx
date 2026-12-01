import type { ProbeBucket } from '../types'

export const LUMINA_QUOTA_SEGMENTS = 18


export function luminaHeatColor(kind: 'latency' | 'loss', value: number): string {
  if (value < 0) return 'var(--progress-bg)'
  // 与延迟/丢包数值同色系(语义 status tokens: 绿 / 浅绿 / 琥珀 / 橙 / 红，黑金/白金同样保持语义色)
  if (kind === 'latency') {
    if (value < 100) return 'var(--lumina-health-good, var(--status-success))'
    if (value < 180) return 'var(--lumina-health-fair, #84cc16)'
    if (value < 250) return 'var(--lumina-health-warning, var(--status-warning))'
    if (value < 350) return 'var(--lumina-health-poor, #f97316)'
    return 'var(--lumina-health-bad, var(--status-error))'
  }
  if (value < 1) return 'var(--lumina-health-good, var(--status-success))'
  if (value < 5) return 'var(--lumina-health-fair, #84cc16)'
  if (value < 12) return 'var(--lumina-health-warning, var(--status-warning))'
  if (value < 20) return 'var(--lumina-health-poor, #f97316)'
  return 'var(--lumina-health-bad, var(--status-error))'
}


export function LuminaHealthBars({ buckets, kind }: { buckets: ProbeBucket[]; kind: 'latency' | 'loss' }) {
  const bars = buckets.slice(-LUMINA_QUOTA_SEGMENTS)
  const values = bars.map((b) => (kind === 'latency' ? b.ms : b.loss)).filter((v) => v >= 0)
  const max = Math.max(1, ...values)
  return (
    <span className="lumina-health-bars" data-kind={kind} aria-hidden>
      {bars.map((bucket, index) => {
        const raw = kind === 'latency' ? bucket.ms : bucket.loss
        const isTimeout = kind === 'latency' && bucket.ms < 0 && bucket.loss >= 0
        const height = isTimeout ? 100 : raw >= 0 ? (raw / max) * 100 : 8
        const color = isTimeout
          ? 'var(--lumina-health-bad, var(--status-error))'
          : raw >= 0
            ? luminaHeatColor(kind, raw)
            : 'var(--progress-bg)'
        const title = isTimeout
          ? '超时'
          : raw >= 0
            ? kind === 'latency'
              ? `延迟 ${Math.round(raw)} ms`
              : `丢包 ${raw.toFixed(1)}%`
            : '无数据'
        return (
          <span
            key={index}
            title={title}
            style={
              {
                '--bar-h': `${height}%`,
                '--bar-c': color,
              } as React.CSSProperties
            }
          />
        )
      })}
    </span>
  )
}
