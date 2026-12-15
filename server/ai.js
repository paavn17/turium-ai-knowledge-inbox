import { HttpError } from './errors.js'

const answerSchema = {
  type: 'object',
  properties: {
    evidence: { type: 'string' },
    assessment: { type: 'string' },
    answer: { type: 'string' },
    citations: { type: 'array', items: { type: 'integer' } },
    supported: { type: 'boolean' },
  },
  required: ['evidence', 'assessment', 'answer', 'citations', 'supported'],
}

function postJson(base, { name, headers = {}, timeout, unavailable }) {
  return async (path, body) => {
    const signal = AbortSignal.timeout(timeout)
    try {
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        redirect: 'error',
        signal,
      })
      if (!res.ok) {
        await res.body?.cancel()
        if (res.status === 429) {
          throw new HttpError(503, 'ai_rate_limited', `${name} quota or rate limit reached. Try again later.`)
        }
        if ([401, 403].includes(res.status)) {
          throw new HttpError(503, 'ai_access_denied', `${name} denied access. Check the API key and project eligibility.`)
        }
        if (res.status === 404) {
          throw new HttpError(503, 'ai_model_unavailable', `${name} model is unavailable. Check the model setup in the README.`)
        }
        throw new HttpError(502, 'ai_request_failed', `${name} returned HTTP ${res.status}. Try again or check the model setup.`)
      }
      return await res.json()
    } catch (error) {
      if (error instanceof HttpError) throw error
      if (signal.aborted) {
        throw new HttpError(504, 'ai_timeout', `${name} took too long to respond. Try again.`, { cause: error })
      }
      if (error instanceof SyntaxError) {
        throw new HttpError(502, 'ai_invalid_response', `${name} returned invalid JSON.`, { cause: error })
      }
      throw new HttpError(503, 'ai_unavailable', unavailable, { cause: error })
    }
  }
}

function ollama(env) {
  const embeddingModel = 'nomic-embed-text:v1.5'
  const chatModel = env.OLLAMA_CHAT_MODEL || 'qwen2.5:1.5b'
  const post = postJson((env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''), {
    name: 'Ollama',
    timeout: 120_000,
    unavailable: 'Could not reach Ollama. Start Ollama and try again.',
  })
  return {
    embeddingKey: `ollama:${embeddingModel}:v1`,
    async embed(texts, kind) {
      const prefix = kind === 'query' ? 'search_query' : 'search_document'
      const data = await post('/api/embed', {
        model: embeddingModel,
        input: texts.map(text => `${prefix}: ${text}`),
        truncate: false,
      })
      return data.embeddings
    },
    async answer(instructions, context) {
      const data = await post('/api/chat', {
        model: chatModel,
        stream: false,
        format: answerSchema,
        options: { temperature: 0, num_ctx: 8192, num_predict: 768 },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: context },
        ],
      })
      return data.message?.content
    },
  }
}

function gemini(env) {
  const embeddingModel = 'models/gemini-embedding-001'
  const chatModel = env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite'
  const key = env.GEMINI_API_KEY?.trim()
  const send = postJson('https://generativelanguage.googleapis.com/v1beta', {
    name: 'Gemini',
    headers: { 'x-goog-api-key': key },
    timeout: 45_000,
    unavailable: 'Could not reach Gemini. Check your connection and try again.',
  })
  function post(path, body) {
    if (!key) throw new HttpError(503, 'ai_key_missing', 'Set GEMINI_API_KEY or switch to Ollama.')
    return send(path, body)
  }
  return {
    embeddingKey: `gemini:${embeddingModel}:768:v1`,
    async embed(texts, kind) {
      const data = await post(`/${embeddingModel}:batchEmbedContents`, {
        requests: texts.map(text => ({
          model: embeddingModel,
          content: { parts: [{ text }] },
          taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
          outputDimensionality: 768,
        })),
      })
      return data.embeddings?.map(embedding => embedding.values)
    },
    async answer(instructions, context) {
      const data = await post(`/models/${encodeURIComponent(chatModel)}:generateContent`, {
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [{ text: context }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: answerSchema,
          maxOutputTokens: 2048,
        },
      })
      const parts = data.candidates?.[0]?.content?.parts ?? []
      return parts.filter(part => !part.thought).map(part => part.text).join('')
    },
  }
}

export function createAI(env = process.env) {
  const provider = env.AI_PROVIDER ?? 'ollama'
  if (provider === 'ollama') return ollama(env)
  if (provider === 'gemini') return gemini(env)
  throw new Error('AI_PROVIDER must be ollama or gemini.')
}
