const ignored = 'script, style, code, pre, textarea, [translate="no"], option:not([value])'
const attributes = ['alt', 'aria-label', 'placeholder', 'title']

export function translatePage(root, translator, onError) {
  const controller = new AbortController()
  const records = new Map()
  const cache = new Map()
  let frame
  let translating = false

  function add(node, attribute, entries) {
    const read = attribute ? () => node.getAttribute(attribute) : () => node.data
    const write = attribute ? value => node.setAttribute(attribute, value) : value => { node.data = value }
    const value = read()
    const fields = records.get(node)
    const previous = fields?.get(attribute)
    if (previous && value === previous.english) return
    fields?.delete(attribute)
    if (!value || !/\p{L}/u.test(value) || /^\s*(RutaSegura CR|Ruti)\s*$/u.test(value)) return
    entries.push({ node, attribute, read, write, value })
  }

  async function update() {
    frame = undefined
    if (translating || controller.signal.aborted) return
    translating = true
    const entries = []
    for (const node of records.keys()) {
      if (!root.contains(node)) records.delete(node)
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node
      if (!element || element.closest(ignored)) continue
      if (node.nodeType === Node.TEXT_NODE) add(node, null, entries)
      else for (const attribute of attributes) {
        if (node.hasAttribute(attribute)) add(node, attribute, entries)
      }
    }
    try {
      for (const { node, attribute, read, write, value } of entries) {
        if (controller.signal.aborted) return
        if (!root.contains(node) || read() !== value) continue
        const key = value.trim()
        if (!cache.has(key)) {
          const translated = await translator.translate(key, { signal: controller.signal })
          cache.set(key, translated)
        }
        if (controller.signal.aborted || read() !== value || !root.contains(node)) continue
        const english = value.replace(key, () => cache.get(key))
        if (english === value) continue
        if (!records.has(node)) records.set(node, new Map())
        records.get(node).set(attribute, { value, english, read, write })
        write(english)
      }
    } catch {
      if (!controller.signal.aborted) onError()
    } finally {
      translating = false
      if (!controller.signal.aborted) schedule()
    }
  }

  let dirty = true
  const observer = new MutationObserver(() => {
    dirty = true
    schedule()
  })
  function schedule() {
    if (!dirty || translating || frame !== undefined) return
    frame = requestAnimationFrame(() => {
      dirty = false
      void update()
    })
  }
  observer.observe(root, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes,
  })
  schedule()

  return () => {
    controller.abort()
    observer.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
    for (const fields of records.values()) {
      for (const { value, english, read, write } of fields.values()) {
        if (read() === english) write(value)
      }
    }
  }
}
