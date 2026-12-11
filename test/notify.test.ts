import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { noticeText, notifyDone, withNotice } from '../src/notify.ts'

type Seen = { method?: string; url?: string; headers: IncomingHttpHeaders; body: Record<string, unknown> }

/** A stub Ultimate host: @ultimate is #77 (or what `standing` answers), submit takes anything. */
async function stub(standing: (seen: Seen) => [number, unknown] = () => [200, { result: 77, rev: 1 }]) {
  const seen: Seen[] = []
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const chunk of request) raw += chunk
    const entry = { method: request.method, url: request.url, headers: request.headers, body: JSON.parse(raw || '{}') }
    seen.push(entry)
    const [status, body] =
      request.url === '/api/extensions/subagents/actions/standing' ? standing(entry) : [202, { submissionId: 5 }]
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { url, seen, close: () => new Promise((done) => server.close(done)) }
}

const quiet = { logs: [] as string[], log(line: string) { this.logs.push(line) } }

test('notifyDone looks up @ultimate and submits a follow-up as an app', async () => {
  const host = await stub()
  const logs: string[] = []
  try {
    const id = await notifyDone({ kind: 'ab', name: 'x1' }, { UE_NOTIFY_URL: host.url }, (l) => logs.push(l))
    assert.equal(id, 77)
    assert.deepEqual(host.seen.map((s) => `${s.method} ${s.url}`), [
      'POST /api/extensions/subagents/actions/standing',
      'POST /api/conversations/77/submit',
    ])
    assert.deepEqual(host.seen[0]!.body, { args: { name: 'ultimate' } })
    for (const s of host.seen) {
      assert.equal(s.headers['x-ultimate-source'], 'app')
      assert.equal(s.headers.origin, host.url)
    }
    assert.deepEqual(host.seen[1]!.body, {
      text: '[ultimate-eval] ab batch x1 complete. Read: pnpm eval ab --status x1',
      whenBusy: 'followUp',
    })
  } finally {
    await host.close()
  }
})

test('a host that fails or is gone is logged, not thrown', async () => {
  const host = await stub(() => [500, { error: 'boom' }])
  const logs: string[] = []
  try {
    assert.equal(await notifyDone({ kind: 'perf', name: 'n' }, { UE_NOTIFY_URL: host.url }, (l) => logs.push(l)), undefined)
    assert.equal(host.seen.length, 1)
    assert.match(logs[0]!, /could not notify @ultimate.*500 .*boom/)
  } finally {
    await host.close()
  }
  logs.length = 0
  assert.equal(await notifyDone({ kind: 'perf', name: 'n' }, { UE_NOTIFY_URL: host.url }, (l) => logs.push(l)), undefined)
  assert.match(logs[0]!, /could not notify @ultimate/)
})

test('UE_NOTIFY=0 skips the host', async () => {
  const host = await stub()
  try {
    assert.equal(await notifyDone({ kind: 'ab', name: 'x' }, { UE_NOTIFY: '0', UE_NOTIFY_URL: host.url }, quiet.log.bind(quiet)), undefined)
    assert.equal(host.seen.length, 0)
  } finally {
    await host.close()
  }
})

test('withNotice notifies unit batches on done, error and throw; never foreground ones', async () => {
  const host = await stub()
  const saved = { url: process.env.UE_NOTIFY_URL, notify: process.env.UE_NOTIFY }
  process.env.UE_NOTIFY_URL = host.url
  delete process.env.UE_NOTIFY
  const texts = () => host.seen.filter((s) => s.url!.endsWith('/submit')).map((s) => s.body.text as string)
  try {
    await withNotice('perf', 'fg', undefined, async () => ({}))
    assert.equal(host.seen.length, 0)
    await withNotice('perf', 'ok', 'ue-perf-ok', async () => ({}))
    await withNotice('ab', 'bad', 'ue-ab-bad', async () => ({ error: 'preflight failed: x\nmore' }))
    await assert.rejects(withNotice('ab', 'dies', 'ue-ab-dies', async () => { throw new Error('exploded') }), /exploded/)
    assert.deepEqual(texts(), [
      noticeText({ kind: 'perf', name: 'ok' }),
      '[ultimate-eval] ab batch bad ended with an error: preflight failed: x. Read: pnpm eval ab --status bad',
      '[ultimate-eval] ab batch dies ended with an error: exploded. Read: pnpm eval ab --status dies',
    ])
    assert.match(texts()[0]!, /perf batch ok complete\. Read: pnpm eval perf --status ok \(or --report ok\)/)
  } finally {
    for (const [key, value] of [['UE_NOTIFY_URL', saved.url], ['UE_NOTIFY', saved.notify]] as const)
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    await host.close()
  }
})
