import fs from 'node:fs'
import path from 'node:path'

import Database from 'better-sqlite3'

import { applySchema } from './schema.js'

export type SqliteDatabase = Database.Database

export function createDatabase(filePath: string) {
  if (filePath !== ':memory:') {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
  }

  const database = new Database(filePath)

  database.pragma('foreign_keys = ON')
  applySchema(database)

  return database
}
