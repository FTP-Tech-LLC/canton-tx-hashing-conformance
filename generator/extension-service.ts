/**
 * A deterministic extension service for the external-call scenarios of
 * generate-vectors.ts --external-calls. The participant calls it when it
 * prepares a transaction (mode `submission`) and again when it confirms it
 * (mode `validation`); both get the same output, as Canton's own test mock
 * does (UseExtensionService.scala).
 *
 * POST /api/v1/external-call: the body is the input as hex, the function and
 * the config come in headers. The output, as hex, is built from SHA-256 blocks
 * of `function|config|input|<block index>`, block 0 first: 32 bytes, or 300
 * bytes for function `long`.
 */

import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

// The port that canton-external-calls.conf gives the participant
const PORT = 18080

function output(functionId: string, configHex: string, inputHex: string) {
    const seed = `${functionId}|${configHex}|${inputHex}`
    const length = functionId === 'long' ? 300 : 32
    let bytes = Buffer.alloc(0)
    for (let i = 0; bytes.length < length; i++) {
        const block = createHash('sha256').update(`${seed}|${i}`).digest()
        bytes = Buffer.concat([bytes, block])
    }
    return bytes.subarray(0, length).toString('hex')
}

createServer((request, response) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => (body += chunk))
    request.on('end', () => {
        if (request.method === 'GET' && request.url === '/api/v1/version') {
            response.writeHead(200, { 'Content-Type': 'application/json' })
            response.end('{}')
            return
        }
        if (
            request.method !== 'POST' ||
            request.url !== '/api/v1/external-call'
        ) {
            response.writeHead(404)
            response.end()
            return
        }
        const functionId = String(
            request.headers['x-daml-external-function-id']
        )
        const configHex = String(request.headers['x-daml-external-config-hash'])
        const mode = String(request.headers['x-daml-external-mode'])
        const result = output(functionId, configHex, body)
        console.log(
            `${mode} ${functionId} config=${configHex} input=${body} output=${result.length / 2} bytes`
        )
        response.writeHead(200, { 'Content-Type': 'text/plain' })
        response.end(result)
    })
}).listen(PORT, '127.0.0.1', () =>
    console.log(`extension service on 127.0.0.1:${PORT}`)
)
