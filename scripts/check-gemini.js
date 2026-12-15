import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAI } from '../server/ai.js'
import { createRag } from '../server/rag.js'
import { openStore } from '../server/store.js'

test('Gemini answers from a saved note and abstains on an unrelated question', async t => {
  assert.ok(process.env.GEMINI_API_KEY?.trim(), 'Set GEMINI_API_KEY in .env before running the live check.')
  const store = openStore(':memory:')
  t.after(() => store.close())
  const rag = createRag(store, createAI())
  const item = await rag.save({
    type: 'note',
    title: 'Maple Library book club',
    url: null,
    content: 'The Maple Library book club meets in the Birch Room.',
  })

  const supported = await rag.ask('Which room does the Maple Library book club meet in?')
  assert.match(supported.answer, /Birch Room/i)
  assert.equal(supported.sources[0]?.itemId, item.id)

  const unrelated = await rag.ask('What causes the northern lights?')
  assert.match(unrelated.answer, /enough information/i)
  assert.deepEqual(unrelated.sources, [])
})
