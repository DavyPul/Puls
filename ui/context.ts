import { createContext, useContext } from 'react'
import type { Data } from '../app/core'
import type { Puls, State } from '../client/puls'
import type { Book } from '../health/book'
import type { Vital } from '../health/normal'

export const pages = ['vandaag', 'herstel', 'energie', 'training', 'trends', 'activiteit', 'meer'] as const
export type Page = (typeof pages)[number]
export type Route = { page: Page; date?: string; arg?: string }
export type App = {
  puls: Puls
  state: State
  book: Book
  data: Data
  today: string
  // Minutes since midnight, refreshed every minute.
  minutes: number
  route: Route
  date: string
  mode: 'dark' | 'light'
  go: (page: Page, o?: { date?: string; arg?: string; replace?: boolean }) => void
  back: () => void
  metric: (key: Vital, date?: string) => void
  why: (topic: string) => void
  input: (kind: 'weight' | 'habits' | 'temperature' | 'activity' | 'night') => void
}
export const AppContext = createContext<App | undefined>(undefined)
export function useApp() {
  const app = useContext(AppContext)
  if (!app) throw Error('Puls context is missing.')
  return app
}
// Only letters, digits and hyphens survive in the address of a page in Claude.
export const slug = (id: string) => id.replace(/[^A-Za-z0-9]+/g, '-')
export function readRoute(hash: string): Route {
  const text = decodeURIComponent(hash.replace(/^#/, '')), page = pages.find(p => text === p || text.startsWith(p + '-'))
  if (!page) return { page: 'vandaag' }
  const rest = text.slice(page.length + 1)
  if (/^\d{4}-\d{2}-\d{2}$/.test(rest) && page !== 'activiteit') return { page, date: rest }
  return { page, ...(rest ? { arg: rest } : {}) }
}
export const writeRoute = ({ page, date, arg }: Route) => '#' + page + (date ? '-' + date : '') + (arg ? '-' + slug(arg) : '')
