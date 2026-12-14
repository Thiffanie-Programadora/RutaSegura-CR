import { HF_BASE, PATH_MAP, TtsSession } from '@mintplex-labs/piper-tts-web'
import onnxModule from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import onnxBinary from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

let session
let pending = Promise.resolve()
let latestRequest = null
const voiceId = 'es_ES-carlfm-x_low'
const voiceFolder = new URL(`${import.meta.env.BASE_URL}voices/`, self.location.origin)
const upstreamModel = `${HF_BASE}/${PATH_MAP[voiceId]}`
const localModel = new URL(`${voiceId}.onnx`, voiceFolder)
const localFiles = new Map([
  [upstreamModel, localModel.href],
  [`${upstreamModel}.json`, `${localModel.href}.json`],
])
const fetchAsset = self.fetch.bind(self)

// Keep the library's assets on the same origin, including its model and configuration.
self.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input, self.location.href)
  const local = localFiles.get(url.href)
  if (local) return fetchAsset(local, options)
  if (url.origin !== self.location.origin) return Promise.reject(new Error('El lector solo usa recursos locales.'))
  return fetchAsset(input, options)
}

function loadVoice() {
  session ??= TtsSession.create({
    voiceId,
    wasmPaths: {
      onnxWasm: {
        mjs: new URL(onnxModule, self.location.href).href,
        wasm: new URL(onnxBinary, self.location.href).href,
      },
      piperData: new URL('piper_phonemize.data', voiceFolder).href,
      piperWasm: new URL('piper_phonemize.wasm', voiceFolder).href,
    },
  }).catch(error => {
    session = null
    throw error
  })
  return session
}

self.addEventListener('message', ({ data: { id, text, warmup } }) => {
  if (warmup) {
    void loadVoice().catch(() => {})
    return
  }
  latestRequest = id
  if (id == null) return
  pending = pending.then(async () => {
    if (id !== latestRequest) return
    try {
      const engine = await loadVoice()
      if (id !== latestRequest) return
      const audio = await (await engine.predict(text)).arrayBuffer()
      if (id === latestRequest) self.postMessage({ id, audio }, [audio])
    } catch {
      session = null
      if (id === latestRequest) self.postMessage({ id, error: true })
    }
  })
})
