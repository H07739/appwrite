type Deadline = { status: string; dueDate: string }
export type DeadlineFilter = 'all' | 'late' | 'today' | 'week' | 'undated'

export function deadlineMatches(
  task: Deadline,
  filter: DeadlineFilter,
  today: string,
) {
  if (filter === 'all') return true
  if (filter === 'undated') return !task.dueDate
  if (task.status === 'done' || !task.dueDate) return false
  if (filter === 'late') return task.dueDate < today
  if (filter === 'today') return task.dueDate === today
  const days = (Date.parse(task.dueDate) - Date.parse(today)) / 86400000
  return days >= 0 && days < 7
}

// Fold at UTF-8 octet boundaries, including the continuation space in the limit.
function fold(line: string) {
  const encoder = new TextEncoder()
  let result = ''
  let length = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (length + bytes > 75) {
      result += '\r\n '
      length = 1
    }
    length += bytes
    result += char
  }
  return result
}

function escapeText(text: string) {
  return text.replace(/([\\;,])/g, '\\$1').replace(/\r\n|\r|\n/g, '\\n')
}

type CalendarTask = Deadline & { id: string; title: string; revision: number }

export function deadlineCalendar(tasks: CalendarTask[], now = new Date()) {
  const timestamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Appwrite//Project tasks//EN',
  ]
  for (const task of tasks) {
    if (task.status === 'done' || !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate))
      continue
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + encodeURIComponent(task.id) + '@tasks.appwrite',
      'DTSTAMP:' + timestamp,
      'SEQUENCE:' + task.revision,
      'DTSTART;VALUE=DATE:' + task.dueDate.replaceAll('-', ''),
      'SUMMARY:' + escapeText(task.title),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR', '')
  return lines.map(fold).join('\r\n')
}

export function downloadDeadlines(tasks: CalendarTask[]) {
  const content = new Blob([deadlineCalendar(tasks)], {
    type: 'text/calendar;charset=utf-8',
  })
  const url = URL.createObjectURL(content)
  const a = document.createElement('a')
  a.href = url
  a.download = 'task-deadlines.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
