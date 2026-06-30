// Markdown rendering for the "Next steps" / notes sections, including uniform
// "done" detection across the conventions used in notes.md files.
// UMD: window.CSMMarkdown in the renderer, require() in jest. Pure, no DOM.
// Depends on CSMFormatters.escapeHtml (loaded first in the renderer; required here).
(function (root, factory) {
  const F = (typeof module !== 'undefined' && module.exports)
    ? require('./formatters')
    : root.CSMFormatters
  const api = factory(F)
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.CSMMarkdown = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function (F) {
  const escapeHtml = F.escapeHtml
  const DATE_RE = /\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?(?:\s*UTC)?/

  function applyEmphasis(seg) {
    return seg
      .replace(/~~(.*?)~~/g, '<s>$1</s>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      // Single-asterisk italic — after bold so `**` is already consumed. (No `_italic_`:
      // it would wreck snake_case identifiers like `team_field`.)
      .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
  }

  // Inline code follows CommonMark's variable-length rule: a span opens on a run of N
  // backticks and closes on the next run of EXACTLY N, so its content may contain
  // shorter runs (e.g. ``a `b` c``). One leading + trailing space is stripped when the
  // content both begins and ends with a space. Emphasis applies only OUTSIDE spans, so
  // *, **, ~~ stay literal inside code. (Input is HTML-escaped by the caller; escapeHtml
  // leaves backticks untouched, so we scan them here.)
  function applyInlineMarkdown(text) {
    let out = ''
    let i = 0
    const n = text.length
    while (i < n) {
      if (text[i] !== '`') {                       // plain run → emphasis
        let j = i
        while (j < n && text[j] !== '`') j++
        out += applyEmphasis(text.slice(i, j))
        i = j
        continue
      }
      let j = i                                    // measure the opening backtick run
      while (j < n && text[j] === '`') j++
      const len = j - i
      let k = j                                    // find a closing run of EXACTLY len
      let close = -1
      while (k < n) {
        if (text[k] === '`') {
          let m = k
          while (m < n && text[m] === '`') m++
          if (m - k === len) { close = k; break }
          k = m                                    // a different-length run is content
        } else { k++ }
      }
      if (close === -1) {                          // unmatched → the run is literal text
        out += text.slice(i, j)
        i = j
        continue
      }
      let content = text.slice(j, close)
      if (content.length >= 2 && content[0] === ' ' && content[content.length - 1] === ' ' && /[^ ]/.test(content)) {
        content = content.slice(1, -1)             // strip the CommonMark padding spaces
      }
      out += `<code>${content}</code>`
      i = close + len
    }
    return out
  }

  // Uniform "done" rendering for a step written as `~~text~~ — **done** 2026-05-27`,
  // `Text — done <date>`, `DONE: text`, or `**done**`. Returns inner HTML, or null
  // if the content is not a completed step.
  function doneInner(content, strike = true) {
    const isDone =
      /^\s*DONE\b[:.\-–—\s]/i.test(content) ||
      /~~.+?~~/.test(content) ||
      /[—–-]\s*\*{0,2}done\b/i.test(content) ||
      /\*\*done\*\*/i.test(content)
    if (!isDone) return null

    let rest = content.replace(/^\s*DONE\b[:.\-–—\s]+/i, '')
    const dateM = rest.match(DATE_RE)
    const date = dateM ? dateM[0].trim() : null
    if (dateM) rest = rest.replace(dateM[0], '')
    rest = rest
      .replace(/[—–-]?\s*\*{0,2}done\*{0,2}/i, '')
      .replace(/~~/g, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([.,;])/g, '$1')
      .replace(/^[\s—–-]+|[\s—–-]+$/g, '')
      .trim()

    const body = applyInlineMarkdown(escapeHtml(rest))
    return `<span class="done-tag">✓ done</span> ${strike ? `<s>${body}</s>` : body}` +
      (date ? ` <span class="done-date">${escapeHtml(date)}</span>` : '')
  }

  // { cls, html } for a list item / paragraph. `detectDone` enables the notes.md
  // "done step" rendering (✓ + strikethrough); off for arbitrary prose (e.g. message
  // previews) where a line mentioning "done" must not be struck through.
  function renderItemContent(content, detectDone = true, strikeDone = true) {
    const done = detectDone ? doneInner(content, strikeDone) : null
    return done !== null
      ? { cls: ' class="step-done"', html: done }
      : { cls: '', html: applyInlineMarkdown(escapeHtml(content)) }
  }

  function renderMarkdown(raw, opts) {
    if (!raw) return ''
    const detectDone = !(opts && opts.detectDone === false)
    const strikeDone = !(opts && opts.strikeDone === false)
    const lines = raw.split('\n')
    const out = []
    let inOl = false
    let inUl = false
    let inFence = false
    let fence = []
    const closeUl = () => { if (inUl) { out.push('</ul>'); inUl = false } }
    const closeOl = () => { if (inOl) { out.push('</ol>'); inOl = false } }
    // Fenced code block: lines between ``` markers, rendered verbatim (escaped, no
    // inline markdown). The opening fence's language hint (```yaml) is ignored.
    const flushFence = () => { out.push(`<pre><code>${escapeHtml(fence.join('\n'))}</code></pre>`); fence = []; inFence = false }

    for (const line of lines) {
      const isFenceMarker = /^\s*```/.test(line)
      if (inFence) {
        if (isFenceMarker) flushFence()   // closing fence
        else fence.push(line)
        continue
      }
      if (isFenceMarker) { closeUl(); closeOl(); inFence = true; fence = []; continue }   // opening fence
      const numberedMatch = line.match(/^(\d+)\. (.*)/)
      const subBulletMatch = line.match(/^ {2,}- (.*)/)
      if (numberedMatch) {
        closeUl()
        if (!inOl) { out.push('<ol>'); inOl = true }
        const { cls, html } = renderItemContent(numberedMatch[2], detectDone, strikeDone)
        out.push(`<li${cls}>${html}</li>`)
      } else if (subBulletMatch) {
        if (!inUl) { out.push('<ul>'); inUl = true }
        const { cls, html } = renderItemContent(subBulletMatch[1], detectDone, strikeDone)
        out.push(`<li${cls}>${html}</li>`)
      } else {
        closeUl()
        closeOl()
        if (line.trim()) {
          const { cls, html } = renderItemContent(line, detectDone, strikeDone)
          out.push(`<p${cls}>${html}</p>`)
        }
      }
    }
    closeUl()
    closeOl()
    if (inFence) flushFence()   // unterminated fence (e.g. a clipped message) — render what we have
    return out.join('')
  }

  return { applyInlineMarkdown, doneInner, renderItemContent, renderMarkdown, DATE_RE }
})
