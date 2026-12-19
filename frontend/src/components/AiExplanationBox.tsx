import { Pause, Play, RotateCcw, Volume2 } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import type { AiExplanation, Language } from '../services/types'
import { Badge } from './ui'

const SPEECH_LOCALES: Record<Language, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  or: 'or-IN',
  pa: 'pa-IN',
}

interface InlineRun {
  text: string
  bold?: boolean
  italic?: boolean
  start: number
  end: number
}

interface FormattedBlock {
  kind: 'heading' | 'paragraph' | 'bullet' | 'numbered'
  marker?: string
  runs: InlineRun[]
}

function parseInlineRuns(
  raw: string,
  cursor: { pos: number },
): { runs: InlineRun[]; plain: string } {
  const runs: InlineRun[] = []
  let plain = ''
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const chunk = raw.slice(lastIndex, match.index)
      const start = cursor.pos
      cursor.pos += chunk.length
      runs.push({ text: chunk, start, end: cursor.pos })
      plain += chunk
    }
    const token = match[0]
    const isBold = token.startsWith('**')
    const inner = isBold ? token.slice(2, -2) : token.slice(1, -1)
    const start = cursor.pos
    cursor.pos += inner.length
    runs.push({ text: inner, bold: isBold, italic: !isBold, start, end: cursor.pos })
    plain += inner
    lastIndex = match.index + token.length
  }

  if (lastIndex < raw.length) {
    const chunk = raw.slice(lastIndex)
    const start = cursor.pos
    cursor.pos += chunk.length
    runs.push({ text: chunk, start, end: cursor.pos })
    plain += chunk
  }

  return { runs, plain }
}

function buildFormattedDocument(markdown: string): {
  blocks: FormattedBlock[]
  plainText: string
} {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: FormattedBlock[] = []
  const plainParts: string[] = []
  const cursor = { pos: 0 }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    if (plainParts.length > 0) {
      // Reserve newline separator so char offsets match spoken plainText exactly.
      cursor.pos += 1
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/)
    if (headingMatch) {
      const { runs, plain } = parseInlineRuns(headingMatch[1], cursor)
      blocks.push({ kind: 'heading', runs })
      plainParts.push(plain)
      continue
    }

    const bulletMatch = line.match(/^(?:[*+-]|•)\s+(.+)$/)
    if (bulletMatch) {
      const { runs, plain } = parseInlineRuns(bulletMatch[1], cursor)
      blocks.push({ kind: 'bullet', runs })
      plainParts.push(plain)
      continue
    }

    const numMatch = line.match(/^(\d+[.)])\s+(.+)$/)
    if (numMatch) {
      const { runs, plain } = parseInlineRuns(numMatch[2], cursor)
      blocks.push({ kind: 'numbered', marker: numMatch[1], runs })
      plainParts.push(plain)
      continue
    }

    const { runs, plain } = parseInlineRuns(line, cursor)
    blocks.push({ kind: 'paragraph', runs })
    plainParts.push(plain)
  }

  return { blocks, plainText: plainParts.join('\n') }
}

function renderRunWithHighlight(
  run: InlineRun,
  highlight: { start: number; end: number } | null,
) {
  let content: React.ReactNode = run.text
  if (highlight && highlight.end > run.start && highlight.start < run.end) {
    const relStart = Math.max(0, highlight.start - run.start)
    const relEnd = Math.min(run.text.length, highlight.end - run.start)
    const before = run.text.slice(0, relStart)
    const mid = run.text.slice(relStart, relEnd)
    const after = run.text.slice(relEnd)
    content = (
      <>
        {before}
        <mark className="rounded bg-amber-300/85 px-0.5 text-charcoal transition-colors dark:bg-amber-400/40 dark:text-white">
          {mid}
        </mark>
        {after}
      </>
    )
  }

  if (run.bold) return <strong className="font-bold text-charcoal">{content}</strong>
  if (run.italic) return <em className="italic">{content}</em>
  return <Fragment>{content}</Fragment>
}

function wordRangeAt(
  text: string,
  charIndex: number,
  charLength?: number,
): { start: number; end: number } {
  let safeStart = Math.max(0, Math.min(charIndex, text.length))
  while (safeStart < text.length && /\s/.test(text[safeStart])) {
    safeStart += 1
  }
  if (charLength && charLength > 0) {
    return { start: safeStart, end: Math.min(text.length, safeStart + charLength) }
  }
  let end = safeStart
  while (end < text.length && !/\s/.test(text[end])) {
    end += 1
  }
  return { start: safeStart, end: Math.max(safeStart + 1, end) }
}

interface SpeechChunk {
  text: string
  start: number
  end: number
}

function splitSpeechChunks(text: string, fromOffset = 0): SpeechChunk[] {
  const chunks: SpeechChunk[] = []
  const safeFrom = Math.max(0, Math.min(fromOffset, text.length))
  const sub = text.slice(safeFrom)
  const matcher = /[^.!?\u0964;\n]+(?:[.!?\u0964;]+|\n+|$)/g
  let match: RegExpExecArray | null
  while ((match = matcher.exec(sub)) !== null) {
    const raw = match[0]
    const leadingWs = raw.match(/^\s*/)?.[0].length ?? 0
    const trimmed = raw.trim()
    if (!trimmed) continue
    const start = safeFrom + match.index + leadingWs
    chunks.push({ text: trimmed, start, end: start + trimmed.length })
  }
  return chunks
}

function wordDurationMs(word: string, rate: number): number {
  const trimmed = word.trim()
  const baseChars = trimmed.length
  const punct = /[.!?\u0964]$/.test(trimmed)
    ? 220
    : /[,;:]$/.test(trimmed)
      ? 140
      : 0
  const rawMs = (baseChars * 48 + 90 + punct) / Math.max(0.5, rate)
  return Math.max(190, Math.min(680, Math.round(rawMs)))
}

export function AiExplanationBox({ explanation }: { explanation: AiExplanation }) {
  const { t, language } = useI18n()
  const { blocks, plainText } = useMemo(
    () => buildFormattedDocument(explanation.explanation),
    [explanation.explanation],
  )
  const [speechState, setSpeechState] = useState<'idle' | 'speaking' | 'paused'>('idle')
  const [highlight, setHighlight] = useState<{ start: number; end: number } | null>(null)
  const [speechUnavailable, setSpeechUnavailable] = useState(false)

  const sessionIdRef = useRef(0)
  const boundarySeenRef = useRef(false)
  const fallbackTimerRef = useRef<number | null>(null)
  const currentOffsetRef = useRef(0)
  const pausedOffsetRef = useRef(0)

  const clearFallbackTimer = () => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
  }

  useEffect(() => {
    const sid = sessionIdRef
    return () => {
      sid.current += 1
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current)
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [explanation.explanation, language])

  function startChunkFallbackTimer(chunk: SpeechChunk, rate: number, sessionId: number) {
    clearFallbackTimer()
    const matches = Array.from(chunk.text.matchAll(/\S+/g)).map((m) => ({
      text: m[0],
      start: chunk.start + (m.index ?? 0),
      end: chunk.start + (m.index ?? 0) + m[0].length,
    }))
    if (matches.length === 0) return

    let idx = 0
    const step = () => {
      if (sessionIdRef.current !== sessionId || boundarySeenRef.current) {
        clearFallbackTimer()
        return
      }
      if (idx >= matches.length) {
        clearFallbackTimer()
        return
      }
      const word = matches[idx]
      currentOffsetRef.current = word.start
      setHighlight({ start: word.start, end: word.end })
      idx += 1
      if (idx < matches.length) {
        fallbackTimerRef.current = window.setTimeout(step, wordDurationMs(word.text, rate))
      }
    }
    step()
  }

  function startSpeakingFrom(offset: number) {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      setSpeechUnavailable(true)
      return
    }
    setSpeechUnavailable(false)

    const sessionId = ++sessionIdRef.current
    clearFallbackTimer()
    window.speechSynthesis.cancel()

    const chunks = splitSpeechChunks(plainText, offset)
    if (chunks.length === 0) {
      pausedOffsetRef.current = 0
      currentOffsetRef.current = 0
      setSpeechState('idle')
      setHighlight(null)
      return
    }

    const locale = SPEECH_LOCALES[language] ?? 'en-IN'
    const langPrefix = locale.split('-')[0].toLowerCase()
    const rate = 0.96
    const voices = window.speechSynthesis.getVoices?.() ?? []
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix))

    setSpeechState('speaking')

    const speakChunk = (chunkIndex: number) => {
      if (sessionIdRef.current !== sessionId) return
      if (chunkIndex >= chunks.length) {
        clearFallbackTimer()
        pausedOffsetRef.current = 0
        currentOffsetRef.current = 0
        setSpeechState('idle')
        setHighlight(null)
        return
      }

      const chunk = chunks[chunkIndex]
      boundarySeenRef.current = false
      currentOffsetRef.current = chunk.start

      const utterance = new SpeechSynthesisUtterance(chunk.text)
      utterance.lang = locale
      utterance.rate = rate
      if (matchedVoice) {
        utterance.voice = matchedVoice
      }

      utterance.onstart = () => {
        if (sessionIdRef.current !== sessionId) return
        if (!boundarySeenRef.current) {
          startChunkFallbackTimer(chunk, rate, sessionId)
        }
      }

      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (sessionIdRef.current !== sessionId) return
        boundarySeenRef.current = true
        clearFallbackTimer()
        if (typeof event.charIndex === 'number') {
          const localRange = wordRangeAt(chunk.text, event.charIndex, event.charLength)
          const globalStart = chunk.start + localRange.start
          const globalEnd = chunk.start + localRange.end
          currentOffsetRef.current = globalStart
          setHighlight({ start: globalStart, end: globalEnd })
        }
      }

      utterance.onend = () => {
        if (sessionIdRef.current !== sessionId) return
        clearFallbackTimer()
        speakChunk(chunkIndex + 1)
      }

      utterance.onerror = () => {
        if (sessionIdRef.current !== sessionId) return
        clearFallbackTimer()
        pausedOffsetRef.current = 0
        currentOffsetRef.current = 0
        setSpeechState('idle')
        setHighlight(null)
      }

      startChunkFallbackTimer(chunk, rate, sessionId)
      window.speechSynthesis.speak(utterance)
    }

    speakChunk(0)
  }

  function handlePlayPause() {
    if (speechState === 'idle') {
      pausedOffsetRef.current = 0
      currentOffsetRef.current = 0
      startSpeakingFrom(0)
      return
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    if (speechState === 'speaking') {
      pausedOffsetRef.current = currentOffsetRef.current
      sessionIdRef.current += 1
      clearFallbackTimer()
      window.speechSynthesis.cancel()
      setSpeechState('paused')
    } else if (speechState === 'paused') {
      startSpeakingFrom(pausedOffsetRef.current)
    }
  }

  function handleRestart() {
    pausedOffsetRef.current = 0
    currentOffsetRef.current = 0
    startSpeakingFrom(0)
  }

  const label = explanation.ai_generated ? t('ai.aiLabel') : t('ai.demoLabel')
  const sourceText = explanation.ai_generated ? t('ai.sourceLabel') : t('ai.demoSourceLabel')

  return (
    <div className="mt-4 rounded-2xl border border-cream-300 bg-cream-100/90 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-cream-300/80 pb-3">
        <Badge tone={explanation.ai_generated ? 'blue' : 'amber'}>{label}</Badge>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePlayPause}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-forest-300 bg-surface px-3 py-1.5 text-xs font-semibold text-forest-800 shadow-xs transition-all hover:bg-forest-50 active:scale-95"
          >
            {speechState === 'speaking' ? (
              <Pause size={14} aria-hidden="true" />
            ) : speechState === 'paused' ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Volume2 size={14} aria-hidden="true" />
            )}
            {speechState === 'speaking'
              ? t('ai.speechPause')
              : speechState === 'paused'
                ? t('ai.speechResume')
                : t('ai.speechPlay')}
          </button>
          <button
            type="button"
            onClick={handleRestart}
            aria-label={t('ai.speechRestart')}
            title={t('ai.speechRestart')}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-cream-300 bg-surface px-2.5 py-1.5 text-xs font-semibold text-charcoal shadow-xs transition-all hover:border-forest-300 hover:bg-forest-50 active:scale-95"
          >
            <RotateCcw size={13} aria-hidden="true" />
            {t('ai.speechRestart')}
          </button>
        </div>
      </div>

      {speechUnavailable ? (
        <p className="mt-2 text-xs font-medium text-amber-700">{t('ai.speechUnsupported')}</p>
      ) : null}

      <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-charcoal">
        {blocks.map((block, index) => {
          if (block.kind === 'heading') {
            return (
              <h4 key={index} className="pt-1 text-base font-bold text-forest-900">
                {block.runs.map((run, rIdx) => (
                  <Fragment key={rIdx}>{renderRunWithHighlight(run, highlight)}</Fragment>
                ))}
              </h4>
            )
          }
          if (block.kind === 'bullet') {
            return (
              <div key={index} className="flex items-start gap-2 pl-1">
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-600"
                  aria-hidden="true"
                />
                <p className="flex-1">
                  {block.runs.map((run, rIdx) => (
                    <Fragment key={rIdx}>{renderRunWithHighlight(run, highlight)}</Fragment>
                  ))}
                </p>
              </div>
            )
          }
          if (block.kind === 'numbered') {
            return (
              <div key={index} className="flex items-start gap-2 pl-1">
                <span className="shrink-0 font-bold text-forest-800">{block.marker}</span>
                <p className="flex-1">
                  {block.runs.map((run, rIdx) => (
                    <Fragment key={rIdx}>{renderRunWithHighlight(run, highlight)}</Fragment>
                  ))}
                </p>
              </div>
            )
          }
          return (
            <p key={index}>
              {block.runs.map((run, rIdx) => (
                <Fragment key={rIdx}>{renderRunWithHighlight(run, highlight)}</Fragment>
              ))}
            </p>
          )
        })}
      </div>

      <p className="mt-3 border-t border-cream-300/70 pt-2.5 text-xs text-muted">{sourceText}</p>
    </div>
  )
}
