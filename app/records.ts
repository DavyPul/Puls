import {z} from 'zod'
import { maxIntervals, validInterval } from './steps'
import {keys, sports, sites, habitKeys, batteryEventKinds, bestKeys, powerKeys} from './core'
import {validDate} from './garmin'
import {readTime} from './health'
import {maxNightMs, maxSegments, sleepStages, validInstant} from './sleep-timeline'
const n = z.number().finite().optional()
const charge=z.object({percent:z.number().int().min(0).max(100),at:z.number().finite().positive(),source:z.enum(['FIT','Garmin','Bluetooth'])}).strict().optional()
const samp = z.object({pauseUntil:z.number().min(0).optional(),gap:z.boolean().optional(), sec: z.number().min(0), x: n, y: n, hr: n, alt: n, speed: n, rpm: n, power: n, d:z.number().min(0).optional() })
const positive = z.number().finite().positive().optional()
const date = z.string().refine(validDate)
const rating = z.number().int().min(1).max(10)
const minute = z.number().int().min(0).max(1439).optional()
const lifts = z.array(z.object({
  name: z.string().min(1).max(90),
  kg: z.number().min(0).max(5000).optional(),
  reps: z.number().int().nonnegative().max(100000).optional(),
})).max(2000).optional()
const instant = z.number().refine(validInstant)
const batteryValue = z.number().min(1).max(100)
const offset = z.number().int().min(-720).max(840)
const count = z.number().int().min(0).max(1_000_000)
const stepInterval = z.tuple([z.number(), z.number(), count, offset]).refine(validInterval)
const sleepTimeline = z.object({
  source: z.enum(['fit','garmin']),
  offsetMinutes:z.number().int().min(-720).max(840).optional(),
  partialStart:z.boolean().optional(),
  segments:z.array(z.object({
    start:instant, end:instant, stage:z.enum([...sleepStages,'unknown'])
  }).strict()).min(1).max(maxSegments).refine(list =>
    list.length > 0 && list.at(-1)!.end - list[0].start <= maxNightMs &&
    list.some(p=>p.stage!=='unknown') &&
    list.every((p,i)=>p.start < p.end && (!i || list[i-1].end === p.start)))
}).strict()
export const backupSchema = z.object({
  days: z.array(
    z.object({
      date,
      labCheck:z.number().int().min(1).max(5).optional(),
      batteryEvents:z.array(z.object({kind:z.enum(batteryEventKinds),at:instant,min:z.number().min(0).max(1440),
        impact:z.number().min(-100).max(100),name:z.string().max(180).optional(),activity:z.string().max(40).optional()}).strict()).max(60).optional(),
      hrvStatus:z.enum(['POOR','LOW','UNBALANCED','BALANCED']).optional(),
      sleepStress:z.number().min(0).max(100).optional(),
      nextNeed:z.number().min(1).max(1440).optional(),
      bedFrom:minute, bedTo:minute,
      disruption:z.enum(['NONE','LOW','MEDIUM','HIGH']).optional(),
      stressRest:z.number().min(0).max(1440).optional(),
      stressLow:z.number().min(0).max(1440).optional(),
      stressMid:z.number().min(0).max(1440).optional(),
      stepIntervals:z.array(stepInterval).min(1).max(maxIntervals).optional(),
      stepChecks:z.array(z.tuple([instant, count, offset])).min(1).max(1500).optional(),
      hrvReadings:z.array(z.object({at:instant,value:z.number().min(1).max(600)}).strict()).max(600).optional(),
      scale:z.object({weightKg:z.number().positive().max(600),heightCm:z.number().min(50).max(260).optional(),bodyWater:z.number().positive().max(100).optional(),muscleKg:z.number().positive().max(600).optional(),boneKg:z.number().positive().max(100).optional(),fatPercent:z.number().positive().max(100).optional(),bmi:n}).strict().optional(),
      batteryAt:n,cirqa:charge,
      batterySummary:z.object({value:batteryValue,receivedAt:instant,preferThrough:instant.optional()}).strict()
        .refine(s=>s.preferThrough==null || s.preferThrough<s.receivedAt).optional(),
      batterySample:z.object({value:batteryValue,at:instant}).strict().optional(),
      sleepStart: minute, sleepEnd: minute, goalWake: minute,
      sleepTimeline:sleepTimeline.optional(),
      awakeCount:z.number().int().min(0).max(1440).optional(),
      habits: z.record(z.enum(habitKeys),z.boolean()).optional(),
      fitnessAge:z.number().min(1).max(130).optional(),
      ageGoal:z.number().min(1).max(130).optional(),
      recordedAge:z.number().min(1).max(130).optional(),

      readiness:z.number().min(0).max(100).optional(),
      sleepNeed:z.number().min(1).max(1440).optional(),
      napMinutes:z.number().min(0).max(1440).optional(),
      loggedNap:z.number().int().min(0).max(1440).optional(),
      stressCurve:z.array(z.number().min(0).max(100).nullable()).max(144).optional(),
      stressHigh:z.number().min(0).max(1440).optional(),
      tempManual: z.boolean().optional(),
      journal: z.object({rested:z.number().int().min(1).max(5).optional(),
        caffeine:z.boolean().optional(), note:z.string().max(500).optional()}).optional(),
      thermometer: z.object({celsius:z.number().min(20).max(50), site:z.enum(sites),
        time:z.string().refine(v => readTime(v) != null)}).optional(),
      wakeBattery: n,
      peakBattery: n,
      lowBattery: n,
      feeling: z
        .object({ energy: rating, strength: rating, legs: rating, drive: rating, note: z.string().max(800) })
        .optional(),
      pulse: z.array(z.number().nullable()).max(144).optional(),
      energy: z.array(z.number().nullable()).max(144).optional(),
      ...Object.fromEntries(keys.map((k) => [k, n])),
    }),
  ),
  acts: z.array(
    z.object({
      date,
      labClimbs:z.record(z.string().regex(/^[0-9]{1,5}$/),z.object({name:z.string().trim().min(1).max(85),path:z.array(z.object({x:z.number().min(-180).max(180),y:z.number().min(-90).max(90)})).min(2).max(102)})).optional(),
      stepsInHour:count.optional(),
      clock: z.string().regex(/^\d\d:\d\d/),
      id: z.string().max(180),
      name: z.string().max(180),
      sec: z.number().nonnegative(),
      discipline: z.string().max(100).optional(),
      sets: n, reps: n, lifts, fitSets:lifts,
      load: n, rpe: z.number().int().min(0).max(10).optional(), muscleRpe: z.number().int().min(0).max(10).optional(),
      aerobic: n,
      anaerobic: n,
      batteryChange: n,
      parentId: z.string().regex(/^\d+$/).optional(),
      sport: z.enum(sports),
      garminId: z.string().regex(/^\d+$/).optional(),
      detailState:z.enum(['done','no-gps','unavailable','failed']).optional(),
      retryAt:n, recorded:z.boolean().optional(),cirqa:charge,
      hrLimits:z.array(z.number().min(1).max(260)).length(4).optional(),
      startMs:n,
      weather:z.object({temp:n,wind:n,direction:n,condition:z.string().max(80).optional()}).strict().optional(),
      points: z.array(samp).max(3000).optional(),
      zones: z.array(z.number().nonnegative()).max(5).optional(),
      km: n,
      climb: n,
      hr: n,
      maxHr: n,
      power: n,
      np: n,
      rpm: n,
      spm: positive, stride: positive, contact: positive, bounce: positive, gradeSpeed: positive, breath: positive,
      best: z.object(Object.fromEntries(bestKeys.map(k=>[k,positive]))).strict().optional(),
      powerBest: z.object(Object.fromEntries(powerKeys.map(k=>[k,positive]))).strict().optional(),
      vo2:z.number().min(1).max(120).optional(),
      recoveryHours:z.number().min(0).max(240).optional(),
      effect:z.string().max(40).optional(),
      place:z.string().max(120).optional(),
      record:z.boolean().optional(),
      laps:z.array(z.object({sec:z.number().nonnegative(),km:n,hr:n,maxHr:n,power:n,rpm:n}).strict()).max(400).optional(),
      cal: n,
      favorite: z.boolean().optional(),
      note: z.string().max(1500).optional(),
    }),
  ),
})
