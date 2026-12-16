import { expect, test } from 'bun:test'
import { getFrameworkCreateDefaults } from '@/lib/frameworks/adapter-defaults'

test('Other static sites keep empty install and build commands', () => {
  const defaults = getFrameworkCreateDefaults({
    key: 'other',
    name: 'Other',
    buildRuntime: 'node-22',
    runtimes: ['node-22'],
    adapters: [
      {
        key: 'static',
        installCommand: '',
        buildCommand: '',
        outputDirectory: './',
      },
    ],
  })

  expect(defaults).toMatchObject({
    adapter: 'static',
    installCommand: '',
    buildCommand: '',
    outputDirectory: './',
  })
})

test('Unknown frameworks still have npm defaults', () => {
  const defaults = getFrameworkCreateDefaults(undefined)
  expect(defaults).toMatchObject({
    installCommand: 'npm install',
    buildCommand: 'npm run build',
  })
})
