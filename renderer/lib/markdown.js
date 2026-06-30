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

  // Extract inline code spans first, leaving an opaque placeholder, THEN apply emphasis
  // to the whole string, THEN restore. This lets emphasis span ACROSS a code span
  // (**`bold code`**, *`x`*) while markdown inside code stays literal. Code spans use
  // CommonMark's variable-length rule: a span opens on a run of N backticks and closes
  // on the next run of EXACTLY N, so the content may hold shorter runs (``a `b` c``);
  // one leading+trailing padding space is stripped. Placeholders are Private-Use chars
  // (U+E000/E001) — never present in the HTML-escaped input and not markdown chars, so
  // the emphasis passes treat them as opaque. (Input is HTML-escaped by the caller.)
  const PH_OPEN = String.fromCharCode(0xE000)
  const PH_CLOSE = String.fromCharCode(0xE001)
  const PH_RE = new RegExp(PH_OPEN + '(\\d+)' + PH_CLOSE, 'g')

  function extractCodeSpans(text, codes) {
    let out = ''
    let i = 0
    const n = text.length
    while (i < n) {
      if (text[i] !== '`') {
        let j = i
        while (j < n && text[j] !== '`') j++
        out += text.slice(i, j)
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
      out += PH_OPEN + (codes.push(content) - 1) + PH_CLOSE
      i = close + len
    }
    return out
  }

  function applyInlineMarkdown(text) {
    const codes = []
    const t = extractCodeSpans(text, codes)
      // Links: [text](url), http(s) only. Rendered as a data-url anchor (NO href) so the
      // app's existing delegated handler opens it via open_external (which re-validates),
      // with no in-app navigation and no javascript:/data: scheme risk. URL + text are
      // already HTML-escaped by the caller. Done before emphasis so link TEXT can be
      // emphasized. (A literal "[x](url)" inside `code` is safe — code is already a
      // placeholder here.)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a class="md-link" data-url="$2">$1</a>')
      // Emphasis content must be flanked by a non-space, non-delimiter char (CommonMark)
      // so stray delimiters like `2 * 3` or `** x **` (spaced) stay literal. The boundary
      // class excludes the delimiter itself + whitespace; the interior may hold anything.
      .replace(/~~([^~\s](?:.*?[^~\s])?)~~/g, '<s>$1</s>')
      .replace(/\*\*([^*\s\n](?:.*?[^*\s\n])?)\*\*/g, '<strong>$1</strong>')
      // Single-asterisk italic — after bold so `**` is already consumed. (No `_italic_`:
      // it would wreck snake_case identifiers like `team_field`.)
      .replace(/\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*/g, '<em>$1</em>')
    return t.replace(PH_RE, (_, x) => `<code>${codes[+x]}</code>`)
  }

  // Uniform "done" rendering for a step written as `~~text~~ — **done** 2026-05-27`,
  // `Text — done <date>`, `DONE: text`, or `**done**`. Returns inner HTML, or null
  // if the content is not a completed step.
  function doneInner(content, strike = true, tildeDone = true) {
    const isDone =
      /^\s*DONE\b[:.\-–—\s]/i.test(content) ||
      // Bare ~~struck~~ = a completed step is a NOTES convention; in prose (previews)
      // ~~…~~ is just strikethrough, so this clause is gated by tildeDone.
      (tildeDone && /~~.+?~~/.test(content)) ||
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
  function renderItemContent(content, detectDone = true, strikeDone = true, tildeDone = true) {
    const done = detectDone ? doneInner(content, strikeDone, tildeDone) : null
    return done !== null
      ? { cls: ' class="step-done"', html: done }
      : { cls: '', html: applyInlineMarkdown(escapeHtml(content)) }
  }

  function renderMarkdown(raw, opts) {
    if (!raw) return ''
    const detectDone = !(opts && opts.detectDone === false)
    const strikeDone = !(opts && opts.strikeDone === false)
    const tildeDone = !(opts && opts.tildeDone === false)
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
        const { cls, html } = renderItemContent(numberedMatch[2], detectDone, strikeDone, tildeDone)
        out.push(`<li${cls}>${html}</li>`)
      } else if (subBulletMatch) {
        if (!inUl) { out.push('<ul>'); inUl = true }
        const { cls, html } = renderItemContent(subBulletMatch[1], detectDone, strikeDone, tildeDone)
        out.push(`<li${cls}>${html}</li>`)
      } else {
        closeUl()
        closeOl()
        if (line.trim()) {
          const { cls, html } = renderItemContent(line, detectDone, strikeDone, tildeDone)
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
