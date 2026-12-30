import path from 'node:path'
import { loadImage, type LoadedImage } from '../adapters/file.js'
import type { Asset, CaptureMeta, FlowBranch, FlowEdge, FlowInput, Iteration } from '../shared/schema.js'
import { withoutSecrets } from './addresses.js'
import { UserError } from './errors.js'
import { exists, refuseLinks, sha256, writeFileAtomic } from './files.js'
import type { UnplacedNode } from './layout.js'
import type { ProjectPaths } from './project.js'

/**
 * Checks the graph's links. Duplicate ids are an error: comments are attached to ids. Everything else is repaired
 * and returned as a warning, so the agent can fix it in the next publish.
 */
export function checkGraph(input: FlowInput): { edges: FlowEdge[]; branches: FlowBranch[]; warnings: string[] } {
  const warnings: string[] = []
  for (const [name, items] of [
    ['nodes', input.nodes],
    ['edges', input.edges],
    ['branches', input.branches],
  ] as const) {
    const seen = new Set<string>()
    for (const { id } of items) {
      if (seen.has(id)) throw new UserError(`${name}: id “${id}” is used twice. Ids must be unique`)
      seen.add(id)
    }
  }

  const ids = new Set(input.nodes.map((node) => node.id))
  const edges = input.edges.filter((edge) => {
    const missing = [edge.from, edge.to].filter((id) => !ids.has(id))
    if (missing.length > 0) warnings.push(`Transition “${edge.id}” skipped: no node ${missing.join(', ')}`)
    return missing.length === 0
  })

  const taken = new Map<string, string>()
  let branches: FlowBranch[] = []
  for (const branch of input.branches) {
    if (!ids.has(branch.from)) {
      warnings.push(`Branch “${branch.id}” skipped: no node ${branch.from}`)
      continue
    }
    const nodes = branch.nodes.filter((id) => {
      if (!ids.has(id)) warnings.push(`Branch “${branch.id}”: no node ${id}`)
      else if (id === branch.from) warnings.push(`Branch “${branch.id}”: ${id} is the node it starts from, so it can’t be inside`)
      else if (taken.has(id)) warnings.push(`Node ${id} is already in branch “${taken.get(id)}”, removed from “${branch.id}”`)
      else {
        taken.set(id, branch.id)
        return true
      }
      return false
    })
    if (nodes.length > 0) branches.push({ ...branch, nodes })
  }
  if (taken.size === ids.size) {
    warnings.push('Every node ended up in a branch, so there is no main path. Branches ignored')
    branches = []
    taken.clear()
  }

  const incoming = new Map<string, FlowEdge[]>()
  for (const edge of edges) incoming.set(edge.to, [...(incoming.get(edge.to) ?? []), edge])
  const connected = new Set(edges.flatMap((edge) => [edge.from, edge.to]))
  for (const node of input.nodes) {
    if (ids.size > 1 && !connected.has(node.id)) warnings.push(`No transition leads to node “${node.id}”`)
    const into = incoming.get(node.id) ?? []
    if (!taken.has(node.id) && into.length > 0 && into.every((edge) => edge.tone === 'error')) {
      warnings.push(`Only error transitions lead to “${node.id}”, but it’s on the main path. Move it to branches`)
    }
  }
  return { edges, branches, warnings }
}

/** The proportions of the light and dark versions may differ by one rounding pixel, no more. */
const SAME_RATIO = 0.01

/** Copies images into the storage by hash and marks what changed since the last iteration. */
export async function prepareNodes(
  input: FlowInput,
  previous: Iteration | undefined,
  paths: ProjectPaths,
): Promise<{ nodes: UnplacedNode[]; warnings: string[] }> {
  const warnings: string[] = []
  const before = new Map(previous?.nodes.map((node) => [node.id, node]))
  // All images are read and checked first: if one is bad, nothing gets written to disk.
  const loaded = await Promise.all(
    input.nodes.map((node) =>
      Promise.all([
        node.image && node.image.text === undefined ? loadImage(node.image, paths.root, node.id) : undefined,
        node.imageDark ? loadImage(node.imageDark, paths.root, node.id) : undefined,
      ]),
    ),
  )

  const nodes = await Promise.all(
    input.nodes.map(async ({ image, imageDark: _, route, capture, captureDark, ...fields }, i): Promise<UnplacedNode> => {
      const [light, dark] = loaded[i]!
      const node: Omit<UnplacedNode, 'change'> = {
        ...fields,
        route: route && withoutSecrets(route),
        text: image?.text,
        asset: light && (await storeImage(light, paths)),
        capture: committed(capture ?? light?.capture),
      }
      if (light && dark && sameRatio(light, dark)) {
        node.assetDark = await storeImage(dark, paths)
        node.captureDark = committed(captureDark ?? dark.capture)
      } else if (light && dark) {
        warnings.push(
          `Screen “${node.id}”: the dark version ${dark.width}×${dark.height} doesn’t match the proportions of the light one ${light.width}×${light.height} and was skipped, because pins would land in the wrong place. Capture both the same way`,
        )
      }
      const old = before.get(node.id)
      return { ...node, change: !old ? 'new' : fingerprint(old) === fingerprint(node) ? 'same' : 'changed' }
    }),
  )
  return { nodes, warnings }
}

/** An iteration is committed with the code. */
function committed(capture: CaptureMeta | undefined): CaptureMeta | undefined {
  return capture?.target ? { ...capture, target: withoutSecrets(capture.target) } : capture
}

async function storeImage(picture: LoadedImage, paths: ProjectPaths): Promise<Asset> {
  const hash = sha256(picture.data)
  const file = `${hash}.${picture.extension}`
  const target = path.join(paths.assets, file)
  await refuseLinks(paths.assets)
  if (!(await exists(target))) await writeFileAtomic(target, picture.data)
  return { file, sha256: hash, width: picture.width, height: picture.height }
}

function sameRatio(a: LoadedImage, b: LoadedImage): boolean {
  return Math.abs((a.height / a.width) / (b.height / b.width) - 1) <= SAME_RATIO
}

/** A screen counts as changed when its picture differs, light or dark. Nodes without a picture are compared by text. */
export function fingerprint(node: Omit<UnplacedNode, 'change'>): string {
  if (node.asset) return [node.asset.sha256, node.assetDark?.sha256].join()
  return JSON.stringify([node.kind, node.title, node.description ?? '', node.text ?? ''])
}
