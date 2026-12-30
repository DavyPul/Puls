import { createContext, useContext } from 'react'
import type { Archive } from './store'
import type { Installation } from './install'
import type { Data, Activity, Key, Pref, Day, Feeling } from './core'
export const healthTabs = ['Energie', 'Slaap', 'Temperatuur', 'Training', 'Fitness', 'Gevoel', 'Coach', 'Monitor', 'Leeftijd', 'Gewoontes'] as const
export type HealthTab = typeof healthTabs[number]
export type HealthPatch = Pick<Day,'labCheck' | 'habits' | 'recordedAge' | 'fatPercent' | 'loggedNap' | 'goalWake' | 'journal' | 'thermometer' | 'sleepStart' | 'sleepEnd' | 'temp' | 'tempManual' | 'sleep'>
export type Page = 'Vandaag' | 'Activiteiten' | 'Herstel' | 'Trends' | 'Doelen'
export type Panel =
  | 'klimtest'
  | 'lab'
  | 'weigh'
  | 'patterns'
  | 'weekly'
  | 'cloud'
  | 'connect'
  | 'overview'
  | 'settings'
  | 'calendar'
  | 'activity'
  | 'metric'
  | 'manual'
  | 'measures'
  | 'compare'
  | 'select'
  | 'clear'
  | 'records'
  | 'checkin'
  | 'install'
  | 'sources'
  | 'sleepLog'
  | 'temperature'
export type View = { panel: Panel; key?: Key; id?: string }
export type Context = {
  cloud: import('./cloud').CloudState
  data: Data
  day: Day
  real: Data
  date: string
  today: string
  demo: boolean
  pref: Pref
  page: Page
  section: HealthTab
  conditionShortcut?: boolean
  go: (page: Page, target?: HealthTab) => void
  saveHealth: (patch: HealthPatch) => void
  choose: (date: string) => void
  open: (panel: Panel, key?: Key, id?: string) => void
  close: () => void
  toast: (s: string) => void
  settings: (p: Pref) => void
  edit: (a: Activity) => void
  remove: (id: string) => void
  add: (d: Data) => void
  switchDemo: (d: boolean) => void
  reset: () => void
  busy: string
  legs: Activity[]
  installation: Installation
  checkin: (f?: Feeling) => void
  archive?: Archive
  loadingArchive: boolean
  stopArchive: () => void
  getArchive: () => void
  connected: boolean
  last: string
  request: (key?: string, keep?: boolean, n?: number, end?: string) => Promise<void>
  disconnect: () => Promise<void>
  watchStepWeek?: (start: string, detailed: boolean) => () => void
  syncNight: () => Promise<void>
  syncBattery: () => Promise<void>
  batteryReport?: import('./body-battery').BatteryReport | null
  syncOxygen: (span: number) => Promise<void>
  pending:string
  syncIssue:string
  syncDetail: (a: Activity) => Promise<void>
  favoriteKeys: Key[]
  pin: (keys: Key[]) => void
  hidden: boolean
}
export const AppContext = createContext<Context | null>(null)
export function useApp() {
  return useContext(AppContext)!
}
