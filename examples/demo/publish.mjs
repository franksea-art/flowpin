// Publishes the demo flow to the canvas without an agent: npm run demo. With --v2, the second iteration with changes.
// Needs a built version: npm run build.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { AgentClient } from '../../dist/server/client.js'

const root = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '')
const flow = JSON.parse(await readFile(new URL('./flow.json', import.meta.url), 'utf8'))

if (process.argv.includes('--v2')) {
  flow.summary = 'A counter of chosen topics and a clearer button. The “Email taken” screen is gone: the error is now under the field'
  const interests = flow.nodes.find((node) => node.id === 'interests')
  interests.image.path = 'examples/demo/images/interests-v2.png'
  interests.imageDark.path = 'examples/demo/images/interests-v2-dark.png'
  flow.nodes = flow.nodes.filter((node) => node.id !== 'email-taken')
  flow.edges = flow.edges.filter((edge) => edge.to !== 'email-taken')
  flow.branches[0].nodes = ['net-error']
}

const result = await new AgentClient(root).publish(flow, 'Demo')
console.log(`Iteration ${result.iteration}: ${result.url}`)
for (const warning of result.warnings) console.log(`Warning: ${warning}`)
