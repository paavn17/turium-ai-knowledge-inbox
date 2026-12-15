import { parse } from 'parse5'

export const PAGE_TEXT_LIMIT = 50_000
const ignored = new Set(['script', 'style', 'template', 'noscript', 'nav', 'footer', 'aside', 'svg'])
const blocks = new Set(['p', 'br', 'div', 'section', 'article', 'main', 'header', 'li',
  'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'dt', 'dd'])

function* elements(root) {
  const pending = [root]
  while (pending.length) {
    const node = pending.pop()
    if (ignored.has(node.tagName) || node.attrs?.some(({ name }) => name === 'hidden')) continue
    yield node
    for (let index = (node.childNodes?.length ?? 0) - 1; index >= 0; index--) {
      pending.push(node.childNodes[index])
    }
  }
}

function readableText(root) {
  if (!root) return ''
  const parts = []
  for (const node of elements(root)) {
    if (blocks.has(node.tagName)) parts.push('\n')
    if (node.nodeName === '#text') parts.push(node.value.replace(/\s+/g, ' '))
  }
  return parts.join('').replace(/[^\S\n]+/g, ' ').replace(/ *\n[ \n]*/g, '\n\n').trim()
}

export function extractPage(bytes, contentType) {
  const charset = /charset\s*=\s*["']?([\w.-]+)/i.exec(contentType)?.[1]
  let decoder = new TextDecoder()
  if (charset) {
    try {
      decoder = new TextDecoder(charset)
    } catch {
      // Decode as UTF-8 when the response declares an unknown encoding.
    }
  }
  const document = decoder.decode(bytes)
  if (contentType.startsWith('text/plain')) {
    return { title: '', content: document.trim().slice(0, PAGE_TEXT_LIMIT) }
  }

  const tree = parse(document)
  const html = tree.childNodes.find(node => node.tagName === 'html')
  const head = html?.childNodes.find(node => node.tagName === 'head')
  const body = html?.childNodes.find(node => node.tagName === 'body')
  const title = readableText(head?.childNodes.find(node => node.tagName === 'title')).slice(0, 160)
  const primary = body && Array.from(elements(body)).find(node => node.tagName === 'main' || node.tagName === 'article')
  const content = (readableText(primary) || readableText(body)).slice(0, PAGE_TEXT_LIMIT)
  return { title, content }
}
