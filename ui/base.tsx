import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { t } from './text'

export function Card({ title, aside, children, className, label }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; label?: string }) {
  return <section className={'card' + (className ? ' ' + className : '')} aria-label={label}>
    {title != null && <header><h2>{title}</h2>{aside != null && <span>{aside}</span>}</header>}
    {children}
  </section>
}
export type Option<T extends string> = { id: T; label: ReactNode; name?: string }
// Radio buttons that look like a switch. Arrow keys move the choice.
export function Segment<T extends string>({ options, value, onChange, label, className = 'segment' }: { options: Option<T>[]; value?: T; onChange: (v: T) => void; label: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const move = (step: number) => {
    const i = Math.max(0, options.findIndex(o => o.id === value)), next = options[(i + step + options.length) % options.length]
    onChange(next.id)
    box.current?.querySelector<HTMLElement>('[data-id="' + next.id + '"]')?.focus()
  }
  return <div ref={box} className={className} role="radiogroup" aria-label={label} onKeyDown={e => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (step) { e.preventDefault(); move(step) }
  }}>
    {options.map((o, i) => <button key={o.id} type="button" role="radio" data-id={o.id} aria-checked={o.id === value} aria-label={o.name}
      tabIndex={o.id === value || (value == null && i === 0) ? 0 : -1} onClick={() => onChange(o.id)}>{o.label}</button>)}
  </div>
}
export function Switch({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <button type="button" className="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}><span>{children}</span><i /></button>
}
export function Stat({ value, unit, label }: { value: ReactNode; unit?: ReactNode; label: ReactNode }) {
  return <div><b>{value}</b>{unit != null && <span className="unit"> {unit}</span>}<small>{label}</small></div>
}
export function Facts({ rows }: { rows: ([ReactNode, ReactNode] | false | undefined | null)[] }) {
  const list = rows.filter((r): r is [ReactNode, ReactNode] => !!r)
  return list.length ? <dl className="facts">{list.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : null
}
export function More({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <details><summary>{title}</summary><div className="stack">{children}</div></details>
}
// A panel over the page. Keeps the keyboard inside and gives focus back.
export function Sheet({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), id = useId(), close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus({ preventScroll: true })
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current() }
      if (e.key !== 'Tab' || !box.current) return
      const all = [...box.current.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,summary,[tabindex="0"]')].filter(x => !x.hasAttribute('disabled') && x.offsetParent)
      const first = all[0], last = all.at(-1)
      if (!first) return
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last!.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keys)
    const page = document.documentElement, scroll = page.style.overflow
    page.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', keys); page.style.overflow = scroll; before?.focus?.({ preventScroll: true }) }
  }, [])
  const panel = <div className="veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
      <div className="bar"><h2 id={id}>{title}</h2><button type="button" className="icon" aria-label={t('Sluiten')} onClick={onClose}><X size={22} /></button></div>
      {children}
    </div>
  </div>
  // Next to the page instead of inside a card, so it always covers the menu.
  const page = document.querySelector('.puls')
  return page ? createPortal(panel, page) : panel
}
// `group` is for a set of buttons: a label would press the first one.
export function Field({ label, hint, children, group }: { label: ReactNode; hint?: ReactNode; children: ReactNode; group?: boolean }) {
  const Box = group ? 'div' : 'label'
  return <Box className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</Box>
}
// Charts are drawn in real pixels, so text keeps its size on every screen.
export function useWidth<T extends HTMLElement>(): [(node: T | null) => void, number] {
  const [width, set] = useState(0), watcher = useRef<ResizeObserver>(undefined)
  const ref = useCallback((node: T | null) => {
    watcher.current?.disconnect()
    if (!node) return
    set(node.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    watcher.current = new ResizeObserver(() => set(node.clientWidth))
    watcher.current.observe(node)
  }, [])
  return [ref, width]
}
export function Plot({ height, label, children, onMove, style }: { height: number; label: string; children: (width: number) => ReactNode; onMove?: (x: number | undefined, width: number) => void; style?: CSSProperties }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const send = (e: React.PointerEvent<HTMLDivElement>) => onMove?.(e.clientX - e.currentTarget.getBoundingClientRect().left, width)
  return <div ref={ref} className="plot" style={{ height, ...style }} role="img" aria-label={label}
    onPointerDown={onMove && send} onPointerMove={onMove && (e => { if (e.pointerType === 'mouse' || e.buttons) send(e) })} onPointerLeave={onMove && (e => { if (e.pointerType === 'mouse') onMove(undefined, width) })}>
    {width > 90 && <svg width={width} height={height} aria-hidden="true">{children(width)}</svg>}
  </div>
}
