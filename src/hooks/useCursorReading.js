import { useEffect, useEffectEvent } from 'react'

const readableElements = [
  'button', 'a[href]', 'input:not([type="hidden"])', 'select', 'textarea', 'label', 'summary',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'th', 'td', 'dt', 'dd', 'time',
  'figcaption', '[role="button"]', '[role="link"]',
].join(',')

function accessibleText(element) {
  const labelledBy = element.getAttribute('aria-labelledby')?.trim().split(/\s+/) ?? []
  const label = element.getAttribute('aria-label') ?? labelledBy
    .map(id => document.getElementById(id)?.textContent).filter(Boolean).join(' ')
  if (element.matches('input, select, textarea')) {
    const formLabel = label || Array.from(element.labels ?? [], item => item.innerText).join(' ')
    return formLabel || element.getAttribute('placeholder') || 'Campo de formulario'
  }
  return label || element.innerText || element.getAttribute('alt') || element.getAttribute('title') || ''
}

function readableItem(target) {
  if (!(target instanceof Element) || target.closest('[data-cursor-ignore]')) return null
  let element = target.closest(readableElements)
  if (!element) {
    element = target
    for (let depth = 0; depth < 3 && element; depth++, element = element.parentElement) {
      if (element.matches('img[alt]') || Array.from(element.childNodes).some(node =>
        node.nodeType === Node.TEXT_NODE && node.textContent.trim())) break
      if (depth === 2) return null
    }
  }
  if (!element || element.closest('[hidden], [aria-hidden="true"]')) return null
  const text = accessibleText(element).trim()
  return text ? { element, text } : null
}

export function useCursorReading({ enabled, pathname, read, stop, disable }) {
  const speak = useEffectEvent(read)
  const silence = useEffectEvent(stop)
  const turnOff = useEffectEvent(disable)

  useEffect(() => {
    if (!enabled) return
    let selection
    let timer
    let frame
    let pointer
    let animation
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const highlight = document.createElement('div')
    highlight.className = 'cursor-reading-highlight'
    highlight.setAttribute('aria-hidden', 'true')
    highlight.hidden = true
    document.body.append(highlight)

    function clear() {
      clearTimeout(timer)
      animation?.cancel()
      highlight.hidden = true
      if (selection) silence()
      selection = null
    }

    function select(target) {
      const item = readableItem(target)
      if (item?.element !== selection?.element || item?.text !== selection?.text) {
        clear()
        if (!item) return
        selection = item
        if (!reducedMotion.matches) {
          animation = highlight.animate([{ opacity: 0.45, scale: 1.015 }, { opacity: 1, scale: 1 }], {
            duration: 180,
            easing: 'ease-out',
          })
        }
        timer = setTimeout(() => {
          if (item.element.isConnected && !document.hidden) speak(item.text)
        }, 500)
      }
      if (item) {
        const { left, top, width, height } = item.element.getBoundingClientRect()
        Object.assign(highlight.style, {
          left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
        })
        highlight.hidden = false
      }
    }

    function updatePointer() {
      if (!pointer || frame != null) return
      frame = requestAnimationFrame(() => {
        frame = null
        if (pointer) select(document.elementFromPoint(pointer.x, pointer.y))
      })
    }

    function move(event) {
      if (event.pointerType === 'touch') return
      pointer = { x: event.clientX, y: event.clientY }
      updatePointer()
    }

    function leave() {
      pointer = null
      clear()
    }

    function focus(event) {
      pointer = null
      select(event.target)
    }

    function exit(event) {
      if (!event.relatedTarget) leave()
    }

    function escape(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      clear()
      turnOff()
    }

    document.addEventListener('pointermove', move, { capture: true, passive: true })
    document.addEventListener('pointerout', exit, true)
    document.addEventListener('focus', focus, true)
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', updatePointer, true)
    window.addEventListener('blur', leave)
    return () => {
      document.removeEventListener('pointermove', move, true)
      document.removeEventListener('pointerout', exit, true)
      document.removeEventListener('focus', focus, true)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', updatePointer, true)
      window.removeEventListener('blur', leave)
      if (frame != null) cancelAnimationFrame(frame)
      clear()
      highlight.remove()
    }
  }, [enabled, pathname])
}
