import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import express from 'express'
import { HttpError } from './errors.js'
import { fetchPage } from './fetch-page.js'
import { readItem } from './ingest.js'

export function createApp({ store, clientPath, loadPage = fetchPage, log = console.log }) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const requestId = randomUUID()
    const started = performance.now()
    res.locals.requestId = requestId
    res.set('X-Request-Id', requestId)
    res.on('finish', () => {
      log(JSON.stringify({
        event: 'http_request',
        requestId,
        method: req.method,
        route: req.route?.path,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - started),
        errorCode: res.locals.errorCode,
      }))
    })
    next()
  })
  app.use(express.json({ limit: '128kb' }))

  app.get('/items', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ items: store.list() })
  })
  app.post('/ingest', async (req, res) => {
    const item = store.save(await readItem(req.body, loadPage))
    res.status(201).json({ item })
  })

  if (clientPath) app.use(express.static(clientPath))
  app.use((_req, _res, next) => next(new HttpError(404, 'not_found', 'Endpoint not found.')))
  app.use((error, _req, res, _next) => {
    let problem = error
    if (error.type === 'entity.parse.failed') {
      problem = new HttpError(400, 'invalid_json', 'Send valid JSON.')
    } else if (error.type === 'entity.too.large') {
      problem = new HttpError(413, 'body_too_large', 'The request body is too large.')
    } else if (['charset.unsupported', 'encoding.unsupported'].includes(error.type)) {
      problem = new HttpError(415, 'unsupported_encoding', 'Send JSON encoded as UTF-8.')
    } else if (!(error instanceof HttpError)) {
      log(JSON.stringify({
        event: 'internal_error',
        requestId: res.locals.requestId,
        name: error.name,
        code: error.code,
      }))
      problem = new HttpError(500, 'internal_error', 'Something went wrong. Try again.')
    }
    res.locals.errorCode = problem.code
    res.status(problem.status).json({
      error: { code: problem.code, message: problem.message, requestId: res.locals.requestId },
    })
  })

  return app
}
