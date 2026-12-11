// B4: canal en tiempo real con el gateway (korus_chat LiveController).
//
// SSE leído con fetch (no EventSource): así viajan los mismos headers que en
// los turnos (site key, token del usuario, dispositivo) y nada sensible va en
// la URL. Al reconectar se pide "lo que falta después de N" (lastSeq), así que
// no se pierde ni se duplica nada. Tras 3 fallos seguidos del stream se pasa a
// long polling, que hace lo mismo con peticiones de hasta 25 s.

export function openLive({ client, conversationId, getLastSeq, onMessage, onState, onStatus, onDelivery }) {
  let closed = false
  let failures = 0
  let polling = false
  let controller = null

  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const backoff = () => Math.min(15000, 1000 * 2 ** Math.max(0, failures - 1))

  function deliver(e) {
    if (typeof e.seq === 'number' && e.seq <= getLastSeq()) return   // ya lo tenemos
    onMessage(e)
  }

  async function streamOnce() {
    controller = new AbortController()
    const res = await fetch(`${client.base}/api/chat/conversations/${conversationId}/events?after=${getLastSeq()}`, {
      headers: { ...(await client.headers()), Accept: 'text/event-stream' },
      signal: controller.signal
    })
    if (!res.ok || !res.body) throw new Error('stream ' + res.status)
    failures = 0
    onStatus('live')
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buf += decoder.decode(value, { stream: true })
      let i
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i)
        buf = buf.slice(i + 2)
        let event = 'message'
        let data = ''
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) data += line.slice(5)
        }
        if (!data) continue   // heartbeat (": ping")
        let payload
        try { payload = JSON.parse(data) } catch { continue }
        if (event === 'state') onState(payload)
        else if (event === 'delivery') onDelivery && onDelivery(payload)
        else deliver(payload)
      }
    }
  }

  async function pollOnce() {
    const res = await fetch(`${client.base}/api/chat/conversations/${conversationId}/events?after=${getLastSeq()}`, {
      headers: { ...(await client.headers()), Accept: 'application/json' }
    })
    if (!res.ok) throw new Error('poll ' + res.status)
    failures = 0
    onStatus('live')
    const body = await res.json()
    for (const e of body.events || []) deliver(e)
    if (onDelivery) for (const [seq, status] of Object.entries(body.deliveries || {})) onDelivery({ seq: Number(seq), status })
    if (body.mode) onState({ mode: body.mode, agentName: body.agentName })
  }

  ;(async () => {
    while (!closed) {
      try {
        if (polling) await pollOnce()
        else await streamOnce()
        // El stream se cerró limpio (tope de 30 min o fin): reconecta sin castigo
      } catch {
        if (closed) return
        failures++
        onStatus('reconnecting')
        if (!polling && failures >= 3) polling = true
        await sleep(backoff())
      }
    }
  })()

  // Al volver del segundo plano (webview) se fuerza una reconexión inmediata
  const onVisible = () => { if (document.visibilityState === 'visible' && controller) controller.abort() }
  document.addEventListener('visibilitychange', onVisible)

  return () => {
    closed = true
    document.removeEventListener('visibilitychange', onVisible)
    if (controller) controller.abort()
  }
}
