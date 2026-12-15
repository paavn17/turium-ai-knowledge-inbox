async function request(path, options) {
  let response
  try {
    response = await fetch(path, options)
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Could not reach the inbox. Check that the server is running.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const message = data?.error?.message ?? 'The inbox could not complete the request. Try again.'
    const reference = data?.error?.requestId
    throw new Error(reference && response.status >= 500 ? `${message} Request ID: ${reference}` : message)
  }
  return data
}

function post(path, body) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export const getItems = signal => request('/items', { signal })
export const saveItem = item => post('/ingest', item)
export const askQuestion = question => post('/query', { question })
