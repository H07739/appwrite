import { expect, test } from 'bun:test'

test('the project sidebar and route tree omit the four retired pages', async () => {
  const [sidebar, routeTree] = await Promise.all([
    Bun.file(
      new URL(
        '../../src/components/global/layout/Sidebar.tsx',
        import.meta.url,
      ),
    ).text(),
    Bun.file(new URL('../../src/routeTree.gen.ts', import.meta.url)).text(),
  ])

  for (const section of [
    'project-feedback',
    'remote-config',
    'project-tasks',
    'chats',
  ]) {
    expect(sidebar).not.toContain("id: '" + section + "'")
    expect(routeTree).not.toContain('/projects/$projectId/' + section)
  }

  for (const section of ['messaging', 'support']) {
    expect(sidebar).toContain("id: '" + section + "'")
    expect(routeTree).toContain('/projects/$projectId/' + section)
  }
})
