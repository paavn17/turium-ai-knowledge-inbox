import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../server/app.js'
import { openStore } from '../server/store.js'

function stubAI(overrides = {}) {
  return {
    embeddingKey: 'test:model',
    async embed(texts) {
      return texts.map(text => /launch|release/i.test(text) ? [2, 0] : [0, 2])
    },
    async answer(_instructions, context) {
      const { question, excerpts } = JSON.parse(context)
      if (question.includes('budget')) {
        return JSON.stringify({ supported: false, answer: 'The budget is $500.', citations: [1] })
      }
      assert.match(excerpts[0].snippet, /launch day is Tuesday/)
      return JSON.stringify({ supported: true, evidence: 'The launch day is Tuesday.', answer: 'Tuesday.', citations: [1, 1] })
    },
    ...overrides,
  }
}

async function setup(t, options = {}, path = ':memory:') {
  const store = openStore(path)
  const server = createApp({ store, ai: stubAI(), log: () => {}, ...options }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    store.close()
  })
  const request = (route, body) => {
    const base = `http://127.0.0.1:${server.address().port}`
    return fetch(base + route, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
  }
  return { request }
}

test('imports both source types, ranks relevant text, cites the saved excerpt, and abstains', async t => {
  const { request } = await setup(t, {
    loadPage: async url => ({ type: 'url', title: 'Release notes', content: 'The launch day is Tuesday.', url }),
  })
  const empty = await (await request('/query', { question: 'When is launch?' })).json()
  assert.deepEqual(empty.sources, [])
  assert.match(empty.answer, /Save a note or URL/)

  const url = 'https://example.com/release'
  const imported = await request('/ingest', { type: 'url', url })
  assert.equal(imported.status, 201)
  const { item: release } = await imported.json()
  assert.equal((await request('/ingest', { type: 'note', content: 'The office has three desks.' })).status, 201)
  const list = await (await request('/items')).json()
  assert.deepEqual(list.items.map(item => item.type), ['note', 'url'])

  const query = await request('/query', { question: 'When is the launch?' })
  assert.equal(query.status, 200)
  assert.deepEqual(await query.json(), {
    answer: 'Tuesday.',
    sources: [{
      id: 1, itemId: release.id, type: 'url', title: 'Release notes', url, snippet: 'The launch day is Tuesday.',
    }],
  })
  const unrelated = await (await request('/query', { question: 'What is the budget?' })).json()
  assert.deepEqual(unrelated.sources, [])
  assert.match(unrelated.answer, /enough information/)
})

test('validates inputs and leaves no partial item when embedding fails', async t => {
  const { request } = await setup(t, { ai: stubAI({ embed: async () => [[0, 0]] }) })
  assert.equal((await request('/ingest', { type: 'note', content: '   ' })).status, 400)
  assert.equal((await request('/query', { question: 'x'.repeat(1001) })).status, 400)
  const failed = await request('/ingest', { type: 'note', content: 'Note to embed' })
  assert.equal(failed.status, 502)
  const { error } = await failed.json()
  assert.equal(error.requestId, failed.headers.get('X-Request-Id'))
  assert.equal(error.code, 'ai_invalid_response')
  assert.deepEqual(await (await request('/items')).json(), { items: [] })
})

test('abstains when the claimed evidence is absent from the cited excerpt', async t => {
  let attempts = 0
  const { request } = await setup(t, {
    ai: stubAI({
      async answer() {
        if (++attempts === 1) return '{"evidence":'
        return JSON.stringify({
          supported: true, evidence: 'Auroras are caused by solar particles.',
          answer: 'Solar particles.', citations: [1],
        })
      },
    }),
  })
  assert.equal((await request('/ingest', { type: 'note', content: 'Northern Stars are a netball team.' })).status, 201)
  const response = await request('/query', { question: 'What causes the northern lights?' })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.match(result.answer, /enough information/)
  assert.deepEqual(result.sources, [])
  assert.equal(attempts, 2)
})

test('reindexes saved items after switching models and rejects invented citations', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'knowledge-inbox-'))
  const path = join(directory, 'inbox.sqlite')
  const oldStore = openStore(path)
  oldStore.save({ type: 'note', title: 'Release', url: null, content: 'The launch day is Tuesday.' },
    'previous:model', [{ snippet: 'The launch day is Tuesday.', vector: [1, 0, 0] }])
  oldStore.close()
  let embedded = false
  const { request } = await setup(t, {
    ai: stubAI({
      async embed(texts, kind) {
        if (kind === 'document') {
          assert.deepEqual(texts, ['The launch day is Tuesday.'])
          embedded = true
        }
        return texts.map(() => [0, 2])
      },
      async answer() {
        return JSON.stringify({ supported: true, evidence: 'The launch day is Tuesday.', answer: 'Tuesday.', citations: [99] })
      },
    }),
  }, path)
  t.after(() => rm(directory, { recursive: true, force: true }))
  const response = await request('/query', { question: 'When is the launch?' })
  assert.equal(response.status, 502)
  assert.equal((await response.json()).error.code, 'ai_invalid_response')
  assert.ok(embedded)
})
