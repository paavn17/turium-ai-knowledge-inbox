import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chunkText } from '../server/chunk.js'
import { fetchPage } from '../server/fetch-page.js'
import { extractPage } from '../server/web-text.js'

test('splits long text with bounded chunks and keeps surrogate pairs intact', () => {
  const input = `Start. ${'word '.repeat(175)}${'😀'.repeat(520)} End.`
  const chunks = chunkText(input)
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every(chunk => chunk.length <= 900 && chunk.isWellFormed()))
  assert.match(chunks[0], /^Start/)
  assert.match(chunks.at(-1), /End\.$/)
  assert.equal(chunkText('word '.repeat(200))[1].slice(0, 4), 'word')
})

test('extracts readable text with paragraph boundaries and excludes scripts and navigation', () => {
  const html = '<title>Example</title><nav>Menu</nav><main><p>First.</p><p>Second &amp; last.</p><script>ignored</script></main>'
  assert.deepEqual(extractPage(Buffer.from(html), 'text/html'), {
    title: 'Example',
    content: 'First.\n\nSecond & last.',
  })
})

test('only accepts public HTTP(S) URLs on standard ports', async () => {
  await assert.rejects(fetchPage('file:///notes.txt'), { code: 'invalid_url' })
  await assert.rejects(fetchPage('http://example.com:8080'), { code: 'invalid_url' })
  await assert.rejects(fetchPage('http://127.0.0.1'), { code: 'private_url' })
  await assert.rejects(fetchPage('http://[::1]'), { code: 'private_url' })
})
