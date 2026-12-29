import test from 'node:test'
import assert from 'node:assert/strict'
import { sentences } from '../scripts/words.mjs'
import { words } from '../ui/words'

const marks = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join()
test('every sentence on the screens exists in English, German and French', () => {
  const used: string[] = sentences()
  assert.ok(used.length > 800)
  assert.deepEqual(used.filter(s => !words[s]), [], 'missing')
  assert.deepEqual(Object.keys(words).filter(s => !used.includes(s)), [], 'unused')
})
test('translations keep the placeholders and the plural of the Dutch sentence', () => {
  for (const [dutch, list] of Object.entries(words)) {
    assert.equal(list.length, 3, dutch)
    const forms = dutch.split('|')
    assert.ok(forms.length < 3, dutch)
    for (const text of list) {
      assert.ok(text.trim() === text && text, dutch + ' → ' + text)
      assert.equal(text.split('|').length, forms.length, dutch + ' → ' + text)
      assert.equal(marks(text), marks(dutch), dutch + ' → ' + text)
      // Each form on its own must still be able to show the number.
      if (forms.length === 2) for (const [i, form] of text.split('|').entries()) assert.equal(marks(form), marks(forms[i]), dutch + ' → ' + form)
      // A question stays a question, a sentence stays a sentence.
      if (/[?]$/.test(dutch)) assert.match(text, /[?]$/, dutch + ' → ' + text)
      if (/[a-z]\.$/.test(dutch) && dutch.includes(' ')) assert.match(text, /[.!]$/, dutch + ' → ' + text)
    }
  }
})
