const assert = require('node:assert/strict')
const test = require('node:test')
const handler = require('./index')

function search(query, limit) {
  return handler({
    req: { bodyJson: { input: { query, limit } } },
    res: { json: (body, status = 200) => ({ body, status }) },
  })
}

test('finds Baghdad by exact code, incomplete name and misspelling', async () => {
  for (const query of ['BGW', 'Bagd', 'Bagdad', 'Baghdadd', 'مطار بغدا']) {
    const { body, status } = await search(query, 3)
    assert.equal(status, 200)
    assert.equal(body.data[0].iataCode, 'BGW', query)
  }
})

test('accepts Arabic and English country queries and returns unique IATA results', async () => {
  for (const query of ['العراق', 'Iraq']) {
    const { body } = await search(query, 3)
    assert.equal(body.data.length, 3)
    assert.ok(body.data.every(({ countryCode }) => countryCode === 'IQ'))
    assert.equal(new Set(body.data.map(({ iataCode }) => iataCode)).size, 3)
  }
})

test('ranks partial IATA codes before unrelated place-name matches', async () => {
  const { body, status } = await search(' bg ', 10)
  assert.equal(status, 200)
  assert.ok(body.data[0].iataCode.startsWith('BG'))
  assert.ok(body.data.some(({ iataCode }) => iataCode === 'BGW'))
})

test('handles an unfamiliar search and validates both arguments', async () => {
  assert.deepEqual((await search('zzzyyx')).body.data, [])
  assert.equal((await search('a')).status, 400)
  assert.equal((await search('Iraq', 31)).status, 400)
  assert.ok((await search('France')).body.data.length <= 10)
})
