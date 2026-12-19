const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const englishCountries = new Intl.DisplayNames('en', { type: 'region' })
const arabicCountries = new Intl.DisplayNames('ar', { type: 'region' })
const cityAliases = {
  ADB: 'إزمير',
  ADD: 'أديس أبابا',
  AHB: 'أبها',
  ALG: 'الجزائر|هواري بومدين',
  ALP: 'حلب',
  AMM: 'عمان الأردن',
  AMS: 'أمستردام',
  AQJ: 'العقبة',
  ARN: 'ستوكهولم',
  ASW: 'أسوان',
  ATH: 'أثينا',
  ATL: 'أتلانتا',
  AUH: 'أبوظبي أبو ظبي',
  AYT: 'أنطاليا|أنطالية',
  BAH: 'البحرين المنامة',
  BCN: 'برشلونة',
  BEN: 'بنغازي|بنينا',
  BER: 'برلين',
  BEY: 'بيروت',
  BGW: 'Bagdad|بغداد|مطار بغداد الدولي',
  BGY: 'بيرغامو',
  BHX: 'برمنغهام',
  BJV: 'بودروم',
  BKK: 'بانكوك',
  BMN: 'بامرني',
  BOM: 'مومباي|بومباي',
  BRU: 'بروكسل',
  BSR: 'البصرة مطار البصرة',
  BUD: 'بودابست',
  CAI: 'القاهرة مطار القاهرة',
  CAN: 'غوانزو|قوانغتشو',
  CDG: 'باريس|باريس شارل ديغول|شارل ديغول',
  CGK: 'جاكرتا',
  CGN: 'كولونيا',
  CMN: 'الدار البيضاء|كازابلانكا',
  COK: 'كوتشي',
  CPH: 'كوبنهاغن',
  CPT: 'كيب تاون',
  DAC: 'دكا',
  DAM: 'دمشق',
  DEL: 'نيودلهي|دلهي',
  DFW: 'دالاس|فورت وورث',
  DIY: 'ديار بكر',
  DLM: 'دالامان',
  DME: 'موسكو|دوموديدوفو',
  DMM: 'الدمام|الملك فهد',
  DOH: 'الدوحة حمد',
  DPS: 'بالي|دنباسار',
  DUB: 'دبلن',
  DUS: 'دوسلدورف',
  DWC: 'دبي|آل مكتوم',
  DXB: 'دبي|دبي مطار دبي',
  EAM: 'نجران',
  EBL: 'أربيل اربيل هولير',
  ELQ: 'القصيم',
  ESB: 'أنقرة',
  EVN: 'يريفان',
  EWR: 'نيوارك',
  FCO: 'روما|فيوميتشينو',
  FRA: 'فرانكفورت',
  GRU: 'ساو باولو',
  GVA: 'جنيف',
  GYD: 'باكو',
  GZT: 'غازي عنتاب|غازي عينتاب',
  HAM: 'هامبورغ',
  HAS: 'حائل',
  HBE: 'الإسكندرية|برج العرب',
  HEL: 'هلسنكي',
  HKG: 'هونغ كونغ|هونج كونج',
  HKT: 'بوكيت|فوكيت',
  HMB: 'سوهاج',
  HND: 'طوكيو|هانيدا',
  HRG: 'الغردقة',
  IAD: 'واشنطن|دولس',
  ICN: 'سيول|إنتشون',
  IFN: 'أصفهان',
  IKA: 'طهران|الإمام الخميني',
  IQA: 'هيت|عين الأسد',
  ISB: 'إسلام آباد',
  IST: 'اسطنبول إسطنبول مطار إسطنبول',
  ISU: 'السليمانية سليمانية',
  JED: 'جدة الملك عبد العزيز',
  JFK: 'نيويورك|جون كينيدي',
  JNB: 'جوهانسبرغ',
  KHI: 'كراتشي',
  KIK: 'كركوك',
  KRT: 'الخرطوم',
  KTM: 'كاتماندو',
  KUL: 'كوالالمبور|كوالا لمبور',
  KWI: 'الكويت',
  LAX: 'لوس أنجلوس',
  LCA: 'لارنكا',
  LED: 'سانت بطرسبرغ',
  LGW: 'لندن|غاتويك|جاتويك',
  LHE: 'لاهور',
  LHR: 'لندن|لندن هيثرو|هيثرو',
  LIS: 'لشبونة',
  LTN: 'لندن|لوتن',
  LXR: 'الأقصر',
  LYS: 'ليون',
  MAD: 'مدريد',
  MAN: 'مانشستر',
  MCT: 'مسقط|السيب',
  MED: 'المدينة المنورة|المدينة',
  MEL: 'ملبورن',
  MEX: 'مكسيكو',
  MHD: 'مشهد',
  MIA: 'ميامي',
  MJI: 'طرابلس|معيتيقة',
  MLE: 'ماليه',
  MNL: 'مانيلا',
  MUC: 'ميونخ',
  MXP: 'ميلانو|مالبينسا',
  NBO: 'نيروبي',
  NCE: 'نيس',
  NJF: 'النجف مطار النجف',
  NRT: 'طوكيو|ناريتا',
  OHS: 'صحار',
  ORD: 'شيكاغو|أوهير',
  ORY: 'باريس|أورلي',
  OSL: 'أوسلو',
  OSM: 'الموصل|موصل',
  OTP: 'بوخارست',
  PEK: 'بكين',
  PRG: 'براغ',
  PVG: 'شنغهاي|بودونغ',
  RAK: 'مراكش',
  RKT: 'رأس الخيمة',
  RMF: 'مرسى علم',
  RQW: 'القيارة',
  RUH: 'الرياض الملك خالد',
  SAW: 'اسطنبول إسطنبول صبيحة',
  SFO: 'سان فرانسيسكو',
  SHJ: 'الشارقة',
  SIN: 'سنغافورة',
  SKG: 'سالونيك',
  SLL: 'صلالة',
  SSH: 'شرم الشيخ',
  STN: 'لندن|ستانستد',
  STR: 'شتوتغارت',
  SVO: 'موسكو|شيريميتيفو',
  SYD: 'سيدني',
  SYZ: 'شيراز',
  TBS: 'تبليسي|تفليس',
  THR: 'طهران|مهرآباد',
  TIF: 'الطائف',
  TQD: 'الحبانية|قاعدة التقدم',
  TUN: 'تونس|قرطاج',
  TUU: 'تبوك',
  TZX: 'طرابزون|ترابزون',
  VAN: 'فان|وان',
  VCE: 'البندقية|فينيسيا',
  VIE: 'فيينا',
  WAW: 'وارسو',
  XNH: 'الناصرية|ناصرية|قاعدة علي',
  YNB: 'ينبع',
  YUL: 'مونتريال',
  YVR: 'فانكوفر',
  YYZ: 'تورونتو',
  ZRH: 'زيورخ',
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
      cityWords: normalize(city).split(' '),
      countries,
      words: [...new Set([...place, ...countries].flatMap((field) => field.split(' ')))],
      priority: (scheduled ? 8 : 0) + airportTypes[type],
    }
  })

// Only distances within the spelling tolerance can affect the ranking.
// Reuse three rows within one query for insertions, replacements and swaps.
function wordMatcher(term) {
  const allowed = term.length >= 7 ? 2 : 1
  const size = term.length + allowed + 1
  let older = new Uint16Array(size)
  let previous = new Uint16Array(size)
  let row = new Uint16Array(size)
  const cache = new Map()
  return (word) => {
    if (Math.abs(term.length - word.length) > allowed) return false
    if (cache.has(word)) return cache.get(word)
    for (let j = 0; j <= word.length; j++) previous[j] = j
    for (let i = 1; i <= term.length; i++) {
      const start = Math.max(1, i - allowed)
      const end = Math.min(word.length, i + allowed)
      row[start - 1] = start === 1 ? i : allowed + 1
      if (end < word.length) row[end + 1] = allowed + 1
      for (let j = start; j <= end; j++) {
        row[j] = Math.min(
          row[j - 1] + 1,
          previous[j] + 1,
          previous[j - 1] + Number(term[i - 1] !== word[j - 1]),
        )
        if (i > 1 && j > 1 && term[i - 1] === word[j - 2] && term[i - 2] === word[j - 1]) {
          row[j] = Math.min(row[j], older[j - 2] + 1)
        }
      }
      const recycled = older
      older = previous
      previous = row
      row = recycled
    }
    const match = previous[word.length] <= allowed
    cache.set(word, match)
    return match
  }
}

function scoreWord(term, words, similar) {
  let best = 0
  for (const word of words) {
    if (word === term) return 18
    if (word.startsWith(term)) best = Math.max(best, 14)
    else if (term.length >= 3 && word.includes(term)) best = Math.max(best, 11)
    else if (best < 8 && similar && similar(word)) best = 8
  }
  return best
}

function search(query, limit = 10) {
  const normalized = normalize(query)
  if (normalized.length < 2) return []
  let terms = normalized.split(' ').filter((term) => !genericWords.has(term))
  if (!terms.length) terms = normalized.split(' ')

  const placeQuery = terms.join(' ')
  const matchers = terms.map((term) => term.length >= 4 ? wordMatcher(term) : null)
  const results = []
  for (const airport of airports) {
    const code = airport.result.iataCode.toLowerCase()
    let score
    if (code === normalized) score = 1000
    else if (normalized.length === 2 && code.startsWith(normalized)) score = 175
    else if (airport.names.includes(normalized)) score = 140
    else if (airport.countries.includes(normalized)) score = 125
    else if (placeQuery !== normalized && airport.names.includes(placeQuery)) score = 120
    else {
      let total = 0
      for (let i = 0; i < terms.length; i++) {
        const points = terms[i] === code ? 24 : scoreWord(terms[i], airport.words, matchers[i])
        if (!points) {
          total = 0
          break
        }
        total += points
      }
      if (!total) continue
      score = total / terms.length
      // Prefer a complete multi-word city over a match scattered across airport names.
      if (terms.length > 1 && airport.cityWords.length === terms.length &&
        terms.every((term, i) => term === airport.cityWords[i] || matchers[i]?.(airport.cityWords[i]))) {
        score += 18
      }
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
