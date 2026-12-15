import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAI } from '../server/ai.js'
import { createRag } from '../server/rag.js'
import { openStore } from '../server/store.js'

const libraryNote = `Cedar Library Weekend Pilot

Cedar Library will trial extended Saturday hours from April 3 through April 24, 2027. During the pilot, the library will close at 8 p.m. instead of 5 p.m. Sunday hours will stay the same.

The first two Saturdays will offer quiet study space only. A librarian will be available for research help on April 17 and April 24, from 6 to 7:30 p.m. Visitors can drop in without booking. Anyone who needs a library laptop should reserve one at least 24 hours in advance.

Maya Chen will review attendance and visitor feedback on April 28. The library will consider making the later closing time permanent if average attendance after 5 p.m. reaches 25 visitors per Saturday.`

test('Ollama applies the cited schedule and rules to the question', async t => {
  const store = openStore(':memory:')
  t.after(() => store.close())
  const rag = createRag(store, createAI({ ...process.env, AI_PROVIDER: 'ollama' }))
  const item = await rag.save({
    type: 'note', title: 'Cedar Library Weekend Pilot', url: null, content: libraryNote,
  })

  const unavailable = await rag.ask('Can I get help with research on April 10?')
  assert.match(unavailable.answer, /^no\b/i)
  assert.equal(unavailable.sources[0]?.itemId, item.id)
  assert.match(unavailable.sources[0].snippet, /research help on April 17 and April 24/)

  const available = await rag.ask('Can I get help with research on April 17?')
  assert.match(available.answer, /^yes\b/i)
  assert.equal(available.sources[0]?.itemId, item.id)

  const dropIn = await rag.ask('If I bring my own laptop, do I need to book a spot?')
  assert.match(dropIn.answer, /^no\b/i)
  assert.equal(dropIn.sources[0]?.itemId, item.id)

  const attendance = await rag.ask('What would make the library consider keeping the later hours?')
  assert.match(attendance.answer, /25 visitors per Saturday/i)
  assert.equal(attendance.sources[0]?.itemId, item.id)

  const laptopCount = await rag.ask('How many library laptops are available?')
  assert.match(laptopCount.answer, /missing|not specified|not provide|enough information/i)
})

test('Ollama abstains when similar wording belongs to a different topic', async t => {
  const store = openStore(':memory:')
  t.after(() => store.close())
  const rag = createRag(store, createAI({ ...process.env, AI_PROVIDER: 'ollama' }))
  await rag.save({
    type: 'note',
    title: 'Northern Stars netball team',
    url: null,
    content: 'Northern Stars is a netball team from South Auckland, New Zealand. Its home venue is Pulman Arena.',
  })

  const result = await rag.ask('What causes the northern lights?')
  assert.match(result.answer, /enough information/i)
  assert.deepEqual(result.sources, [])
})
