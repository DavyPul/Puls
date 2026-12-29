import type { Data, Day, Sample } from '../app/core'
import type { Part } from '../app/delta'
import type { HeartZones } from '../app/garmin'
import type { Transport } from '../app/cloud-client'

// Puls runs in two places from one codebase: as a private page in Claude and
// as a ChatGPT Site. Everything that differs between the two sits behind this
// interface. The screens and the calculations never ask where they run.
export type ProblemKind =
  | 'connect'     // no Garmin connection yet
  | 'reconnect'   // the connection or the key has expired
  | 'choose'      // Claude has several connectors with this name
  | 'approve'     // the owner has not allowed the call yet
  | 'blocked'     // this view may not use connectors at all
  | 'asleep'      // the free server is waking up, Puls keeps trying
  | 'away'        // it worked before, but Claude cannot reach the server now
  | 'refused'     // Garmin gives this server no access
  | 'pause'       // Garmin asks to wait
  | 'offline'
  | 'session'     // the visit to the site itself has expired
  | 'server'      // anything else on the other side
export type Problem = { kind: ProblemKind; code?: string; until?: number }
export class LinkError extends Error {
  constructor(public problem: Problem) { super(problem.kind + (problem.code ? ' ' + problem.code : '')) }
}
export type Result = { data: Data; warnings: string[]; retryInSeconds?: number; complete?: boolean }
export interface Gateway {
  // Called while a sleeping server wakes up, so the screen can say so.
  waiting?: () => void
  // Resolves when calls can be made. Throws a LinkError otherwise.
  ready(): Promise<void>
  day(date: string, parts: Part[], preview?: (day: Day) => void): Promise<Result>
  range(end: string, days: number): Promise<Result>
  page(start: number): Promise<{ data: Data; next: number | null; skipped: number }>
  zones(date: string): Promise<HeartZones[]>
  file(id: string): Promise<Uint8Array>
}
export type Hourly = Record<string, (number | null)[]>
export interface TrackStore {
  get(key: string): Promise<Sample[] | undefined>
  put(key: string, points: Sample[]): Promise<void>
}
export type Ask = (prompt: string, options: { onText: (text: string) => void; signal: AbortSignal }) => Promise<string>
export interface Host {
  kind: 'claude' | 'sites'
  garmin: Gateway
  // Only where the browser itself keeps the Garmin key.
  keys?: { known(): boolean; connect(key: string, keep: boolean): Promise<void>; forget(): Promise<void> }
  // Automatic copy in the private database of this page.
  mirror?: import('./mirror').Mirror
  // Copy in the site's own database, only after the owner turned it on.
  online?: Transport
  tracks?: TrackStore
  ask?: () => Promise<Ask | undefined>
  save(name: string, file: Blob): Promise<void>
  weather(lat: number, lon: number, start: string, end: string): Promise<Hourly>
  tiles(keys: string[], signal: AbortSignal): Promise<Map<string, Uint8Array>>
  // The address to add as a connector, shown on the start screen.
  connector?: string
}
