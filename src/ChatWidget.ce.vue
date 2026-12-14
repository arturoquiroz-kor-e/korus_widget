<template>
  <div class="kc" :class="[`mode-${mode}`, `pos-${position}`, { open }]" :style="{ '--kc-accent': color }">
    <!-- Burbuja flotante (solo modo bubble) -->
    <button
      v-if="mode === 'bubble'"
      class="bubble"
      type="button"
      :aria-label="open ? T.close : T.open"
      :aria-expanded="open"
      @click="toggle"
    >
      <span v-if="!open" class="bubble-icon">💬</span>
      <span v-if="!open && unread" class="unread">{{ unread }}</span>
      <span v-else class="bubble-icon">✕</span>
    </button>

    <section v-show="open || mode !== 'bubble'" class="panel" role="dialog" :aria-label="botName || 'Chat'" @keydown.esc="onEsc">
      <header class="head">
        <div class="head-title">
          <span class="head-name">{{ botName || '…' }}</span>
          <span v-if="preview" class="head-badge">{{ T.previewLabel }}</span>
        </div>
        <div class="head-actions">
          <button v-if="conversationId && !ended && !fatal" type="button" class="head-btn" :title="T.endConversation" @click="endConversation">{{ T.endConversation }}</button>
          <button v-if="mode === 'bubble'" type="button" class="head-btn" :aria-label="T.close" @click="toggle">✕</button>
        </div>
      </header>

      <!-- Estado fatal: integración rota, sin sesión, bot sin publicar -->
      <div v-if="fatal" class="fatal">
        <div class="fatal-title">{{ T.errorTitle }}</div>
        <div class="fatal-text">{{ errorText(fatal) }}</div>
      </div>

      <template v-else>
        <!-- B4: estado de la conversación cuando no es el bot -->
        <div v-if="liveBanner" class="live-banner" :class="convMode">{{ liveBanner }}</div>
        <div v-if="liveStatus === 'reconnecting'" class="live-banner reconnecting">{{ T.reconnecting }}</div>
        <div ref="logRef" class="log" aria-live="polite">
          <div v-for="(m, i) in transcript" :key="i" class="msg" :class="m.role === 'agent' ? 'bot agent' : m.role">
            <div class="msg-body">
              <!-- B2: URLs https del bot clicables; nunca v-html -->
              <template v-for="(seg, j) in (m.role !== 'user' ? segments(m.text) : [{ text: m.text }])" :key="j">
                <a v-if="seg.url" :href="seg.url" target="_blank" rel="noopener noreferrer">{{ seg.text }}</a>
                <template v-else>{{ seg.text }}</template>
              </template>
              <div v-if="m.files && m.files.length" class="files">
                <template v-for="f in m.files" :key="f.token || f.local">
                  <img v-if="isImage(f) && fileUrl(f)" class="thumb" :src="fileUrl(f)" :alt="f.name" @click="openFile(f)" />
                  <button v-else type="button" class="file-chip" @click="openFile(f)">📎 {{ f.name }}</button>
                </template>
              </div>
              <div v-if="m.role === 'user' && m.status" class="delivery" :class="m.status">{{ T.delivery[m.status] }}</div>
              <div v-if="m.links && m.links.length" class="links">
                <a v-for="(l, k) in m.links" :key="k" class="link-btn" :href="l.url" target="_blank" rel="noopener noreferrer">{{ l.label }} ↗</a>
              </div>
            </div>
          </div>
          <div v-if="busy" class="msg bot typing"><div class="msg-body">{{ T.typing }}</div></div>
          <div v-if="notice" class="notice">{{ notice }}</div>
          <div v-if="error" class="error">
            <span>{{ errorText(error) }}</span>
            <button v-if="canRetry" type="button" class="link" @click="retry">{{ T.retry }}</button>
          </div>
        </div>

        <footer class="input">
          <!-- Terminada -->
          <button v-if="ended" type="button" class="primary wide" @click="restart">{{ T.newConversation }}</button>

          <!-- options / list -->
          <template v-else-if="prompt?.type === 'options' || prompt?.type === 'list'">
            <div class="choices">
              <button
                v-for="o in choices"
                :key="o.value"
                type="button"
                class="choice"
                :disabled="busy"
                @click="sendOption(o)"
              >{{ o.label }}</button>
            </div>
            <!-- Una sola pagina: sin paginador -->
            <div v-if="prompt.type === 'list' && prompt.page && (prompt.page.hasPrev || prompt.page.hasNext)" class="pager">
              <button type="button" class="link" :disabled="busy || !prompt.page.hasPrev" @click="sendPage('prev')">‹ {{ T.prev }}</button>
              <span class="pager-info">{{ T.page(prompt.page.current, prompt.page.totalPages) }}</span>
              <button type="button" class="link" :disabled="busy || !prompt.page.hasNext" @click="sendPage('next')">{{ T.next }} ›</button>
            </div>
            <!-- Botones fijos del autor debajo de la lista ("Necesito otra cosa") -->
            <div v-if="prompt.type === 'list' && prompt.options?.length" class="choices list-options">
              <button
                v-for="o in prompt.options"
                :key="o.value"
                type="button"
                class="choice"
                :disabled="busy"
                @click="sendOption(o)"
              >{{ o.label }}</button>
            </div>
          </template>

          <!-- B6: archivo (captura del bot) -->
          <div v-else-if="prompt?.type === 'file'" class="fileform">
            <button type="button" class="primary wide" :disabled="busy" @click="pickFile">📎 {{ T.attach }}</button>
            <div class="file-hint">{{ T.fileHint(prompt.accept, prompt.maxMb) }}</div>
          </div>

          <!-- text -->
          <form v-else-if="prompt?.type === 'text'" class="textform" @submit.prevent="sendText">
            <input
              ref="textRef"
              v-model="textValue"
              :type="inputType"
              :placeholder="prompt.placeholder || ''"
              :maxlength="prompt.maxLength || undefined"
              :max="inputType === 'date' && prompt.notFuture ? today : undefined"
              :disabled="busy"
              autocomplete="off"
            />
            <button v-if="LIVE_MODES.has(convMode)" type="button" class="attach" :title="T.attach" :disabled="busy" @click="pickFile">📎</button>
            <button type="submit" class="primary" :disabled="busy || !textValue.trim()">{{ T.send }}</button>
          </form>
          <input ref="fileRef" type="file" class="hidden-file" :accept="acceptAttr" @change="onFile" />
        </footer>
      </template>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { openLive } from './live'
import { createClient, GatewayError } from './api'
import { ERROR_TEXTS, FATAL_ERRORS, RETRYABLE_ERRORS, TEXTS as T } from './texts'

// Se monta por API: KorusChat.mount(el, options). Ver README para las opciones.
const props = defineProps({
  options: { type: Object, required: true }
})
const emit = defineEmits(['ready', 'ended', 'preview-expired', 'error'])

const o = props.options
const mode = o.mode || 'bubble'              // bubble | page | inline
const position = o.position || 'right'
const color = o.color || '#d4922a'
const preview = !!o.previewToken
const client = createClient({
  baseUrl: o.baseUrl,
  siteKey: o.siteKey,
  previewToken: o.previewToken,
  getToken: o.getToken
})

// ---- estado ----
const open = ref(mode !== 'bubble' || !!o.openOnLoad)
const conversationId = ref(null)
const botName = ref('')
const transcript = ref([])           // { role: 'bot' | 'user', text, links?, sensitive? }

// Parte un texto en trozos y URLs https (sin la puntuacion final que suele pegarse).
const URL_RE = /https:\/\/[^\s<>"']+/g
function segments(text) {
  const out = []
  let last = 0
  for (const m of (text || '').matchAll(URL_RE)) {
    let url = m[0]
    const trail = url.match(/[.,;:!?)\]]+$/)
    if (trail) url = url.slice(0, -trail[0].length)
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    out.push({ text: url, url })
    last = m.index + url.length
  }
  if (last < (text || '').length) out.push({ text: text.slice(last) })
  return out
}
const prompt = ref(null)
const ended = ref(false)
const busy = ref(false)
const error = ref(null)               // código del gateway
const fatal = ref(null)               // código fatal: apaga el chat
const notice = ref('')
const pending = ref(null)             // { turnId, input, echo } para reintentar con el mismo turnId
const textValue = ref('')
const logRef = ref(null)
const textRef = ref(null)

const choices = computed(() => {
  if (!prompt.value) return []
  return prompt.value.type === 'list' ? prompt.value.items || [] : prompt.value.options || []
})
// Fecha local del usuario (YYYY-MM-DD): el calendario no deja elegir después de hoy.
const today = computed(() => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
})
const inputType = computed(() => {
  const t = prompt.value?.inputType
  return ['text', 'number', 'email', 'tel', 'date', 'time'].includes(t) ? t : 'text'
})
const canRetry = computed(() => !!pending.value && RETRYABLE_ERRORS.has(error.value))

function errorText(code) {
  return ERROR_TEXTS[code] || ERROR_TEXTS.internal_error
}

// ---- persistencia (B4): solo el id de la conversación; el historial lo da el servidor ----
// Identificado (hay token): localStorage + huella del `sub` del JWT; solo se
// restaura si el token actual es de la misma persona (computadora compartida).
// Anónimo: sessionStorage (muere con la pestaña). En preview, nada.
const storageKey = preview ? null : `korus_conv:${o.siteKey}`

async function currentToken() {
  try { return o.getToken ? await o.getToken() : null } catch { return null }
}

// Huella del dueño del token: sha-256 del `sub` del JWT (o del token entero si no es JWT)
async function ownerOf(token) {
  if (!token) return null
  let subject = token
  try {
    const part = token.split('.')[1]
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
    if (json && json.sub) subject = 'sub:' + json.sub
  } catch { /* no es JWT */ }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(subject))
  return Array.from(new Uint8Array(digest)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('')
}

async function save() {
  if (!storageKey || !conversationId.value) return
  try {
    const owner = await ownerOf(await currentToken())
    const value = JSON.stringify({ conversationId: conversationId.value, botName: botName.value, owner })
    if (owner) { localStorage.setItem(storageKey, value); sessionStorage.removeItem(storageKey) }
    else { sessionStorage.setItem(storageKey, value); localStorage.removeItem(storageKey) }
  } catch { /* storage bloqueado: se vive sin restaurar */ }
}

async function load() {
  if (!storageKey) return null
  try {
    const anon = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
    if (anon?.conversationId) return anon
    const known = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (!known?.conversationId) return null
    // Otra persona en el mismo navegador: no se le muestra la conversación anterior
    if (known.owner && known.owner !== await ownerOf(await currentToken())) {
      localStorage.removeItem(storageKey)
      return null
    }
    return known
  } catch {
    return null
  }
}

function clearStorage() {
  if (!storageKey) return
  try { sessionStorage.removeItem(storageKey); localStorage.removeItem(storageKey) } catch { /* idem */ }
}

// ---- tiempo real (B4) ----
const LIVE_MODES = new Set(['connecting', 'agent', 'resolved'])
const lastSeq = ref(0)
const convMode = ref('bot')
const agentName = ref('')
const liveStatus = ref('')
const unread = ref(0)
let closeLive = null
// Depuración local: forzar el canal aunque la conversación esté con el bot
const liveDebug = (() => { try { return localStorage.getItem('korus_live_debug') === '1' } catch { return false } })()

const liveBanner = computed(() => {
  if (convMode.value === 'connecting') return T.connecting
  if (convMode.value === 'agent') return agentName.value ? T.withAgentNamed(agentName.value) : T.withAgent
  if (convMode.value === 'resolved') return T.resolved
  return ''
})

function toEntry(e) {
  const links = (e.links || []).filter(l => typeof l.url === 'string' && l.url.startsWith('https://'))
  const m = { role: e.role || 'bot', text: e.text }
  if (Array.isArray(e.files) && e.files.length) m.files = e.files
  if (typeof e.seq === 'number') m.seq = e.seq
  if (e.status) m.status = e.status
  if (links.length) m.links = links
  return m
}

function syncLive() {
  const want = !preview && !ended.value && conversationId.value && (LIVE_MODES.has(convMode.value) || liveDebug)
  if (want && !closeLive) {
    closeLive = openLive({
      client,
      conversationId: conversationId.value,
      getLastSeq: () => lastSeq.value,
      onMessage: e => {
        transcript.value.push(toEntry(e))
        lastSeq.value = Math.max(lastSeq.value, e.seq || 0)
        if (!open.value) unread.value++
        scrollToEnd()
      },
      onState: st => {
        if (st.agentName) agentName.value = st.agentName
        if (st.mode && st.mode !== convMode.value) setMode(st.mode)
      },
      onStatus: st => { liveStatus.value = st },
      onDelivery: d => {
        const m = transcript.value.find(x => x.seq === d.seq && x.role === 'user')
        if (m) m.status = d.status
      }
    })
  } else if (!want && closeLive) {
    closeLive()
    closeLive = null
    liveStatus.value = ''
  }
}

function setMode(m) {
  convMode.value = m
  if (m === 'ended') finish('TERMINAL')
  syncLive()
}

onBeforeUnmount(() => { if (closeLive) closeLive() })

// ---- ciclo ----
function apply(res) {
  conversationId.value = res.conversationId
  if (res.botName) botName.value = res.botName
  for (const m of res.messages || []) {
    // El servidor ya solo manda https; se vuelve a filtrar por si acaso.
    const links = (m.links || []).filter(l => typeof l.url === 'string' && l.url.startsWith('https://'))
    transcript.value.push(links.length ? { role: 'bot', text: m.text, links } : { role: 'bot', text: m.text })
  }
  prompt.value = res.prompt || { type: 'none' }
  if (typeof res.lastSeq === 'number') lastSeq.value = Math.max(lastSeq.value, res.lastSeq)
  if (res.ended) finish(res.endReason)
  else {
    save()
    if (res.mode) convMode.value = res.mode
    syncLive()
  }
  scrollToEnd()
}

function finish(reason) {
  ended.value = true
  prompt.value = { type: 'none' }
  notice.value = reason === 'IDLE' || reason === 'MAX_DURATION' ? T.expired : T.ended
  clearStorage()
  syncLive()
  emit('ended', { conversationId: conversationId.value, reason })
}

function handleError(e) {
  const code = e instanceof GatewayError ? e.code : 'internal_error'
  if (code === 'conversation_ended') {
    finish('TERMINAL')
    return
  }
  if (code === 'not_found') {
    // Conversación desconocida: se descarta y se empieza otra
    clearStorage()
    conversationId.value = null
    transcript.value = []
    start()
    return
  }
  if (code === 'preview_expired') {
    fatal.value = code
    emit('preview-expired')
    return
  }
  if (FATAL_ERRORS.has(code)) {
    fatal.value = code
    if (code === 'unauthorized' || code === 'forbidden_origin') {
      // Es error de integración, no del usuario: que lo vea quien embebe
      console.error(`[KorusChat] ${code}: revisa que la site key sea válida y que ${location.origin} esté en sus orígenes permitidos.`)
    }
    emit('error', { code })
    return
  }
  error.value = code
  emit('error', { code })
}

async function run(fn) {
  busy.value = true
  error.value = null
  try {
    const res = await fn()
    pending.value = null
    return res
  } catch (e) {
    handleError(e)
    return null
  } finally {
    busy.value = false
  }
}

async function start() {
  ended.value = false
  notice.value = ''
  const res = await run(() => client.start(o.context))
  if (res) {
    apply(res)
    emit('ready', { conversationId: res.conversationId })
  }
}

async function restore(saved) {
  conversationId.value = saved.conversationId
  botName.value = saved.botName || ''
  transcript.value = []
  const res = await run(() => client.get(saved.conversationId))
  if (res) {
    // B4: el historial lo da el servidor (originales de vida corta), con su seq
    transcript.value = (res.history || []).map(toEntry)
    apply(res)
    if (!res.ended) notice.value = T.restored
  }
}

async function sendTurn(input, echo, sensitive = false) {
  if (busy.value || ended.value) return
  const turnId = pending.value?.turnId || crypto.randomUUID()
  pending.value = { turnId, input, echo, sensitive }
  if (echo) transcript.value.push({ role: 'user', text: echo, sensitive })
  notice.value = ''
  scrollToEnd()
  const res = await run(() => client.turn(conversationId.value, turnId, input))
  if (res) apply(res)
}

function sendOption(opt) {
  sendTurn({ type: 'option', value: opt.value }, opt.label)
}

function sendPage(dir) {
  sendTurn({ type: 'page', value: dir }, null)
}

function sendText() {
  const value = textValue.value.trim()
  if (!value) return
  textValue.value = ''
  // Con un agente es conversación libre: no se enmascara y se sigue su entrega
  if (LIVE_MODES.has(convMode.value)) sendAgentText(value)
  else sendTurn({ type: 'text', value }, value, true)
}

// ---- archivos (B6) ----
const fileRef = ref(null)
const blobs = ref({})          // token -> object URL (para no pedirlo dos veces)
const acceptAttr = computed(() => {
  const acc = prompt.value?.type === 'file' ? (prompt.value.accept || []) : ['image', 'pdf']
  return acc.map(a => a === 'pdf' ? 'application/pdf' : 'image/*').join(',')
})
const isImage = f => (f.mime || '').startsWith('image/')

function pickFile() { fileRef.value?.click() }

function fileUrl(f) {
  if (f.local) return f.local
  if (!blobs.value[f.token]) {
    blobs.value[f.token] = ''
    client.fileBlob(conversationId.value, f.token)
      .then(b => { blobs.value[f.token] = URL.createObjectURL(b) })
      .catch(() => { /* se queda como chip */ })
  }
  return blobs.value[f.token] || null
}

async function openFile(f) {
  try {
    const url = f.local || blobs.value[f.token] || URL.createObjectURL(await client.fileBlob(conversationId.value, f.token))
    const a = document.createElement('a')
    a.href = url
    a.download = f.name || 'archivo'
    a.rel = 'noopener'
    a.click()
  } catch { error.value = 'not_found' }
}

async function onFile(ev) {
  const file = ev.target.files?.[0]
  ev.target.value = ''
  if (!file || busy.value || ended.value) return
  const max = (prompt.value?.type === 'file' ? prompt.value.maxMb : 10) || 10
  if (file.size > max * 1024 * 1024) { error.value = 'file_too_large'; return }
  const local = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
  const shown = { name: file.name, mime: file.type, local }
  busy.value = true
  error.value = null
  let up
  try {
    up = await client.upload(conversationId.value, file)
  } catch (e) {
    busy.value = false
    error.value = e instanceof GatewayError ? e.code : 'internal_error'
    return
  }
  busy.value = false
  if (LIVE_MODES.has(convMode.value)) {
    transcript.value.push({ role: 'user', text: '', files: [shown], status: 'sending' })
    const echo = transcript.value[transcript.value.length - 1]
    scrollToEnd()
    const res = await run(() => client.turn(conversationId.value, crypto.randomUUID(), { type: 'file', value: up.token }))
    if (res) { if (typeof res.lastSeq === 'number') echo.seq = res.lastSeq; apply(res) } else echo.status = 'failed'
  } else {
    transcript.value.push({ role: 'user', text: up.name, files: [shown] })
    scrollToEnd()
    const res = await run(() => client.turn(conversationId.value, crypto.randomUUID(), { type: 'file', value: up.token }))
    if (res) apply(res)
  }
}

onBeforeUnmount(() => { for (const u of Object.values(blobs.value)) if (u) URL.revokeObjectURL(u) })

async function sendAgentText(value) {
  if (busy.value || ended.value) return
  const turnId = crypto.randomUUID()
  transcript.value.push({ role: 'user', text: value, status: 'sending' })
  // El proxy reactivo (no el objeto crudo): mutarlo actualiza la vista
  const echo = transcript.value[transcript.value.length - 1]
  scrollToEnd()
  pending.value = { turnId, input: { type: 'text', value }, echo: null }
  const res = await run(() => client.turn(conversationId.value, turnId, { type: 'text', value }))
  if (res) {
    // El seq del mensaje es el último del turno: con él llegan los avisos de entrega
    if (typeof res.lastSeq === 'number') echo.seq = res.lastSeq
    apply(res)
  } else {
    echo.status = 'failed'
  }
}

async function retry() {
  const p = pending.value
  if (!p) return
  // Mismo turnId: el gateway devuelve la misma respuesta si ya lo procesó
  const res = await run(() => client.turn(conversationId.value, p.turnId, p.input))
  if (res) apply(res)
}

async function endConversation() {
  if (!conversationId.value || ended.value) return
  const res = await run(() => client.end(conversationId.value))
  if (res) apply(res)
}

function restart() {
  clearStorage()
  if (closeLive) { closeLive(); closeLive = null }
  lastSeq.value = 0
  convMode.value = 'bot'
  agentName.value = ''
  liveStatus.value = ''
  conversationId.value = null
  transcript.value = []
  prompt.value = null
  error.value = null
  pending.value = null
  start()
}

function toggle() {
  open.value = !open.value
}

// Esc cierra el flotante (en page/inline no hay nada que cerrar)
function onEsc() {
  if (mode === 'bubble') open.value = false
}

function scrollToEnd() {
  nextTick(() => {
    if (logRef.value) logRef.value.scrollTop = logRef.value.scrollHeight
    if (prompt.value?.type === 'text' && !busy.value) textRef.value?.focus()
  })
}

watch(open, v => { if (v) { unread.value = 0; scrollToEnd() } })

onMounted(async () => {
  const saved = await load()
  if (saved?.conversationId) restore(saved)
  else start()
})

defineExpose({ restart, endConversation })
</script>

<style>
:host { display: block; }

/* Las propiedades heredadas (fuente, color) se fijan AQUÍ y no en :host: el
   CSS del anfitrión puede alcanzar al elemento host desde fuera (p. ej. un
   `* { all: unset }`) y ganarle a :host, pero nunca entra al shadow tree. */
.kc {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 14px;
  line-height: 1.45;
  color: #1c1c22;
  text-align: left;
  letter-spacing: normal;
  -webkit-font-smoothing: antialiased;
}

* { box-sizing: border-box; margin: 0; padding: 0; }
button { font: inherit; cursor: pointer; border: none; background: none; color: inherit; }
button:disabled { cursor: not-allowed; opacity: 0.55; }
input { font: inherit; }

.kc { --kc-accent: #d4922a; --kc-bg: #ffffff; --kc-panel: #f6f6f8; --kc-border: #e3e3e8; --kc-muted: #6b6b76; --kc-bot: #f0f0f4; --kc-user: var(--kc-accent); }

/* Modo bubble: botón flotante + panel anclado */
.mode-bubble .bubble {
  position: fixed; bottom: 20px; z-index: 2147483000;
  width: 56px; height: 56px; border-radius: 50%;
  background: var(--kc-accent); color: #fff; font-size: 24px;
  box-shadow: 0 6px 20px rgba(0,0,0,0.25);
  display: flex; align-items: center; justify-content: center;
  transition: transform 0.15s;
}
.mode-bubble .bubble:hover { transform: scale(1.05); }
.mode-bubble.pos-right .bubble { right: 20px; }
.mode-bubble.pos-left .bubble { left: 20px; }

.mode-bubble .panel {
  position: fixed; bottom: 88px; z-index: 2147483000;
  width: 370px; max-width: calc(100vw - 32px); height: 540px; max-height: calc(100vh - 110px);
  border-radius: 14px; overflow: hidden;
  box-shadow: 0 12px 40px rgba(0,0,0,0.25);
}
.mode-bubble.pos-right .panel { right: 20px; }
.mode-bubble.pos-left .panel { left: 20px; }

@media (max-width: 480px) {
  .mode-bubble.open .panel { inset: 0; width: 100%; max-width: none; height: 100%; max-height: none; border-radius: 0; }
  .mode-bubble.open .bubble { display: none; }
}

/* Modo page (pantalla completa) e inline (llena su contenedor) */
.mode-page .panel {
  position: fixed; inset: 0;
  /* En escritorio una columna legible; en móvil todo el ancho */
  max-width: 760px; margin: 0 auto;
  border-left: 1px solid var(--kc-border); border-right: 1px solid var(--kc-border);
}
.kc.mode-inline { height: 100%; }
.mode-inline .panel { position: relative; width: 100%; height: 100%; min-height: 420px; border: 1px solid var(--kc-border); border-radius: 12px; overflow: hidden; }

.panel { display: flex; flex-direction: column; background: var(--kc-bg); }

.head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 14px; background: var(--kc-accent); color: #fff;
}
.head-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.head-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.head-badge { font-size: 11px; padding: 2px 8px; border-radius: 10px; background: rgba(255,255,255,0.25); }
.head-actions { display: flex; gap: 4px; flex-shrink: 0; }
.head-btn { font-size: 12px; padding: 4px 8px; border-radius: 6px; color: #fff; opacity: 0.9; }
.head-btn:hover { background: rgba(255,255,255,0.18); opacity: 1; }

.log { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 8px; background: var(--kc-panel); }
.msg { display: flex; }
.msg.bot { justify-content: flex-start; }
.msg.user { justify-content: flex-end; }
.msg-body { max-width: 82%; padding: 9px 12px; border-radius: 14px; white-space: pre-wrap; word-break: break-word; }
.msg.bot .msg-body { background: var(--kc-bot); border-bottom-left-radius: 4px; }
.msg.user .msg-body { background: var(--kc-user); color: #fff; border-bottom-right-radius: 4px; }
.msg.typing .msg-body { color: var(--kc-muted); font-style: italic; }
.msg.bot .msg-body a { color: var(--kc-accent, #d4922a); text-decoration: underline; word-break: break-all; }
.links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.msg.bot .msg-body a.link-btn { display: inline-block; padding: 5px 10px; border: 1px solid currentColor; border-radius: 999px; text-decoration: none; font-size: 0.92em; word-break: normal; }

.unread { position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: #e5484d; color: #fff; font-size: 11px; line-height: 20px; font-weight: 700; }
.live-banner { padding: 7px 12px; font-size: 12px; text-align: center; background: var(--kc-panel); border-bottom: 1px solid var(--kc-border); color: var(--kc-muted); }
.live-banner.agent { color: #1a7f37; }
.live-banner.reconnecting { color: #9a6700; }
.msg.agent .msg-body { border-left: 3px solid var(--kc-accent); }
.files { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.thumb { max-width: 180px; max-height: 180px; border-radius: 8px; cursor: pointer; display: block; }
.file-chip { padding: 5px 10px; border-radius: 999px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; font-size: 0.92em; }
.hidden-file { display: none; }
.attach { background: transparent; border: 1px solid var(--kc-border); border-radius: 8px; padding: 0 10px; cursor: pointer; }
.fileform { display: flex; flex-direction: column; gap: 6px; }
.file-hint { font-size: 11px; color: var(--kc-muted); text-align: center; }
.delivery { font-size: 10px; opacity: 0.8; margin-top: 3px; text-align: right; }
.delivery.failed { color: #ffd2d2; font-weight: 600; }
.notice { text-align: center; font-size: 12px; color: var(--kc-muted); padding: 4px 0; }
.error { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; color: #b23b3b; background: #fbeaea; padding: 8px 12px; border-radius: 8px; }

.input { padding: 10px 12px; border-top: 1px solid var(--kc-border); background: var(--kc-bg); }
.choices { display: flex; flex-wrap: wrap; gap: 6px; }
.choice {
  padding: 8px 12px; border-radius: 18px; border: 1px solid var(--kc-accent); color: var(--kc-accent);
  font-size: 13px; background: #fff; text-align: left; transition: background 0.15s, color 0.15s;
}
.choice:hover:not(:disabled) { background: var(--kc-accent); color: #fff; }
.list-options { margin-top: 8px; }
.pager { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; font-size: 12px; color: var(--kc-muted); }
.link { color: var(--kc-accent); font-size: 12px; padding: 4px 6px; border-radius: 6px; }
.link:hover:not(:disabled) { text-decoration: underline; }

.textform { display: flex; gap: 8px; }
.textform input {
  flex: 1; padding: 9px 12px; border: 1px solid var(--kc-border); border-radius: 8px; outline: none; background: #fff; color: inherit;
}
.textform input:focus { border-color: var(--kc-accent); }
.primary { padding: 9px 14px; border-radius: 8px; background: var(--kc-accent); color: #fff; font-weight: 500; }
.primary.wide { width: 100%; }

.fatal { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px; color: var(--kc-muted); }
.fatal-title { font-weight: 600; color: #1c1c22; margin-bottom: 6px; }
</style>
