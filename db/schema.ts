import { integer, sqliteTable, text, index } from 'drizzle-orm/sqlite-core'

// One private site, one verified owner. An entirely new generation is assigned
// on (re)activation so devices can't replay changes to a removed collection.
export const account = sqliteTable('puls_account', {
  singleton: integer('singleton').primaryKey(),
  subject: text('subject').notNull(),
  generation: text('generation').notNull(),
  revision: integer('revision').notNull(),
  updated: text('updated').notNull(),
})

function records(name: string) {
  return sqliteTable(name, {
    recordId: text('record_id').primaryKey(),
    revision: integer('revision').notNull(),
    // A deletion keeps only a record ID and revision for offline peers.
    content: text('content'),
  }, t => [index(name + '_changes').on(t.revision, t.recordId)])
}
export const days = records('puls_days')
export const activities = records('puls_activities')
export const preferences = records('puls_preferences')

// Revocable per-activity links. No measurements or user names are stored here.
export const tracks=sqliteTable('puls_tracks',{
  recordId:text('record_id').primaryKey(),
  link:text('link').notNull().unique(),
  fields:integer('fields').notNull(),
})
