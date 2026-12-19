import { expect, test } from 'bun:test'
import {
  deadlineMatches,
  deadlineCalendar,
} from '@/components/pages/projects/$projectId/project-tasks/deadlines'

test('week includes today through the next six local dates and excludes completed tasks', () => {
  const task = { status: 'todo', dueDate: '2028-03-05' }
  const date = '2028-02-28'
  expect(deadlineMatches(task, 'week', date)).toBe(true)
  expect(
    deadlineMatches({ ...task, dueDate: '2028-03-06' }, 'week', date),
  ).toBe(false)
  expect(deadlineMatches({ ...task, status: 'done' }, 'week', date)).toBe(false)
  expect(deadlineMatches({ ...task, dueDate: '' }, 'late', date)).toBe(false)
  expect(deadlineMatches({ ...task, dueDate: date }, 'today', date)).toBe(true)
  expect(deadlineMatches({ ...task, dueDate: '' }, 'undated', date)).toBe(true)
})

test('calendar exports only outstanding dated tasks and folds long Arabic text without injecting events', () => {
  const task = {
    id: 'abc',
    title: 'تحضير 🗓️'.repeat(8) + ',note;\r\nEND:VEVENT',
    revision: 2,
    status: 'doing',
    dueDate: '2028-02-29',
  }
  const output = deadlineCalendar(
    [task, { ...task, status: 'done' }, { ...task, dueDate: '' }],
    new Date('2026-12-19T12:00:00Z'),
  )
  expect(
    output
      .split('\r\n')
      .every((line) => new TextEncoder().encode(line).length <= 75),
  ).toBe(true)
  expect(output.match(/\r\nEND:VEVENT/g)).toHaveLength(1)
  expect(output).toContain('DTSTAMP:20261219T120000Z')
  expect(output).toContain('DTSTART;VALUE=DATE:20280229')
  expect(output.replaceAll('\r\n ', '')).toContain(
    'تحضير 🗓️'.repeat(8) + '\\,note\\;\\nEND:VEVENT',
  )
})
