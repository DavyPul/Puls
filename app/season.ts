export const seasons = ['Lente', 'Zomer', 'Herfst', 'Winter'] as const
// Meteorological seasons: spring starts on 1 March. -1 means no photo.
export function seasonFor(day: string, selection = 'Automatisch') {
  const month = Number(day.slice(5, 7)), automatic = month >= 1 && month <= 12 ? Math.floor(((month + 9) % 12) / 3) : -1
  const selected = seasons.findIndex(s => s === selection)
  return selection === 'Origineel' ? -1 : selected >= 0 ? selected : automatic
}
