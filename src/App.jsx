import { useEffect, useState } from 'react'
import { getItems } from './api.js'
import { SourceForm } from './SourceForm.jsx'
import { QuestionPanel } from './QuestionPanel.jsx'
import { SavedItems } from './SavedItems.jsx'

export function App() {
  const [items, setItems] = useState([])
  const [loadState, setLoadState] = useState({ loading: true, error: '' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const data = await getItems(controller.signal)
        if (controller.signal.aborted) return
        setItems(current => {
          const known = new Set(data.items.map(item => item.id))
          return [...current.filter(item => !known.has(item.id)), ...data.items]
            .sort((a, b) => b.id - a.id)
        })
        setLoadState({ loading: false, error: '' })
      } catch (error) {
        if (!controller.signal.aborted) setLoadState({ loading: false, error: error.message })
      }
    }
    load()
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setLoadState({ loading: true, error: '' })
    setAttempt(value => value + 1)
  }

  function onSaved(item) {
    setItems(current => current.some(saved => saved.id === item.id) ? current : [item, ...current])
  }

  return (
    <>
      <header className="site-header">
        <div className="shell site-header-inner">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <span>AI Knowledge Inbox</span>
        </div>
      </header>
      <main className="shell workspace">
        <div className="intro">
          <h1>Knowledge Inbox</h1>
          <p>Save notes and web pages, then ask questions about what you’ve saved.</p>
        </div>
        <div className="workspace-grid">
          <SourceForm onSaved={onSaved} />
          <QuestionPanel />
          <SavedItems items={items} {...loadState} onRetry={retry} />
        </div>
      </main>
    </>
  )
}
