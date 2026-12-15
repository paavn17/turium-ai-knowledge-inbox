import { HttpError } from './errors.js'

const baseUrl = 'https://generativelanguage.googleapis.com/v1beta'
const embeddingModel = 'models/gemini-embedding-001'
const embeddingDimensions = 768
const embeddingBatchSize = 4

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

export function createAI(env = process.env) {
  const chatModel = env.GEMINI_CHAT_MODEL?.trim() || 'gemini-3.5-flash-lite'
  const key = env.GEMINI_API_KEY?.trim()

  async function post(path, body) {
    if (!key) {
      throw new HttpError(503, 'ai_key_missing', 'Set GEMINI_API_KEY in .env and restart the server.')
    }
    const signal = AbortSignal.timeout(45_000)
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        redirect: 'error',
        signal,
      })
      if (!res.ok) {
        const problem = res.status === 400 ? await res.json().catch(() => null) : null
        if (res.status !== 400) await res.body?.cancel()
        if (res.status === 429) {
          throw new HttpError(503, 'ai_rate_limited', 'Gemini quota or rate limit reached. Try again later.')
        }
        const invalidKey = problem?.error?.details?.some(detail => detail.reason === 'API_KEY_INVALID')
        if (invalidKey || [401, 403].includes(res.status)) {
          throw new HttpError(503, 'ai_access_denied', 'Gemini denied access. Check your API key and project eligibility.')
        }
        if (res.status === 404) {
          throw new HttpError(503, 'ai_model_unavailable', 'The Gemini model is unavailable. Check the model setup in the README.')
        }
        throw new HttpError(502, 'ai_request_failed', `Gemini returned HTTP ${res.status}. Try again or check the model setup.`)
      }
      return await res.json()
    } catch (error) {
      if (error instanceof HttpError) throw error
      if (signal.aborted) {
        throw new HttpError(504, 'ai_timeout', 'Gemini took too long to respond. Try again.', { cause: error })
      }
      if (error instanceof SyntaxError) {
        throw new HttpError(502, 'ai_invalid_response', 'Gemini returned invalid JSON.', { cause: error })
      }
      throw new HttpError(503, 'ai_unavailable', 'Could not reach Gemini. Check your connection and try again.', { cause: error })
    }
  }

  return {
    embeddingKey: `gemini:${embeddingModel}:${embeddingDimensions}:v1`,
    async embed(texts, kind) {
      const taskType = kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT'
      const vectors = []
      for (let offset = 0; offset < texts.length; offset += embeddingBatchSize) {
        const batch = texts.slice(offset, offset + embeddingBatchSize)
        const data = await post(`/${embeddingModel}:batchEmbedContents`, {
          requests: batch.map(text => ({
            model: embeddingModel,
            content: { parts: [{ text }] },
            taskType,
            outputDimensionality: embeddingDimensions,
          })),
        })
        if (!Array.isArray(data?.embeddings) || data.embeddings.length !== batch.length) {
          throw new HttpError(502, 'ai_invalid_response', 'Gemini returned an unexpected number of embeddings. Try again.')
        }
        vectors.push(...data.embeddings.map(embedding => embedding?.values))
      }
      return vectors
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
      const parts = data?.candidates?.[0]?.content?.parts ?? []
      return parts.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('')
    },
  }
}
