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

  function applyInlineMarkdown(text) {
    // Split on inline-code spans and apply emphasis only to the non-code parts, so
    // *, **, ~~ inside `backticks` stay literal. (Content is HTML-escaped by the caller.)
    return text.split(/(`[^`]+`)/g).map((seg) => {
      if (seg.length > 1 && seg.startsWith('`') && seg.endsWith('`')) {
        return `<code>${seg.slice(1, -1)}</code>`
      }
      return seg
        .replace(/~~(.*?)~~/g, '<s>$1</s>')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        // Single-asterisk italic — after bold so `**` is already consumed. (No `_italic_`:
        // it would wreck snake_case identifiers like `team_field`.)
        .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
    }).join('')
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
