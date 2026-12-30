import { rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fillTemplate, sharedFlow } from '../src/server/share.js'
import { Store } from '../src/server/store.js'
import { SHARED_FLOW_ID, type SharedFlow } from '../src/shared/api.js'
import { picture, pin, sampleFlow, tempProject } from './helpers.js'

async function published() {
  const root = await tempProject()
  const store = new Store(root)
  const flow = await sampleFlow(root, { source: { repo: 'secret-repo', branch: 'secret-branch' } })
  const welcome = flow.nodes[0]!
  welcome.imageDark = { path: await picture(root, 'dark.png', '#111111') }
  welcome.capture = { adapter: 'web', target: 'http://localhost:3000/secret', commit: 'abc1234', device: '390×844' }
  welcome.route = 'http://localhost:3000/welcome'
  await store.publish(flow, 'secret-agent')
  return { root, store }
}

describe('shared file', () => {
  it('images are inside, internal data is not', async () => {
    const { root, store } = await published()
    const shared = await sharedFlow(store, 'onboarding', 1, { comments: false })

    const { nodes } = shared.iteration
    const files = nodes.flatMap((node) => [node.asset?.file, node.assetDark?.file]).filter((file) => file !== undefined)
    expect(files).toHaveLength(4)
    for (const file of files) expect(shared.images[file]).toMatch(/^data:image\/png;base64,.{20}/)

    expect(nodes[0]!.capture).toEqual({ adapter: 'web', device: '390×844' })
    expect(nodes[0]!.route).toBe('/welcome')
    expect(JSON.stringify(shared)).not.toMatch(/secret|localhost|abc1234|Welcome\.tsx/)
    expect(JSON.stringify(shared)).not.toContain(root)
  })

  it.skipIf(process.platform === 'win32')("an image that is a link to a private file doesn't get in", async () => {
    const { store } = await published()
    const file = (await store.iteration('onboarding', 1)).nodes[0]!.asset!.file
    const secret = path.join(await tempProject(), 'private.txt')
    await writeFile(secret, 'private words')
    await rm(path.join(store.paths.assets, file))
    await symlink(secret, path.join(store.paths.assets, file))
    const { images } = await sharedFlow(store, 'onboarding', 1, { comments: false })
    expect(Object.keys(images)).toHaveLength(3)
    expect(images[file]).toBeUndefined()
  })

  it('comments and "Looks good" marks only on request, and only the sent comments', async () => {
    const { store } = await published()
    await store.createComment('onboarding', pin('welcome', 'Sent'))
    await store.sendAll('onboarding')
    await store.agentReply('c_1', 'Fixed it', 'secret-agent')
    await store.humanReply('onboarding', 'c_1', 'This reply isn’t sent yet')
    await store.createComment('onboarding', pin('welcome', 'Draft'))
    await store.approve('onboarding', 'signup', 1)

    expect(await sharedFlow(store, 'onboarding', 1, { comments: false })).toMatchObject({ comments: [], approved: [] })
    const { comments, approved, state } = await sharedFlow(store, 'onboarding', 1, { comments: true })
    // Ids only: when it was marked and the hash of the screen stay at home.
    expect(approved).toEqual(['signup'])
    expect(comments.map((comment) => comment.thread.map((message) => message.text))).toEqual([['Sent', 'Fixed it']])
    expect(JSON.stringify(comments)).not.toContain('secret-agent')
    expect(comments[0]!.context).toEqual({ nodeTitle: 'Welcome', theme: 'light' })
    expect(state.flows[0]).toMatchObject({ iterations: [1], latestIteration: 1, activeComments: 1 })
  })

  it("text from the flow doesn't break the page and reads back", async () => {
    const { store } = await published()
    const shared = await sharedFlow(store, 'onboarding', 1, { comments: false })
    shared.iteration.title = '</script><b>$& Café "quotes"'
    const page = fillTemplate('<html><head><title>Flowpin</title></head><body></body></html>', shared)

    expect(page.match(/<\/script>/g)).toHaveLength(1)
    expect(page).toContain('<title>&#60;/script&#62;&#60;b&#62;$&#38; Café &#34;quotes&#34;</title>')
    const json = new RegExp(`id="${SHARED_FLOW_ID}">(.*?)</script>`, 's').exec(page)![1]!
    expect((JSON.parse(json) as SharedFlow).iteration.title).toBe(shared.iteration.title)
  })
})
