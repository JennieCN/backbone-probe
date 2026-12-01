import { memo, useMemo } from 'react'
import twemoji from 'twemoji'

const FLAG_EMOJI_RE = /^[\u{1F1E6}-\u{1F1FF}]{2}$/u

export const Twemoji = memo(function Twemoji({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const html = useMemo(() => {
    const element = document.createElement('span')
    element.textContent = String(children || '')
    twemoji.parse(element, {
      folder: 'svg',
      ext: '.svg',
      base: '/twemoji/',
    })
    for (const img of element.querySelectorAll('img.emoji')) {
      if (FLAG_EMOJI_RE.test(img.getAttribute('alt') || '')) {
        img.classList.add('emoji-flag')
      }
    }
    return element.innerHTML
  }, [children])
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
})
