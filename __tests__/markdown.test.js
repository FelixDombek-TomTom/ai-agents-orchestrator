const M = require('../renderer/lib/markdown')

describe('applyInlineMarkdown', () => {
  it('renders strike, bold, code', () => {
    expect(M.applyInlineMarkdown('~~a~~ **b** `c`')).toBe('<s>a</s> <strong>b</strong> <code>c</code>')
  })
})

describe('doneInner — detects completed steps', () => {
  it('strikethrough + **done** + date', () => {
    const r = M.doneInner('~~Native unit tests on PR #4870~~ — **done** 2026-05-27.')
    expect(r).toContain('done-tag')
    expect(r).toContain('<s>Native unit tests on PR #4870.</s>')
    expect(r).toContain('2026-05-27')
  })
  it('plain "— done <date>" without markdown', () => {
    const r = M.doneInner('Native unit tests on PR #4870 — done 2026-05-27.')
    expect(r).toContain('<s>Native unit tests on PR #4870.</s>')
    expect(r).toContain('2026-05-27')
  })
  it('DONE: prefix, no date', () => {
    const r = M.doneInner('DONE: local native test + mutation-check (race proven fixed A+B).')
    expect(r).toContain('<s>local native test + mutation-check (race proven fixed A+B).</s>')
    expect(r).not.toContain('done-date')
  })
  it('mid-line done with UTC datetime + trailing hash', () => {
    const r = M.doneInner('PR #4870 merged on main — done 2026-05-28 17:46 UTC as 9966a363f.')
    expect(r).toContain('2026-05-28 17:46 UTC')
    expect(r).toContain('merged on main')
  })
})

describe('doneInner — leaves real TODOs alone', () => {
  it('a normal todo returns null', () => {
    expect(M.doneInner('Create dedicated bug ticket, set Implements: to it.')).toBeNull()
  })
  it('"File separate ticket" returns null', () => {
    expect(M.doneInner('File separate ticket for issue #3 (AssetFetcher double-thread crash).')).toBeNull()
  })
})

describe('renderMarkdown', () => {
  it('renders a numbered list', () => {
    const html = M.renderMarkdown('1. first\n2. second')
    expect(html).toBe('<ol><li>first</li><li>second</li></ol>')
  })
  it('renders sub-bullets as a ul', () => {
    const html = M.renderMarkdown('  - a\n  - b')
    expect(html).toBe('<ul><li>a</li><li>b</li></ul>')
  })
  it('renders plain lines as paragraphs', () => {
    expect(M.renderMarkdown('hello world')).toBe('<p>hello world</p>')
  })
  it('marks a done numbered item with step-done class', () => {
    const html = M.renderMarkdown('1. ~~ship it~~ — **done** 2026-06-01')
    expect(html).toContain('<li class="step-done">')
    expect(html).toContain('done-tag')
  })
  it('escapes HTML in content (no XSS)', () => {
    const html = M.renderMarkdown('1. <img src=x onerror=alert(1)>')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
  })
  it('returns empty string for empty input', () => {
    expect(M.renderMarkdown('')).toBe('')
  })
  it('renders single-asterisk italic (without eating bold)', () => {
    expect(M.renderMarkdown('an *italic* word')).toBe('<p>an <em>italic</em> word</p>')
    expect(M.renderMarkdown('**bold** and *it*')).toBe('<p><strong>bold</strong> and <em>it</em></p>')
  })
  it('does NOT italicize snake_case underscores', () => {
    expect(M.renderMarkdown('team_and_communities_field')).toBe('<p>team_and_communities_field</p>')
  })
  it('detectDone:false leaves a "done" line un-struck (message preview)', () => {
    const html = M.renderMarkdown('- done with the migration', { detectDone: false })
    expect(html).not.toContain('done-tag')
    expect(html).not.toContain('<s>')
  })
  it('detectDone still strikes a done step by default (notes)', () => {
    const html = M.renderMarkdown('DONE: ship it')
    expect(html).toContain('done-tag')
    expect(html).toContain('<s>')
  })
  it('strikeDone:false keeps the green done mark but drops the strikethrough (preview)', () => {
    const html = M.renderMarkdown('DONE: ship it', { strikeDone: false })
    expect(html).toContain('done-tag')
    expect(html).not.toContain('<s>')
  })
  it('keeps asterisks literal inside inline code', () => {
    expect(M.renderMarkdown('`a *b* c`')).toBe('<p><code>a *b* c</code></p>')
    expect(M.renderMarkdown('`*literal*`')).toBe('<p><code>*literal*</code></p>')
  })
  it('renders emphasis OUTSIDE code while leaving code spans literal', () => {
    expect(M.renderMarkdown('*i* then `*x*` then **b**'))
      .toBe('<p><em>i</em> then <code>*x*</code> then <strong>b</strong></p>')
  })
  it('supports CommonMark variable-length backtick spans (literal backtick inside)', () => {
    expect(M.renderMarkdown('`` `x` ``')).toBe('<p><code>`x`</code></p>')        // padding stripped
    expect(M.renderMarkdown('``a `b` c``')).toBe('<p><code>a `b` c</code></p>')  // inner shorter run is content
  })
  it('treats an unmatched backtick run as literal text', () => {
    expect(M.renderMarkdown('a ` b')).toBe('<p>a ` b</p>')
  })
  it('renders a fenced code block verbatim (language hint ignored, no inline markdown)', () => {
    const html = M.renderMarkdown('```yaml\nteam: **x** `y`\nkey: val\n```')
    expect(html).toBe('<pre><code>team: **x** `y`\nkey: val</code></pre>')
  })
  it('escapes HTML inside a fenced code block', () => {
    const html = M.renderMarkdown('```\n<img src=x onerror=alert(1)>\n```')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
  })
  it('preserves literal backticks inside a fenced code block', () => {
    expect(M.renderMarkdown('```\nlet s = `hi`\narr = [`a`, `b`]\n```'))
      .toBe('<pre><code>let s = `hi`\narr = [`a`, `b`]</code></pre>')
  })
  it('still renders an unterminated fence (clipped message)', () => {
    expect(M.renderMarkdown('```\nhalf a block')).toBe('<pre><code>half a block</code></pre>')
  })
  it('keeps rendering markdown after a closed fence', () => {
    expect(M.renderMarkdown('```\ncode\n```\n**after**')).toBe('<pre><code>code</code></pre><p><strong>after</strong></p>')
  })
})
