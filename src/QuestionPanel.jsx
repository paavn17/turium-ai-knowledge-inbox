import { useState } from 'react'
import { askQuestion } from './api.js'
import { SourceTitle } from './SavedItems.jsx'

export function QuestionPanel() {
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const asked = question.trim()
    if (!asked || pending) return
    setPending(true)
    setError('')
    setResult(null)
    try {
      const answer = await askQuestion(asked)
      setResult({ ...answer, question: asked })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="panel question-panel" aria-labelledby="question-title">
      <h2 id="question-title">Ask a question</h2>
      <form onSubmit={submit} aria-busy={pending}>
        <label className="visually-hidden" htmlFor="question">Question about your saved sources</label>
        <textarea id="question" placeholder="What would you like to know about your sources?" rows={3}
          maxLength={1000} value={question} onChange={event => setQuestion(event.target.value)}
          readOnly={pending} required />
        <div className="form-actions">
          <button className="primary" disabled={pending || !question.trim()}>
            {pending ? 'Finding an answer…' : 'Ask question'}
            {!pending && <span aria-hidden="true">→</span>}
          </button>
        </div>
      </form>
      <div className="answer-region" aria-live="polite">
        {pending && <p className="muted" role="status">Searching your saved sources…</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {!pending && !error && !result && <p className="muted">Your answer and source excerpts will appear here.</p>}
        {result && (
          <article>
            <h3>Answer</h3>
            <p className="asked-question">{result.question}</p>
            <p className="answer-text">{result.answer}</p>
            {result.sources.length > 0 && (
              <>
                <h3 className="citations-heading">Cited sources</h3>
                <ul className="citation-list">
                  {result.sources.map(source => (
                    <li key={source.id}>
                      <span className="citation-id" aria-label={`Source ${source.id}`}>{source.id}</span>
                      <div>
                        <h4><SourceTitle source={source} /></h4>
                        <blockquote>{source.snippet}</blockquote>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </article>
        )}
      </div>
    </section>
  )
}
