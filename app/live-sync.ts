import type { Data, Day } from './core'
import type { BatteryReports } from './body-battery'

export const liveFormat = 'application/x-ndjson'
export type SyncResult = { data: Data; warnings: string[];retryInSeconds?:number; batteryReports?:BatteryReports }

// Send just the dashboard fields as the first line. The final line contains
// the normal complete sync result. No second token exchange or repeat reads.
export function batteryFirst(day: Day, finish: () => Promise<Response>, headers: HeadersInit) {
  const {date,battery,batteryAt,batterySample,batterySummary,batteryReadings,energy} = day
  const head = JSON.stringify({date,battery,batteryAt,batterySample,batterySummary,batteryReadings,energy})
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(head+'\n'))
    },
    async pull(controller) {
      const result = await finish()
      if (!result.ok) throw new Error('Garmin sync interrupted')
      controller.enqueue(new Uint8Array(await result.arrayBuffer()))
      controller.close()
    },
  })
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Content-Type',liveFormat)
  return new Response(stream,{headers:responseHeaders})
}

export async function readLiveSync(res: Response, date: string, preview: (day:Day)=>void):Promise<SyncResult> {
  if (!res.body || !res.headers.get('Content-Type')?.startsWith(liveFormat))
    return await res.json() as SyncResult
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = '', delivered = false
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) break
      text += decoder.decode(value,{stream:true})
      if (delivered) continue
      const end = text.indexOf('\n')
      if (end < 0) continue
      const day = JSON.parse(text.slice(0,end)) as Day
      if (day.date === date && day.battery != null) preview(day)
      text = text.slice(end+1)
      delivered = true
    }
    if (!delivered) throw new Error('Onvolledige Garmin-sync.')
    return JSON.parse(text+decoder.decode()) as SyncResult
  } finally { reader.releaseLock() }
}
