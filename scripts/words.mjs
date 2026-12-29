// The sentences of the screens. Dutch is the source; ui/words.ts holds the other
// languages. Run "npm run words" to see what still needs a translation and
// what no screen uses any more. The test uses the same list.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

export function sentences(root = process.cwd()) {
  const found = new Set()
  for (const name of readdirSync(join(root, 'ui'))) {
    if (!/\.tsx?$/.test(name) || name === 'words.ts') continue
    const file = ts.createSourceFile(name, readFileSync(join(root, 'ui', name), 'utf8'), ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visit = node => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
        const [first] = node.arguments
        if (first && ts.isStringLiteralLike(first)) found.add(first.text)
        else if (name !== 'text.ts') throw Error(name + ': t() needs a plain sentence, got ' + node.getText(file).slice(0, 80))
      }
      ts.forEachChild(node, visit)
    }
    visit(file)
  }
  return [...found]
}
if (process.argv[1]?.endsWith('words.mjs')) {
  const { words } = await import('../ui/words.ts'), used = sentences()
  const missing = used.filter(s => !words[s]), unused = Object.keys(words).filter(s => !used.includes(s))
  for (const s of missing) console.log('missing', JSON.stringify(s))
  for (const s of unused) console.log('unused ', JSON.stringify(s))
  console.log(used.length + ' sentences, ' + missing.length + ' without translation, ' + unused.length + ' unused')
}
