import { describe, expect, it } from 'vitest'
import { publicRoute, withoutSecrets } from '../src/server/addresses.js'
import { Store } from '../src/server/store.js'
import { sampleFlow, tempProject, writeText } from './helpers.js'

describe('withoutSecrets', () => {
  it.each([
    ['https://user:pass@stage.example.com/reset', 'https://stage.example.com/reset'],
    ['https://ghp_abc123@github.com/me/app.git', 'https://github.com/me/app.git'],
    ['/reset?token=abc', '/reset?token=…'],
    ['/verify?code=1234', '/verify?code=…'],
    ['/callback#access_token=abc&state=ok', '/callback#access_token=…&state=ok'],
    ['/open?ref=a8F3kQ9zLm2XpT7vR4sW', '/open?ref=…'],
    ['/settings?tab=billing&step=2', '/settings?tab=billing&step=2'],
    ['Settings → Profile', 'Settings → Profile'],
    ['http://localhost:3000/#/reset?token=abc', 'http://localhost:3000/#/reset?token=…'],
    ['user:pass@stage.example.com/reset', 'stage.example.com/reset'],
    ['//user:pass@x.com/a', '//x.com/a'],
    ['GET https://user:pass@x.com/a', 'GET https://x.com/a'],
    ['git@github.com:me/app.git', 'git@github.com:me/app.git'],
    ['/a?sessionId=abcdef', '/a?sessionId=…'],
    ['/a?a[token]=abc', '/a?a[token]=…'],
    ['/a?verification=done', '/a?verification=…'],
    ['/a?access=abcdef', '/a?access=…'],
    ['/a?n=123456', '/a?n=…'],
    ['/join?ref=QwErTyUiOpAsDfGh', '/join?ref=…'],
    ['/list?side=left&design=new', '/list?side=left&design=new'],
    ['/a?passwd=hunter', '/a?passwd=…'],
    ['/a?pw=hunter', '/a?pw=…'],
  ])('%s becomes %s', (address, expected) => {
    expect(withoutSecrets(address)).toBe(expected)
  })

  it('publish saves the route, the capture address and the repository without secrets', async () => {
    const root = await tempProject()
    const store = new Store(root)
    const flow = await sampleFlow(root, { source: { repo: 'https://me:hunter2@example.com/app.git' } })
    const [welcome, , signup] = flow.nodes
    welcome!.route = '/reset?token=hunter2'
    welcome!.capture = { adapter: 'web', target: 'http://me:hunter2@localhost:3000/reset?token=hunter2' }
    // The capture data next to the image, as flowpin capture leaves it.
    await writeText(root, 'signup.json', JSON.stringify({ adapter: 'web', target: 'http://localhost/signup?key=hunter2' }))
    expect(signup!.capture).toBeUndefined()
    await store.publish(flow)

    const iteration = await store.iteration('onboarding', 1)
    expect(iteration.source).toEqual({ repo: 'https://example.com/app.git' })
    expect(iteration.nodes[0]).toMatchObject({ route: '/reset?token=…', capture: { target: 'http://localhost:3000/reset?token=…' } })
    expect(iteration.nodes[2]!.capture!.target).toBe('http://localhost/signup?key=…')
    expect(JSON.stringify(iteration)).not.toContain('hunter2')
  })
})

describe('publicRoute, for a shared file', () => {
  it.each([
    ['/welcome', '/welcome'],
    ['/reset?token=abc#form', '/reset#form'],
    ['http://localhost:3000/welcome#top', '/welcome#top'],
    ['https://stage.example.com', '/'],
    ['localhost:3000/welcome', '/welcome'],
    ['127.0.0.1:3000', '/'],
    ['[::1]:3000/welcome', '/welcome'],
    ['mac.local:3000/welcome?key=1', '/welcome'],
    ['Have an account?', 'Have an account?'],
    ['Settings → Profile', 'Settings → Profile'],
    ['file:///Users/me/app/index.html', undefined],
    [undefined, undefined],
    ['myapp://invite?code=SECRET', '/invite'],
    ['exp://192.168.1.5:8081/--/welcome?t=1', '/--/welcome'],
    ['stage.corp.example/reset?token=abc', '/reset'],
    ['/callback#access_token=SECRET', '/callback'],
    ['/Users/me/app/src/Welcome.tsx', undefined],
    ['/home/me/app/src/Welcome.tsx', undefined],
    ['C:\\Users\\me\\app\\Welcome.tsx', undefined],
    ['~/app/Welcome.tsx', undefined],
    ['//intranet.corp/welcome', '/welcome'],
    ['/users/42', '/users/42'],
    ['user:pass@stage.corp.example/x', '/x'],
    ['ann:pw@localhost:3000/x', '/x'],
    ['/Users/me/app', undefined],
    ['/Volumes/Work/app', undefined],
    ['/Users/me/app/src/Welcome.tsx:42', undefined],
    ['vscode://file/Users/me/app/x.tsx', undefined],
  ])('screen address %s becomes %s', (route, expected) => {
    expect(publicRoute(route)).toBe(expected)
  })
})
