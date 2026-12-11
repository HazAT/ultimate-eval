/**
 * The done notice: when a batch that runs as a user unit ends (`eval ab`, `eval perf`), post one short message into
 * @ultimate's conversation on the running Ultimate host, so nobody has to watch the unit. @ultimate reads the record
 * itself. A host that does not answer is logged, never a batch failure.
 *
 * `UE_NOTIFY_URL` sets the host (default http://127.0.0.1:4759); `UE_NOTIFY=0` skips it. Foreground batches never
 * notify: whoever started them is watching.
 */
export type Notice = { kind: 'ab' | 'perf'; name: string; error?: string }

export const DEFAULT_NOTIFY_URL = 'http://127.0.0.1:4759'

export function noticeText({ kind, name, error }: Notice) {
  const read = `pnpm eval ${kind} --status ${name}${kind === 'perf' ? ` (or --report ${name})` : ''}`
  const how = error ? `ended with an error: ${error.split('\n')[0]!.slice(0, 200)}` : 'complete'
  return `[ultimate-eval] ${kind} batch ${name} ${how}. Read: ${read}`
}

/** `systemd-run` flags carrying the notify settings into a unit. */
export const notifyEnv = (env: NodeJS.ProcessEnv = process.env) =>
  (['UE_NOTIFY', 'UE_NOTIFY_URL'] as const).flatMap((key) => (env[key] ? [`--setenv=${key}=${env[key]}`] : []))

/** Post `notice` to @ultimate; resolves to its conversation id, or undefined when skipped or the host failed. */
export async function notifyDone(notice: Notice, env: NodeJS.ProcessEnv = process.env, log = console.log) {
  if (env.UE_NOTIFY === '0') return undefined
  const base = (env.UE_NOTIFY_URL || DEFAULT_NOTIFY_URL).replace(/\/+$/, '')
  // A loopback Origin passes Ultimate's request checks; the source header marks it as an app, not a person.
  const headers = { 'content-type': 'application/json', origin: base, 'x-ultimate-source': 'app' }
  const post = async (path: string, body: unknown) => {
    const response = await fetch(base + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
    const text = await response.text()
    if (!response.ok) throw new Error(`POST ${path}: ${response.status} ${text.slice(0, 200)}`)
    return JSON.parse(text) as Record<string, unknown>
  }
  try {
    // @ultimate's conversation changes across chapters: ask for the current one every time.
    const { result: id } = await post('/api/extensions/subagents/actions/standing', { args: { name: 'ultimate' } })
    if (typeof id !== 'number') throw new Error(`no @ultimate conversation: ${JSON.stringify(id)}`)
    await post(`/api/conversations/${id}/submit`, { text: noticeText(notice), whenBusy: 'followUp' })
    log(`notified @ultimate (#${id}) at ${base}`)
    return id
  } catch (error) {
    log(`could not notify @ultimate at ${base}: ${error instanceof Error ? error.message : String(error)}`)
    return undefined
  }
}

/** Run a unit's batch and notify on every ending: done, stopped early (`error` in the record), or thrown. */
export async function withNotice<T extends { error?: string }>(
  kind: Notice['kind'],
  name: string,
  unit: string | undefined,
  batch: () => Promise<T>,
) {
  let record: T
  try {
    record = await batch()
  } catch (error) {
    if (unit) await notifyDone({ kind, name, error: error instanceof Error ? error.message : String(error) })
    throw error
  }
  if (unit) await notifyDone({ kind, name, ...(record.error ? { error: record.error } : {}) })
  return record
}
