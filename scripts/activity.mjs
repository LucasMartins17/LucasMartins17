// No dependencies. Run with Node 22+ and an authenticated GitHub CLI.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const tiers = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']
const colors = ['#232329', '#a43811', '#eb530f', '#ff8937', '#ffd3a0']
const orange = '#ff5917'
const x = (week) => 82 + 20 * week
const y = (day) => 123 + 20 * day
const tail = 10
const query = `query {
  user(login: "LucasMartins17") {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
    }
  }
}`

export function readCalendar() {
  const json = execFileSync(
    'gh',
    [
      'api',
      'graphql',
      '-f',
      'query=' + query,
      '--jq',
      '.data.user.contributionsCollection.contributionCalendar',
    ],
    { encoding: 'utf8' },
  )
  return JSON.parse(json)
}

export function validate(calendar) {
  if (!Array.isArray(calendar?.weeks) || ![53, 54].includes(calendar.weeks.length))
    throw Error('Incomplete calendar')
  let total = 0,
    previous,
    count = 0
  for (const { contributionDays } of calendar.weeks) {
    let row = -1
    if (!contributionDays.length) throw Error('Missing week')
    for (const d of contributionDays) {
      const date = new Date(d.date)
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(d.date) ||
        date.getUTCDay() !== d.weekday ||
        row >= d.weekday ||
        (previous && date - previous !== 86400000)
      )
        throw Error('Invalid date sequence')
      if (
        !Number.isSafeInteger(d.contributionCount) ||
        d.contributionCount < 0 ||
        !tiers.includes(d.contributionLevel) ||
        (d.contributionCount === 0) !== (d.contributionLevel === 'NONE')
      )
        throw Error('Invalid contribution level')
      row = d.weekday
      total += d.contributionCount
      previous = date
      count++
    }
  }
  if (count < 365 || count > 367 || total !== calendar.totalContributions)
    throw Error('Incomplete counts')
}

// Each column is one week. Extend the previous vertical run if necessary
// to enter the next week outside its active rows, without doubling back.
export function route(weeks) {
  const rows = weeks.map((w) =>
    w.contributionDays.filter((d) => d.contributionCount).map((d) => d.weekday),
  )
  const path = []
  let row = rows[0][0] ?? 3
  for (let col = -1; col < weeks.length; col++) {
    const first = rows[col + 1]?.[0]
    const last = rows[col + 1]?.at(-1)
    const entry = row
    path.push([col, row])
    const moveTo = (target) => {
      while (row !== target) {
        row += Math.sign(target - row)
        path.push([col, row])
      }
    }
    if (col === -1) continue
    const current = rows[col]
    if (!current.length) moveTo(Math.round(3 + 2 * Math.sin(col * 0.52)))
    else moveTo(row <= current[0] ? current.at(-1) : current[0])
    if (first < row && row < last) moveTo(row >= entry ? last : first)
  }
  for (let n = weeks.length; n <= weeks.length + tail; n++) path.push([n, row])
  return path
}

const languages = {
  en: {
    count: 'contributions',
    days: 'active days',
    rows: ['Mon', 'Wed', 'Fri'],
    weekly: 'Weekly total',
    less: 'Less',
    more: 'More',
  },
  pt: {
    count: 'contribuições',
    days: 'dias ativos',
    rows: ['Seg', 'Qua', 'Sex'],
    weekly: 'Total por semana',
    less: 'Menos',
    more: 'Mais',
  },
}
const text = (a, b, s, size = 18, color = '#bcbcc4', anchor = 'start') =>
  `<text x="${a}" y="${b}" font-size="${size}" fill="${color}" text-anchor="${anchor}">${s}</text>`
const tile = (a, b, c, attrs = '') =>
  `<rect x="${a}" y="${b}" width="16" height="16" rx="4" fill="${c}"${attrs}/>`

export function render(calendar, lang, animate = true) {
  validate(calendar)
  const { weeks, totalContributions } = calendar
  const days = weeks.flatMap((w) => w.contributionDays)
  const label = languages[lang]
  const date = (d, format) =>
    new Intl.DateTimeFormat(lang === 'pt' ? 'pt-BR' : 'en-GB', { ...format, timeZone: 'UTC' })
      .format(new Date(d.date))
      .replaceAll('.', '')
  const full = (d) => date(d, { dateStyle: 'short' })
  const totals = weeks.map((w) => w.contributionDays.reduce((s, d) => s + d.contributionCount, 0))
  const max = Math.max(1, ...totals)
  const width = x(weeks.length) + 35
  const path = route(weeks)
  const ticks = path.length + 16
  const duration = Math.max(18, ticks * 0.12)
  const pct = (i) => ((100 * i) / ticks).toFixed(3) + '%'
  const hit = new Map(path.map(([col, row], index) => [col * 7 + row, index]))
  const body = [],
    css = [],
    effects = []
  const title = totalContributions + ' ' + label.count
  body.push(
    '<path fill="#ff5917" d="M36 57l11-25h10L46 57Zm16 0 11-25h10L62 57Zm16 0 11-25h10L78 57Z"/>',
    text(104, 56, title, 32, 'white'),
    text(461, 55, days.filter((d) => d.contributionCount).length + ' ' + label.days, 25, '#ff783c'),
    text(width - 40, 54, full(days[0]) + ' — ' + full(days.at(-1)), 21, '#ddd', 'end'),
  )
  label.rows.forEach((s, i) => body.push(text(63, y(2 * i + 1) + 15, s, 17, '#c7c7ca', 'end')))
  let lastLabel = -4
  weeks.forEach(({ contributionDays }, col) => {
    const start = contributionDays.find((d) => d.date.endsWith('-01'))
    if (start && col - lastLabel >= 3 && col < weeks.length - 1) {
      body.push(text(x(col), 105, date(start, { month: 'short' }).toUpperCase(), 16))
      lastLabel = col
    }
    for (const day of contributionDays) {
      const row = day.weekday
      const color = colors[tiers.indexOf(day.contributionLevel)]
      const i = hit.get(col * 7 + row)
      let attr = ''
      if (day.contributionCount && animate) {
        if (i === undefined) throw Error('Missed active day')
        attr = ` class="t${i}"`
        css.push(
          `.t${i}{animation:e${i} ${duration}s linear infinite}@keyframes e${i}{0%,${pct(i)}{opacity:1}${pct(i + 1)},${pct(ticks - 9)}{opacity:.08}${pct(ticks - 3)},100%{opacity:1}}`,
        )
        effects.push(
          `<g transform="translate(${x(col) + 8} ${y(row) + 8})"><circle class="pulse" style="animation-delay:${((duration * i) / ticks).toFixed(3)}s" r="10" stroke="#ffb36f" stroke-width="2" fill="none"/></g>`,
        )
      }
      body.push(tile(x(col), y(row), color, attr))
    }
    const h = totals[col] ? Math.max(3, Math.round((42 * totals[col]) / max)) : 1
    body.push(
      `<rect x="${x(col)}" y="${321 - h}" width="16" height="${h}" rx="2" fill="${totals[col] ? orange : '#44444c'}"/>`,
    )
  })
  body.push(
    text(82, 352, label.weekly, 18),
    text(width - 236, 352, label.less, 18, '#bcbcc4', 'end'),
    ...colors.map((c, i) => tile(width - 225 + i * 21, 338, c)),
    text(width - 105, 352, label.more, 18),
  )
  if (animate) {
    const motion = path
      .map(([col, row], i) => `${pct(i)}{transform:translate(${x(col)}px,${y(row)}px)}`)
      .join('')
    css.push(
      `@keyframes move{${motion}100%{transform:translate(${width + 250}px,0)}}`,
      `.snake{animation:move ${duration}s linear infinite;transform:translate(-100px,0)}`,
      `.pulse{animation:pop ${duration}s ease-out infinite;opacity:0}@keyframes pop{0%{opacity:.95;transform:scale(.6)}${pct(4)},100%{opacity:0;transform:scale(2.3)}}`,
    )
    for (let k = tail; k >= 0; k--) {
      const head = k === 0
      const size = head ? 18 : 16 - k * 0.65
      const a = (16 - size) / 2
      const extra = head
        ? '<rect x="-4" y="-4" width="24" height="24" rx="8" fill="#ff793d" opacity=".35"/>'
        : ''
      const eyes = head ? '<path stroke="#140c03" stroke-width="3" d="M11 3v3m0 4v3"/>' : ''
      effects.push(
        `<g class="snake" style="animation-delay:${((duration * k) / ticks).toFixed(3)}s">${extra}<rect x="${a}" y="${a}" width="${size}" height="${size}" rx="4" fill="${head ? '#fff6d4' : k === 1 ? '#ffac40' : orange}" opacity="${(1 - k * 0.076).toFixed(2)}"/>${eyes}</g>`,
      )
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="380" viewBox="0 0 ${width} 380" role="img" aria-label="${title}" font-family="Arial, sans-serif" font-weight="600">`,
    '<rect width="100%" height="100%" fill="#0a0a0a"/>',
    `<defs><clipPath id="grid"><rect x="79" y="108" width="${20 * weeks.length + 2}" height="166"/></clipPath></defs>`,
    ...(animate
      ? [
          '<style>.effects{display:none}@media(prefers-reduced-motion:no-preference){.effects{display:inline}',
          ...css,
          '}</style>',
        ]
      : []),
    ...body,
    ...(animate ? ['<g class="effects" clip-path="url(#grid)">', ...effects, '</g>'] : []),
    '</svg>',
    '',
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const calendar = readCalendar()
  for (const lang of Object.keys(languages))
    for (const animated of [true, false]) {
      const file = `assets/activity-${lang}${animated ? '' : '-static'}.svg`
      writeFileSync(file, render(calendar, lang, animated))
    }
}
