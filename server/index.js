import { resolve } from 'node:path'
import { createApp } from './app.js'
import { openStore } from './store.js'

const host = '127.0.0.1'
const port = Number(process.env.PORT ?? 3000)
const store = openStore(process.env.DATABASE_PATH ?? 'data/inbox.sqlite')
const app = createApp({ store, clientPath: resolve('dist') })

app.listen(port, host, () => {
  console.log(JSON.stringify({ event: 'server_started', host, port }))
})
