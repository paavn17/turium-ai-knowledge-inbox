import { useState } from 'react'
import { saveItem } from './api.js'

export function SourceForm({ onSaved }) {
  const [type, setType] = useState('note')
  const [drafts, setDrafts] = useState({ note: '', url: '' })
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const note = type === 'note'

  function edit(event) {
    setDrafts({ ...drafts, [type]: event.target.value })
    setFeedback(null)
  }

  function choose(sourceType) {
    setType(sourceType)
    setFeedback(null)
  }

  async function submit(event) {
    event.preventDefault()
    const value = drafts[type].trim()
    if (!value || pending) return
    setPending(true)
    setFeedback(null)
    try {
      const { item } = await saveItem(note ? { type, content: value } : { type, url: value })
      onSaved(item)
      setDrafts(current => ({ ...current, [type]: '' }))
      setFeedback({ text: 'Source saved.' })
    } catch (error) {
      setFeedback({ text: error.message, error: true })
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="panel source-panel" aria-labelledby="add-title">
      <h2 id="add-title">Add a source</h2>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="source-toggle" role="group" aria-label="Source type">
          <button type="button" aria-pressed={note} disabled={pending} onClick={() => choose('note')}>Text note</button>
          <button type="button" aria-pressed={!note} disabled={pending} onClick={() => choose('url')}>Web URL</button>
        </div>
        {note ? (
          <>
            <label htmlFor="note">Note</label>
            <textarea id="note" placeholder="Paste a note or write something down…" rows={4}
              maxLength={12000} value={drafts.note} onChange={edit} readOnly={pending} required />
          </>
        ) : (
          <>
            <label htmlFor="url">Page URL</label>
            <input id="url" type="url" placeholder="https://example.com/article" maxLength={2048}
              value={drafts.url} onChange={edit} readOnly={pending} required />
          </>
        )}
        <div className="form-actions">
          <button className="primary" disabled={pending || !drafts[type].trim()}>
            {pending ? 'Saving…' : 'Save source'}
            {!pending && <span aria-hidden="true">＋</span>}
          </button>
        </div>
      </form>
      {feedback && <p className={feedback.error ? 'error' : 'success'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    </section>
  )
}
