const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export function SourceTitle({ source }) {
  return source.url ? (
    <a href={source.url} target="_blank" rel="noreferrer">{source.title} <span aria-hidden="true">↗</span></a>
  ) : source.title
}

export function SavedItems({ items, loading, error, onRetry }) {
  return (
    <section className="panel saved-panel" aria-labelledby="saved-title">
      <div className="section-heading">
        <h2 id="saved-title">Saved sources</h2>
        {!loading && !error && <span className="item-count" aria-label={`${items.length} saved sources`}>{items.length}</span>}
      </div>
      {loading && <p className="muted" role="status">Loading sources…</p>}
      {error && (
        <div>
          <p className="error" role="alert">{error}</p>
          <button className="text-button" onClick={onRetry}>Try again</button>
        </div>
      )}
      {!loading && !error && items.length === 0 && <p className="muted">Your saved sources will appear here.</p>}
      {items.length > 0 && (
        <ul className="saved-list">
          {items.map(item => (
            <li key={item.id}>
              <p className="source-meta">{item.type === 'note' ? 'Note' : 'Web page'} <span aria-hidden="true">·</span>{' '}
                <time dateTime={item.createdAt}>{dateFormat.format(new Date(item.createdAt))}</time>
              </p>
              <h3><SourceTitle source={item} /></h3>
              {item.preview !== item.title && <p className="source-preview">{item.preview}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
