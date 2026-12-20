import { expect, test } from 'bun:test'
import {
  projectSectionGroups,
  readPinnedSections,
} from '@/lib/layout/project-sections'
import {
  appendReply,
  filterRooms,
  readReplies,
} from '@/components/pages/support/quick-replies'
import { loadParsedApiSpec } from '@/lib/api-explorer/load-spec'
import { buildCurlCommand } from '@/lib/api-explorer/build-curl-command'
import { filterAllowedServices } from '@/lib/api-explorer/services'

test('section search understands Arabic and keeps inaccessible pins out of navigation', () => {
  const task = { id: 'project-tasks', label: 'مهام المشروع' }
  const auth = { id: 'auth', label: 'المصادقة' }
  const links = [{ label: 'Build', items: [auth, task] }]
  const pins = readPinnedSections(
    '["settings","project-tasks","project-tasks",null]',
  )
  expect(projectSectionGroups(links, pins, 'مَهام', 'Pinned')).toEqual([
    { label: 'Pinned', items: [task] },
  ])
  expect(projectSectionGroups(links, pins, 'project tasks', 'Pinned')).toEqual([
    { label: 'Pinned', items: [task] },
  ])
  expect(projectSectionGroups(links, pins, '', 'Pinned')).toEqual([
    { label: 'Pinned', items: [task] },
    { label: 'Build', items: [auth] },
  ])
  expect(readPinnedSections('not-json')).toEqual([])
})

test('replies keep the existing draft, substitute literal names once, and respect the message limit', () => {
  expect(
    appendReply('Hi', '{{customer}} → {{agent}}', '$&', '{{customer}}'),
  ).toBe('Hi\n$& → {{customer}}')
  expect(appendReply('a'.repeat(3999), 'b', '', '')).toBeNull()
  expect(readReplies('[{"title":"Hello","text":"Hello!"},false,{}]')).toEqual([
    { title: 'Hello', text: 'Hello!' },
  ])
  expect(readReplies('bad')).toEqual([])
})

test('conversation queue filters are limited to the given rooms', () => {
  const item = {
    id: 'one',
    centerId: 'team',
    title: 'متابعة',
    customer: 'أحمد',
    agent: '',
    assigned: false,
    agentIsMe: false,
    updatedAt: '2026-12-19',
  }
  const mine = {
    ...item,
    id: 'two',
    assigned: true,
    agentIsMe: true,
    agent: 'Sara',
  }
  const others = { ...mine, id: 'three', agentIsMe: false }
  const rooms = [item, mine, others]
  expect(filterRooms(rooms, 'احمد', 'waiting')).toEqual([item])
  expect(filterRooms(rooms, 'sara متابعة', 'mine')).toEqual([mine])
  expect(filterRooms(rooms, '', 'all')).toEqual(rooms)
})

test('Playground lists tasks as admin operations and sends the delete revision in JSON', async () => {
  const spec = await loadParsedApiSpec('server')
  const tasks = filterAllowedServices(spec.services).find(
    ({ id }) => id === 'project-tasks',
  )
  expect(tasks?.methods.length).toBe(4)
  const method = tasks?.methods.find(({ id }) => id === 'deleteProjectTask')
  if (!method) throw new Error('Missing task deletion')
  expect(
    method.requestBody?.content?.['application/json']?.schema?.required,
  ).toEqual(['revision'])
  const command = buildCurlCommand({
    method,
    config: {
      endpoint: 'https://example.com/v1',
      projectId: 'p',
      apiKey: 'unused',
    },
    pathParams: { taskId: 't' },
    queryParams: {},
    body: '{"revision":1}',
  })
  expect(command).toContain('/project-tasks/t')
  expect(command).toContain('X-Appwrite-Mode: admin')
  expect(command).toContain('"revision":1')
  expect(command).not.toContain('unused')
})

test('Remote config separates project sessions from Console management methods', async () => {
  const services = (await loadParsedApiSpec('server')).services
  const service = filterAllowedServices(services).find(
    ({ id }) => id === 'remote-config',
  )
  expect(service?.methods).toHaveLength(6)
  const read = service?.methods.find(({ id }) => id === 'getRemoteConfig')
  expect(read?.xAppwrite?.auth).toEqual({ ProjectSession: [] })
  expect(
    service?.methods.filter(({ xAppwrite }) => xAppwrite?.auth?.Admin),
  ).toHaveLength(5)
  const client = (await loadParsedApiSpec('client')).services.find(
    ({ id }) => id === 'remote-config',
  )
  expect(client?.methods.map(({ id }) => id)).toEqual(['getRemoteConfig'])
})
