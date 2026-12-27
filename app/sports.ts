import { cap, sports, type Activity, type Sport } from './core'
const titles: Record<string, string> = {
  cycling: 'Fietsen',
  road_biking: 'Wielrennen',
  road_cycling: 'Wielrennen',
  mountain_biking: 'Mountainbiken',
  gravel_cycling: 'Gravelrijden',
  gravel_biking: 'Gravelrijden',
  indoor_cycling: 'Indoor fietsen',
  virtual_ride: 'Virtueel fietsen',
  virtual_cycling: 'Virtueel fietsen',
  e_bike_fitness: 'E-bike',
  e_bike_mountain: 'E-mountainbike',
  e_biking: 'E-bike',
  bike_commuting: 'Woon-werkfietsen',
  cyclocross: 'Veldrijden',
  bmx: 'BMX',
  track_cycling: 'Baanwielrennen',
  cycling_commute: 'Woon-werkfietsen',
  running: 'Hardlopen',
  street_running: 'Straatlopen',
  treadmill_running: 'Loopband',
  trail_running: 'Traillopen',
  track_running: 'Atletiekbaan',
  indoor_running: 'Indoor lopen',
  virtual_run: 'Virtueel lopen',
  ultra_run: 'Ultralopen',
  walking: 'Wandelen',
  hiking: 'Hiken',
  indoor_walking: 'Binnen wandelen',
  speed_walking: 'Snelwandelen',
  swimming: 'Zwemmen',
  lap_swimming: 'Zwembad',
  open_water_swimming: 'Openwaterzwemmen',
  pool_swimming: 'Zwembad',
  strength_training: 'Krachttraining',
  fitness_equipment: 'Fitness',
  indoor_cardio: 'Cardiotraining',
  cardio_training: 'Cardiotraining',
  elliptical: 'Crosstrainer',
  stair_climbing: 'Traplopen',
  floor_climbing: 'Traplopen',
  hiit: 'HIIT',
  breathwork: 'Ademhalingsoefeningen',
  mobility: 'Mobiliteit',
  meditation: 'Meditatie',
  other: 'Overig',
  multi_sport: 'Multisport',
  triathlon: 'Triatlon',
  duathlon: 'Duatlon',
  field_hockey: 'Veldhockey',
  ice_hockey: 'IJshockey',
  soccer: 'Voetbal',
  basketball: 'Basketbal',
  volleyball: 'Volleybal',
  table_tennis: 'Tafeltennis',
  badminton: 'Badminton',
  tennis: 'Tennis',
  padel: 'Padel',
  rowing: 'Roeien',
  indoor_rowing: 'Indoor roeien',
  kayaking: 'Kajakken',
  stand_up_paddleboarding: 'Suppen',
  downhill_skiing: 'Skiën',
  cross_country_skiing: 'Langlaufen',
  snowboarding: 'Snowboarden',
  ice_skating: 'Schaatsen',
  skating: 'Skaten',
  rock_climbing: 'Rotsklimmen',
  indoor_climbing: 'Klimmen',
  surfing: 'Surfen',
  sailing: 'Zeilen',
  diving: 'Duiken',
  golf: 'Golf',
}
export function discipline(raw: string, fallback: Sport) {
  const key = raw
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[ -]+/g, '_')
  if (!key || key === '[object_object]' || /^\d+$/.test(key)) return fallback
  return Object.hasOwn(titles, key) ? titles[key] : cap(key.replace(/_+/g, ' ')).slice(0, 100)
}
export const sportName = (a: Activity) => a.discipline || a.sport
export function options(acts: Activity[]) {
  const unique = new Set(acts.map(sportName))
  const categories = sports.filter((s) => acts.some((a) => a.sport === s && sportName(a) !== s))
  return [
    ...categories.map((s) => 'Alle · ' + s),
    ...Array.from(unique).sort((a, b) => a.localeCompare(b, 'nl')),
  ]
}
export const matches = (a: Activity, s: string) =>
  s === 'Alle sporten' || s === 'Alle · ' + a.sport || s === sportName(a)
export function splitSessions(list: Activity[]) {
  const ids = new Set(list.map((a) => a.garminId).filter(Boolean))
  const sessions: Activity[] = [],
    legs: Activity[] = []
  for (const a of list) (a.parentId && ids.has(a.parentId) ? legs : sessions).push(a)
  return { sessions, legs }
}
