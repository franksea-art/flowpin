import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'

// The token, the sign-ins and the list of sent comments live in the home folder. Tests get a temporary one of their own.
const state = await mkdtemp(path.join(tmpdir(), 'flowpin-state-'))
process.env.XDG_STATE_HOME = state
afterAll(() => rm(state, { recursive: true, force: true, maxRetries: 5 }))
