import { useEffect, useMemo, useState } from 'react'
import type { TypingContext } from '../functions/typingDelay'

type UseTypewriterSequenceOptions = {
  enabled: boolean
  getCharDelay?: (ctx: TypingContext) => number
  getLinePause?: (lineIndex: number, lineCount: number) => number
  defaultCharMs?: number
  defaultLinePauseMs?: number
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function useTypewriterSequence(
  lines: string[],
  {
    enabled,
    getCharDelay,
    getLinePause,
    defaultCharMs = 20,
    defaultLinePauseMs = 220,
  }: UseTypewriterSequenceOptions,
) {
  const [lineIndex, setLineIndex] = useState(0)
  const [charIndex, setCharIndex] = useState(0)
  const [active, setActive] = useState(false)

  useEffect(() => {
    if (!enabled) return

    if (prefersReducedMotion()) {
      setActive(true)
      setLineIndex(Math.max(0, lines.length - 1))
      setCharIndex(lines[lines.length - 1]?.length ?? 0)
      return
    }

    setActive(true)
  }, [enabled, lines])

  useEffect(() => {
    if (!active || !enabled) return
    if (prefersReducedMotion()) return
    if (lineIndex >= lines.length) return

    const current = lines[lineIndex] ?? ''
    if (charIndex < current.length) {
      const char = current[charIndex] ?? ''
      const delay =
        getCharDelay?.({
          lineIndex,
          charIndex,
          char,
          line: current,
          lineCount: lines.length,
        }) ?? defaultCharMs

      const id = window.setTimeout(() => setCharIndex((c) => c + 1), delay)
      return () => window.clearTimeout(id)
    }

    if (lineIndex < lines.length - 1) {
      const pause =
        getLinePause?.(lineIndex, lines.length) ?? defaultLinePauseMs
      const id = window.setTimeout(() => {
        setLineIndex((i) => i + 1)
        setCharIndex(0)
      }, pause)
      return () => window.clearTimeout(id)
    }
  }, [
    active,
    enabled,
    lineIndex,
    charIndex,
    lines,
    getCharDelay,
    getLinePause,
    defaultCharMs,
    defaultLinePauseMs,
  ])

  const displayed = useMemo(
    () =>
      lines.map((line, i) => {
        if (!active) return ''
        if (i < lineIndex) return line
        if (i === lineIndex) return line.slice(0, charIndex)
        return ''
      }),
    [active, lines, lineIndex, charIndex],
  )

  const lastLen = lines[lines.length - 1]?.length ?? 0
  const done = active && lineIndex >= lines.length - 1 && charIndex >= lastLen
  const activeLine = !active || done ? -1 : lineIndex

  return { displayed, activeLine, done }
}
