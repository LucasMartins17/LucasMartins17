import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validate, render, route } from './activity.mjs'

function fixture(start, size, active) {
  const calendar = { weeks: [], totalContributions: 0 }
  for (let i = 0; i < size; i++) {
    const date = new Date(Date.parse(start) + i * 86400000)
    const weekday = date.getUTCDay()
    if (i === 0 || !weekday) calendar.weeks.push({ contributionDays: [] })
    const contributionCount = active(i) ? 1 : 0
    calendar.totalContributions += contributionCount
    calendar.weeks.at(-1).contributionDays.push({
      date: date.toISOString().slice(0, 10),
      weekday,
      contributionCount,
      contributionLevel: contributionCount ? 'FIRST_QUARTILE' : 'NONE',
    })
  }
  return calendar
}

for (const [name, start, size, active] of [
  ['empty', '2026-01-01', 365, () => false],
  ['dense', '2025-12-28', 366, () => true],
  ['partial weeks', '2026-01-03', 366, (i) => i % 9 === 0 || i % 11 === 0],
  ['leap year', '2024-01-01', 367, (i) => i % 13 === 1],
]) {
  test('snake path covers the calendar once per active day — ' + name, () => {
    const calendar = fixture(start, size, active)
    validate(calendar)
    const path = route(calendar.weeks)
    assert.equal(new Set(path.map(String)).size, path.length)
    path.forEach(([x, y], i) => {
      assert.ok(y >= 0 && y <= 6)
      if (i) assert.equal(Math.abs(x - path[i - 1][0]) + Math.abs(y - path[i - 1][1]), 1)
    })
    for (const lang of ['pt', 'en']) {
      const svg = render(calendar, lang)
      assert.equal(svg.match(/class="pulse"/g)?.length ?? 0, calendar.totalContributions)
      assert.doesNotMatch(svg, /NaN|undefined|<script|href=/)
      assert.doesNotMatch(render(calendar, lang, false), /@keyframes|animation:|class="snake"/)
    }
  })
}

test('a truncated response or inconsistent total cannot replace the calendar', () => {
  const calendar = fixture('2026-01-01', 366, (i) => i % 7 === 0)
  assert.throws(() => render({ ...calendar, totalContributions: 999 }, 'en'))
  calendar.weeks[5].contributionDays.splice(2, 1)
  assert.throws(() => render(calendar, 'pt'))
})
