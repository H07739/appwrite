import ts from 'typescript'
import { arDictionary } from '../src/lib/i18n/dictionaries/ar'

const sourceDir = new URL('../src/', import.meta.url).pathname
const placeholders = /\$?\{[^{}\n]+\}|%[sd]/g
const errors = new Set<string>()
const definitions = new Map<string, { file: string; value: string }>()

for (const [key, value] of Object.entries(arDictionary)) {
  const sourcePlaceholders = (key.match(placeholders) ?? []).sort()
  const translatedPlaceholders = (value.match(placeholders) ?? []).sort()
  if (
    JSON.stringify(sourcePlaceholders) !==
    JSON.stringify(translatedPlaceholders)
  ) {
    errors.add(`Interpolation changed in ${JSON.stringify(key)}`)
  }
  if (
    !value.trim() ||
    /Z\s*X\s*Q\s*\d/i.test(value) ||
    /([.؟:_\u064b-\u065f])\1{6}/u.test(value)
  ) {
    errors.add(`Invalid Arabic translation for ${JSON.stringify(key)}`)
  }
}

for await (const file of new Bun.Glob('**/*.{ts,tsx}').scan({
  cwd: sourceDir,
})) {
  if (file === 'routeTree.gen.ts') continue
  const isArabicDictionary =
    file.startsWith('lib/i18n/dictionaries/ar/') ||
    file === 'lib/i18n/messages/sign-in-ar.ts'
  if (file.startsWith('lib/i18n/dictionaries/') && !isArabicDictionary) continue
  const contents = await Bun.file(`${sourceDir}${file}`).text()
  if (!isArabicDictionary && !/\b(?:t|translate)\s*\(/.test(contents)) continue
  const parsed = ts.createSourceFile(
    file,
    contents,
    ts.ScriptTarget.Latest,
    true,
  )
  function visit(node: ts.Node) {
    if (
      isArabicDictionary &&
      ts.isPropertyAssignment(node) &&
      (ts.isStringLiteralLike(node.name) || ts.isIdentifier(node.name)) &&
      ts.isStringLiteralLike(node.initializer)
    ) {
      const key = node.name.text
      const value = node.initializer.text
      const previous = definitions.get(key)
      if (previous && previous.value !== value) {
        errors.add(
          `Conflicting Arabic translations for ${JSON.stringify(key)} in ${previous.file} and ${file}`,
        )
      }
      definitions.set(key, { file, value })
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ['t', 'translate'].includes(node.expression.text)
    ) {
      const argument = node.arguments[0]
      if (
        argument &&
        (ts.isStringLiteral(argument) ||
          ts.isNoSubstitutionTemplateLiteral(argument)) &&
        !Object.hasOwn(arDictionary, argument.text)
      ) {
        errors.add(`${file}: missing ${JSON.stringify(argument.text)}`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
}

if (errors.size > 0) {
  console.error([...errors].join('\n'))
  process.exitCode = 1
} else {
  console.log(
    `Checked ${Object.keys(arDictionary).length} Arabic dictionary entries.`,
  )
}
