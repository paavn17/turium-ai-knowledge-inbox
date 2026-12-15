import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAI } from '../server/ai.js'

test('uses Gemini for document and query embeddings and structured answers', async t => {
  const calls = []
  const fakeKey = 'key-for-test-only'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).origin, 'https://generativelanguage.googleapis.com')
    assert.equal(options.headers['x-goog-api-key'], fakeKey)
    assert.equal(options.redirect, 'error')
    const body = JSON.parse(options.body)
    calls.push({ path: new URL(url).pathname, body })
    if (url.endsWith(':batchEmbedContents')) {
      return Response.json({ embeddings: body.requests.map(() => ({ values: [1, 0] })) })
    }
    return Response.json({
      candidates: [{ content: { parts: [
        { thought: true, text: 'A model note' },
        { text: '{"answer":"Birch Room","supported":true}' },
      ] } }],
    })
  })
  const ai = createAI({ GEMINI_API_KEY: fakeKey })
  assert.deepEqual(await ai.embed(['First excerpt', 'Second excerpt'], 'document'), [[1, 0], [1, 0]])
  assert.deepEqual(await ai.embed(['Where do we meet?'], 'query'), [[1, 0]])
  assert.equal(await ai.answer('Use the evidence.', 'Saved context'), '{"answer":"Birch Room","supported":true}')

  assert.deepEqual(calls[0], {
    path: '/v1beta/models/gemini-embedding-001:batchEmbedContents',
    body: {
      requests: ['First excerpt', 'Second excerpt'].map(text => ({
        model: 'models/gemini-embedding-001',
        content: { parts: [{ text }] },
        taskType: 'RETRIEVAL_DOCUMENT',
        outputDimensionality: 768,
      })),
    },
  })
  assert.equal(calls[1].body.requests[0].taskType, 'RETRIEVAL_QUERY')
  assert.equal(calls[2].path, '/v1beta/models/gemini-3.5-flash-lite:generateContent')
  assert.deepEqual(calls[2].body.systemInstruction, { parts: [{ text: 'Use the evidence.' }] })
  assert.deepEqual(calls[2].body.contents, [{ role: 'user', parts: [{ text: 'Saved context' }] }])
  assert.equal(calls[2].body.generationConfig.responseMimeType, 'application/json')
  assert.deepEqual(calls[2].body.generationConfig.responseJsonSchema.required, [
    'evidence', 'assessment', 'answer', 'citations', 'supported',
  ])
})

test('reports missing keys, rejected credentials, and Gemini quota errors', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { details: [{ reason: 'API_KEY_INVALID' }] },
  }, { status: 400 }))

  await assert.rejects(createAI({}).embed(['A note'], 'document'), { code: 'ai_key_missing', status: 503 })
  assert.equal(fetch.mock.callCount(), 0)

  const ai = createAI({ GEMINI_API_KEY: 'key-for-test-only' })
  await assert.rejects(ai.embed(['A note'], 'document'), { code: 'ai_access_denied', status: 503 })
  fetch.mock.mockImplementation(async () => Response.json({}, { status: 429 }))
  await assert.rejects(ai.embed(['A note'], 'document'), { code: 'ai_rate_limited', status: 503 })
})

test('embeds long documents in bounded batches and preserves vector order', async t => {
  const batchSizes = []
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { requests } = JSON.parse(options.body)
    batchSizes.push(requests.length)
    return Response.json({
      embeddings: requests.map(({ content }) => ({ values: [Number(content.parts[0].text), 1] })),
    })
  })
  const ai = createAI({ GEMINI_API_KEY: 'key-for-test-only' })
  const input = ['1', '2', '3', '4', '5', '6']
  assert.deepEqual(await ai.embed(input, 'document'), [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]])
  assert.deepEqual(batchSizes, [4, 2])

  fetch.mock.mockImplementation(async () => Response.json({ embeddings: [] }))
  await assert.rejects(ai.embed(input, 'document'), { code: 'ai_invalid_response', status: 502 })
})
