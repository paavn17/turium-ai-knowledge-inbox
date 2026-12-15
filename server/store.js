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
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('note', 'url')),
      title TEXT NOT NULL,
      url TEXT,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chunks (
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      model TEXT NOT NULL,
      position INTEGER NOT NULL,
      snippet TEXT NOT NULL,
      vector TEXT NOT NULL,
      PRIMARY KEY (model, item_id, position)
    ) WITHOUT ROWID;
  `)

  const insertItem = db.prepare(`
    INSERT INTO items (type, title, url, content, created_at)
    VALUES (?, ?, ?, ?, ?) RETURNING ${itemFields}
  `)
  const listItems = db.prepare(`SELECT ${itemFields} FROM items ORDER BY id DESC`)
  const insertChunk = db.prepare(`
    INSERT INTO chunks (item_id, model, position, snippet, vector)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT (model, item_id, position) DO NOTHING
  `)
  const unindexed = db.prepare(`
    SELECT id, content FROM items
    WHERE NOT EXISTS (SELECT 1 FROM chunks WHERE model = ? AND item_id = items.id)
    ORDER BY id
  `)
  const hasIndex = db.prepare('SELECT 1 FROM chunks WHERE model = ? LIMIT 1')
  const listChunks = db.prepare(`
    SELECT i.id AS itemId, i.type, i.title, i.url, c.snippet, c.vector
    FROM chunks c JOIN items i ON c.item_id = i.id
    WHERE c.model = ? ORDER BY c.item_id, c.position
  `)

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function writeChunks(itemId, model, chunks) {
    chunks.forEach(({ snippet, vector }, position) => {
      insertChunk.run(itemId, model, position, snippet, JSON.stringify(vector))
    })
  }

  return {
    save(item, model, chunks) {
      return transaction(() => {
        const row = insertItem.get(item.type, item.title, item.url, item.content, new Date().toISOString())
        writeChunks(row.id, model, chunks)
        return row
      })
    },
    list() {
      return listItems.all()
    },
    unindexed(model) {
      return unindexed.all(model)
    },
    addIndex(itemId, model, chunks) {
      transaction(() => writeChunks(itemId, model, chunks))
    },
    hasIndex(model) {
      return Boolean(hasIndex.get(model))
    },
    chunks(model) {
      return listChunks.all(model)
    },
    close() {
      db.close()
    },
  }
}
