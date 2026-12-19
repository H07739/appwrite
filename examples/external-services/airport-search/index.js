const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const englishCountries = new Intl.DisplayNames('en', { type: 'region' })
const arabicCountries = new Intl.DisplayNames('ar', { type: 'region' })
const cityAliases = {
  AMM: 'عمان الأردن',
  BAH: 'البحرين المنامة',
  BGW: 'Bagdad|بغداد|مطار بغداد الدولي',
  BSR: 'البصرة مطار البصرة',
  CAI: 'القاهرة مطار القاهرة',
  DOH: 'الدوحة حمد',
  DXB: 'دبي مطار دبي',
  EBL: 'أربيل اربيل هولير',
  IST: 'اسطنبول إسطنبول مطار إسطنبول',
  SAW: 'اسطنبول إسطنبول صبيحة',
  ISU: 'السليمانية سليمانية',
  JED: 'جدة الملك عبد العزيز',
  KIK: 'كركوك',
  LHR: 'لندن هيثرو',
  NJF: 'النجف مطار النجف',
  CDG: 'باريس شارل ديغول',
  RUH: 'الرياض الملك خالد',
  AUH: 'أبوظبي أبو ظبي',
}

const genericWords = new Set(['airport', 'airports', 'international', 'مطار', 'مطارات', 'دولي', 'الدولي'])

function normalize(value) {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}|ـ/gu, '')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const airportTypes = { large_airport: 6, medium_airport: 3, small_airport: 0 }
const airports = readFileSync(join(__dirname, 'airports.jsonl'), 'utf8').trimEnd().split('\n')
  .map((line) => {
    const { iataCode, name, city, countryCode, type, scheduled } = JSON.parse(line)
    const country = englishCountries.of(countryCode)
    const countryArabic = arabicCountries.of(countryCode)
    const place = [name, city, ...(cityAliases[iataCode]?.split('|') ?? [])].map(normalize)
    const countries = [country, countryArabic, countryCode].map(normalize)
    return {
      result: { iataCode, name, city, country, countryArabic, countryCode },
      names: place,
      countries,
      words: [...new Set([...place, ...countries].flatMap((field) => field.split(' ')))],
      priority: (scheduled ? 8 : 0) + airportTypes[type],
    }
  })

// Optimal string alignment distance also handles swapped adjacent letters.
function distance(left, right) {
  let older = []
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let i = 1; i <= left.length; i++) {
    const row = [i]
    for (let j = 1; j <= right.length; j++) {
      row[j] = Math.min(
        row[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + Number(left[i - 1] !== right[j - 1]),
      )
      if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
        row[j] = Math.min(row[j], older[j - 2] + 1)
      }
    }
    older = previous
    previous = row
  }
  return previous[right.length]
}

function scoreWord(term, words) {
  let best = 0
  for (const word of words) {
    if (word === term) return 18
    if (word.startsWith(term)) best = Math.max(best, 14)
    else if (term.length >= 3 && word.includes(term)) best = Math.max(best, 11)
    else if (best < 8 && term.length >= 4) {
      const allowed = term.length >= 7 ? 2 : 1
      if (Math.abs(term.length - word.length) <= allowed && distance(term, word) <= allowed) {
        best = 8
      }
    }
  }
  return best
}

function search(query, limit = 10) {
  const normalized = normalize(query)
  if (normalized.length < 2) return []
  let terms = normalized.split(' ').filter((term) => !genericWords.has(term))
  if (!terms.length) terms = normalized.split(' ')

  const results = []
  for (const airport of airports) {
    const code = airport.result.iataCode.toLowerCase()
    let score
    if (code === normalized) score = 1000
    else if (normalized.length === 2 && code.startsWith(normalized)) score = 175
    else if (airport.names.includes(normalized)) score = 140
    else if (airport.countries.includes(normalized)) score = 125
    else {
      const matches = terms.map((term) => term === code ? 24 : scoreWord(term, airport.words))
      if (matches.includes(0)) continue
      score = matches.reduce((sum, match) => sum + match, 0) / matches.length
      if (airport.names.some((name) => name.startsWith(normalized))) score += 22
      else if (airport.names.some((name) => name.includes(normalized))) score += 16
    }
    results.push({ ...airport, score: score + airport.priority })
  }

  results.sort((left, right) => right.score - left.score ||
    left.result.iataCode.localeCompare(right.result.iataCode))
  const seen = new Set()
  const suggestions = []
  for (const { result } of results) {
    if (seen.has(result.iataCode)) continue
    seen.add(result.iataCode)
    suggestions.push(result)
    if (suggestions.length === limit) break
  }
  return suggestions
}

module.exports = async ({ req, res }) => {
  const { query, limit = 10 } = req.bodyJson?.input ?? {}
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 80
    || !Number.isInteger(limit) || limit < 1 || limit > 30) {
    return res.json({ error: 'Enter 2–80 characters and a result limit between 1 and 30.' }, 400)
  }

  return res.json({ data: search(query, limit) })
}
