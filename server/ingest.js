import { HttpError } from './errors.js'

export const NOTE_LIMIT = 12_000

export function textInput(value, label, limit) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'invalid_input', `Enter ${label}.`)
  }
  const clean = value.trim()
  if (clean.length > limit) {
    throw new HttpError(400, 'invalid_input', `${label[0].toUpperCase() + label.slice(1)} must be at most ${limit.toLocaleString('en-US')} characters.`)
  }
  return clean
}

export function readItem(body) {
  if (body?.type !== 'note') {
    throw new HttpError(400, 'invalid_type', 'Choose the note source type.')
  }
  const content = textInput(body.content, 'a note', NOTE_LIMIT)
  const title = content.split(/\r?\n/, 1)[0].trim()
  return {
    type: 'note',
    title: title.length > 80 ? `${title.slice(0, 79)}…` : title,
    url: null,
    content,
  }
}
