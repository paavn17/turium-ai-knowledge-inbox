import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const itemFields = `
  id, type, title, url, created_at AS createdAt, substr(content, 1, 240) AS preview
`

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('note', 'url')),
      title TEXT NOT NULL,
      url TEXT,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `)

  const insertItem = db.prepare(`
    INSERT INTO items (type, title, url, content, created_at)
    VALUES (?, ?, ?, ?, ?) RETURNING ${itemFields}
  `)
  const listItems = db.prepare(`SELECT ${itemFields} FROM items ORDER BY id DESC`)

  return {
    save(item) {
      return insertItem.get(item.type, item.title, item.url, item.content, new Date().toISOString())
    },
    list() {
      return listItems.all()
    },
    close() {
      db.close()
    },
  }
}
