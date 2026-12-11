// Cliente del gateway de korus_chat (korus/docs/chat-widget-api.md).
// Toda respuesta de error es { error: "<codigo>" }; aquí se convierte en
// GatewayError con ese código. Los fallos de red salen como código "network".

export class GatewayError extends Error {
  constructor(code, status) {
    super(code)
    this.code = code
    this.status = status
  }
}

// B3: id aleatorio por navegador y site key, para que el servidor agrupe las
// conversaciones de la misma persona anónima en una sesión de uso (24 h). No
// identifica a nadie: es un UUID que el servidor guarda como HMAC. Sin
// almacenamiento (navegación privada estricta) no se manda y cada conversación
// cuenta como su propia sesión.
export function deviceId(siteKey) {
  try {
    const key = `korus_device_${siteKey}`
    let id = window.localStorage.getItem(key)
    if (!id || !/^[A-Za-z0-9-]{8,100}$/.test(id)) {
      id = crypto.randomUUID()
      window.localStorage.setItem(key, id)
    }
    return id
  } catch {
    return null
  }
}

export function createClient({ baseUrl, siteKey, previewToken, getToken }) {
  const base = baseUrl.replace(/\/$/, '')
  // Los previews del panel no cuentan como uso: no llevan dispositivo
  const device = previewToken ? null : deviceId(siteKey)

  async function headers() {
    const h = { 'Content-Type': 'application/json' }
    // Preview y site key son excluyentes: el token de preview reemplaza a la key
    if (previewToken) h['X-Preview-Token'] = previewToken
    else h['X-Site-Key'] = siteKey
    if (device) h['X-Korus-Device'] = device
    // La identidad del usuario final se pide en CADA turno (el motor no la
    // guarda); el anfitrión puede renovarla sin recargar.
    if (getToken) {
      const token = await getToken()
      if (token) h['X-End-User-Token'] = token
    }
    return h
  }

  // Un Origin no registrado no llega como 403: el preflight CORS falla y fetch
  // lanza un TypeError igual que sin red. Solo en el primer contacto (antes
  // de que alguna llamada haya tenido éxito) se distingue sondeando /health en
  // modo no-cors: si el servidor contesta (aunque sea opaco), el bloqueo fue
  // CORS → forbidden_origin; si no, es red de verdad. Después del primer
  // éxito el origen ya está aceptado: cualquier fallo es red.
  let everSucceeded = false

  async function classifyNetworkFailure() {
    if (everSucceeded) return 'network'
    try {
      await fetch(base + '/health', { mode: 'no-cors', cache: 'no-store' })
      return 'forbidden_origin'
    } catch {
      return 'network'
    }
  }

  async function request(method, path, body) {
    let res
    try {
      res = await fetch(base + path, {
        method,
        headers: await headers(),
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    } catch {
      throw new GatewayError(await classifyNetworkFailure(), 0)
    }
    if (res.ok) {
      everSucceeded = true
      return res.status === 204 ? null : res.json()
    }
    let code = 'internal_error'
    try {
      code = (await res.json()).error || code
    } catch {
      // cuerpo vacío o no JSON: se queda el genérico
    }
    throw new GatewayError(code, res.status)
  }

  return {
    // B4: el canal en vivo (live.js) usa la misma base y los mismos headers
    base,
    headers,
    // B6: subir un archivo (multipart; sin Content-Type: lo pone el navegador con el boundary)
    upload: async (id, file) => {
      const h = await headers()
      delete h['Content-Type']
      const form = new FormData()
      form.append('file', file)
      let res
      try {
        res = await fetch(`${base}/api/chat/conversations/${id}/files`, { method: 'POST', headers: h, body: form })
      } catch {
        throw new GatewayError('network', 0)
      }
      if (res.ok) return res.json()
      let code = 'internal_error'
      try { code = (await res.json()).error || code } catch { /* sin cuerpo */ }
      throw new GatewayError(code, res.status)
    },
    // B6: un adjunto por su comprobante, como blob (un <img> no puede mandar los headers)
    fileBlob: async (id, token) => {
      const h = await headers()
      delete h['Content-Type']
      const res = await fetch(`${base}/api/chat/conversations/${id}/files/${token}`, { headers: h })
      if (!res.ok) throw new GatewayError('not_found', res.status)
      return res.blob()
    },
    start: (context) => request('POST', '/api/chat/conversations', context ? { context } : {}),
    turn: (id, turnId, input) => request('POST', `/api/chat/conversations/${id}/turns`, { turnId, input }),
    get: (id) => request('GET', `/api/chat/conversations/${id}`),
    end: (id) => request('POST', `/api/chat/conversations/${id}/end`)
  }
}
