import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import ipaddr from 'ipaddr.js'
import { HttpError } from './errors.js'
import { extractPage } from './web-text.js'

const MAX_BYTES = 1024 * 1024
const MAX_REDIRECTS = 3
const TIMEOUT_MS = 12_000
const redirects = new Set([301, 302, 303, 307, 308])
const ipv6Global = ipaddr.parseCIDR('2000::/3')

function publicAddress(address) {
  const ip = ipaddr.process(address)
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipv6Global))
}

function parseUrl(value, base) {
  let url
  try {
    url = new URL(value, base)
  } catch {
    throw new HttpError(400, 'invalid_url', 'Enter a valid HTTP or HTTPS URL.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) {
    throw new HttpError(400, 'invalid_url', 'Use HTTP or HTTPS with the default port and no credentials.')
  }
  url.hash = ''
  return url
}

async function resolvePublicAddresses(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '')
  const addresses = await lookup(host, { all: true })
  if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) {
    throw new HttpError(400, 'private_url', 'Enter a publicly reachable URL.')
  }
  return addresses
}

function requestPage(url, addresses, signal) {
  const transport = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    transport.get(url, {
      agent: false,
      signal,
      headers: { Accept: 'text/html, text/plain', 'User-Agent': 'TuriumKnowledgeInbox/1.0' },
      lookup(_host, options, callback) {
        // Connect only to the addresses we checked, while preserving the host for TLS.
        if (options.all) callback(null, addresses)
        else callback(null, addresses[0].address, addresses[0].family)
      },
    }, resolve).on('error', reject)
  })
}

async function getPage(initialUrl, signal) {
  let url = initialUrl
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const addresses = await resolvePublicAddresses(url.hostname)
    const response = await requestPage(url, addresses, signal)
    try {
      if (redirects.has(response.statusCode)) {
        if (!response.headers.location || hop === MAX_REDIRECTS) {
          throw new HttpError(422, 'url_redirects', 'The page could not be reached after redirects.')
        }
        url = parseUrl(response.headers.location, url)
        continue
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new HttpError(422, 'url_http_error', `The page returned HTTP ${response.statusCode}.`)
      }

      const contentType = response.headers['content-type']?.toLowerCase() ?? ''
      const mediaType = contentType.split(';', 1)[0].trim()
      const encoding = response.headers['content-encoding']
      if (!['text/html', 'text/plain'].includes(mediaType) || (encoding && encoding !== 'identity')) {
        throw new HttpError(422, 'url_content_type', 'The URL must return an HTML or plain-text page.')
      }
      if (Number(response.headers['content-length']) > MAX_BYTES) {
        throw new HttpError(422, 'url_body_too_large', 'The page is larger than 1 MB.')
      }

      const chunks = []
      let size = 0
      for await (const chunk of response) {
        size += chunk.length
        if (size > MAX_BYTES) {
          throw new HttpError(422, 'url_body_too_large', 'The page is larger than 1 MB.')
        }
        chunks.push(chunk)
      }
      const { title, content } = extractPage(Buffer.concat(chunks), contentType)
      if (!content.trim()) {
        throw new HttpError(422, 'url_empty', 'No readable text was found on the page.')
      }
      return { type: 'url', title: title || url.hostname, url: url.href, content }
    } finally {
      response.destroy()
    }
  }
}

export async function fetchPage(value) {
  const url = parseUrl(value)
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let onAbort
  const deadline = new Promise((_, reject) => {
    onAbort = () => reject(new HttpError(504, 'url_timeout', 'The page took too long to respond.'))
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    return await Promise.race([getPage(url, signal), deadline])
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(502, 'url_unreachable', 'Could not fetch this page.', { cause: error })
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}
