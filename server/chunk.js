const MAX_LENGTH = 900
const OVERLAP = 120
const BREAKS = ['\n\n', '\n', '. ', ' ']

export function chunkText(content) {
  const text = content.replace(/\r\n?/g, '\n').trim()
  const chunks = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(start + MAX_LENGTH, text.length)
    if (end < text.length) {
      const window = text.slice(start, end)
      for (const separator of BREAKS) {
        const boundary = window.lastIndexOf(separator)
        if (boundary >= MAX_LENGTH * 0.7) {
          end = start + boundary + separator.length
          break
        }
      }
      // Avoid slicing between the two UTF-16 code units of a character.
      if (/^[\uDC00-\uDFFF]$/.test(text[end])) end--
    }
    const snippet = text.slice(start, end).trim()
    if (snippet) chunks.push(snippet)
    if (end === text.length) break

    start = end - OVERLAP
    const overlap = text.slice(start, end)
    const wordBoundary = overlap.search(/\s/)
    if (wordBoundary >= 0 && wordBoundary < OVERLAP / 2) start += wordBoundary + 1
    else if (/^[\uDC00-\uDFFF]$/.test(text[start])) start--
  }
  return chunks
}
