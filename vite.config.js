import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const port = process.env.PORT || loadEnv(mode, process.cwd(), 'PORT').PORT || 3000
  const api = `http://127.0.0.1:${port}`
  return {
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      proxy: { '/items': api, '/ingest': api, '/query': api },
    },
  }
})
