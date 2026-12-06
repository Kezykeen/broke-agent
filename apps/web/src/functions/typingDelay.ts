export type TypingContext = {
  lineIndex: number
  charIndex: number
  char: string
  line: string
  lineCount: number
}

/** Human-ish delays for a shell-style status dump. */
export function shellTypingCharDelay({
  lineIndex,
  charIndex,
  char,
  line,
}: TypingContext): number {
  // Command: typed carefully, with hangs after `$` and the binary name
  if (lineIndex === 0) {
    if (charIndex === 0) return 40
    if (charIndex === 1) return 150
    if (char === ' ') return 75
    const soFar = line.slice(0, charIndex + 1)
    if (soFar.endsWith('broke-agent')) return 160
    if (soFar.endsWith('status')) return 40
    return 24 + (charIndex % 4 === 0 ? 14 : 0)
  }

  // Final acknowledgement
  if (line.startsWith('ok')) {
    if (char === '·') return 180
    if (char === ' ') return 55
    return 30
  }

  // Status rows: labels steady, dots sprint, values land with a beat
  if (char === '.') return 6
  if (char === ' ') return 36

  const valueStart = line.lastIndexOf(' ') + 1
  if (charIndex === valueStart) return 100
  if (charIndex > valueStart) return 26

  return 16
}

export function shellTypingLinePause(lineIndex: number, lineCount: number): number {
  if (lineIndex === 0) return 560 // command "running"
  if (lineIndex === lineCount - 2) return 360 // breath before ok
  return 95
}
