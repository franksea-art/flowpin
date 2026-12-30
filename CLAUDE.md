# Flowpin

A local tool: the agent publishes a flow of screens to a canvas in the browser, the person places pins and marks screens “Looks good”, and both go back to the agent over MCP. The design is in `docs/SPEC.md`, the reasons behind it are in `docs/DECISIONS.md`.

## Structure

- `src/shared`: zod schemas, carrying pins over, card sizes. Shared by the server and the canvas: the contract changes here.
- `src/server`: HTTP, WebSocket, the `.flowpin/` storage, the ELK layout. `127.0.0.1` only.
- `src/mcp`: a stdio proxy to the server, six tools.
- `src/adapters`: capturing, knows nothing about flows. `file` (a ready image), `web` (a page), `browser` (which browser to use), `login` (the person's sign-in), `actions` (`--do` actions).
- `src/cli`: commands, `init`, Claude Code hooks. `src/cli/wait.ts` is `flowpin wait`: the agent waits for comments in the background, and the end of the command wakes it up. `src/cli/capture.ts` is `flowpin capture`: one screen, a `--list` batch, both themes, `--hotspot` to measure where a button is.
- `src/server/approvals.ts`: which “Looks good” marks still hold. They are worked out on every read from the look of the screen and its comments.
- `src/server/own.ts`: which comments were written on this computer or handed over with “Send to agent”. The agent gets only those: `comments.json` comes with the repository, and anyone can write to it. A new field the agent reads in a comment goes into `printOf`.
- `src/server/addresses.ts`: removes keys from addresses before they get into git or into a shared file.
- `src/server/share.ts`: a flow as a single HTML file. It holds the same canvas, built by `web/vite.share.config.ts`; the data is inside the page, see `isShared` in `web/src/lib/api.ts`.
- `web`: the canvas. React, Tailwind v4, Fluid Functionalism on Base UI, Tabler icons, React Flow. Data comes only through `web/src/lib/use-canvas.ts`. The native size of a screenshot in the viewer is computed in `web/src/lib/screen-size.ts`. Every key the canvas answers to is listed in `web/src/lib/shortcuts.ts`: the buttons, the hints and the ? window read it, so a new key goes there first.
- `web/src/components/play`: Play, going through a flow. The steps are pure logic in `play-path.ts`, without React.
- `web/src/lib/side-width.ts`: the width of the right column, shared by the canvas, the viewer and Play. What stands beside the column is placed by `panels.coveredRight`, not by a number: it follows the edge while it's dragged.
- `web/src/components/ui`, and the files with `"use client"` in `web/src/lib` and `web/src/hooks`, are the Fluid Functionalism library. Don't edit them, wrap them: an update would erase the edits. Only the files the canvas uses are kept. To add a component, run `npx shadcn@latest add @fluid/base/<name>` in `web/` (without `base/` if there is only one version), then move its packages to the root `package.json`.
- `skill/SKILL.md`: instructions for the agent. `init` builds the `AGENTS.md` section for Codex from the same file.

## Commands

- `npm run build`: build the server, the canvas and the single-file canvas (`dist/share`, for Share) into `dist/`.
- `npm run typecheck`, `npm test`.
- `npm run demo`: publish the demo flow; `npm run demo -- --v2` publishes the second iteration.

## Rules

- The canvas edits nothing but comments and the “Looks good” marks. Only the agent writes flows, and only the person sets the mark.
- Only the person sets `resolved`; the agent sets `addressed` and `wontfix`. `src/server/store.ts` checks this.
- Iterations are immutable. Files are written through `writeFileAtomic`.
- The server computes the layout and sizes (`src/server/layout.ts`), the canvas draws from ready `x`, `y`, `width`, `height`. The height of a card's header and the gaps are in `src/shared/layout.ts`. `BRANCH_GAP` between rows of branches holds the lines and the branch title at small zoom: if you change it, check `branch-frame.tsx`.
- Never crop the image in a card: pin coordinates are percentages of it. The light and dark versions of a screen have the same proportions and share their pins.
- Nothing internal goes into a shared file: paths, capture addresses, the repository, drafts. For every new field in the schema, decide in `share.ts` whether others may see it.
- Everything in `.flowpin/` can come from someone else's repository, links included. Don't take paths from its files, read and write pictures through `readPicture` and `refuseLinks`, and keep what must stay private in `projectPaths(root).state`, outside the project.
- `~/.local/state/flowpin/*/logins` holds the keys of the person's sign-in to their app. Don't read, print, commit or publish them. What is typed through `--do fill` doesn't get into errors or capture details either: it can be a password.
- An exception in the server's `upgrade` handler or an unhandled socket `error` stops the whole server, and any web page can send such a request. Handle both.
- Import interface images with `?inline`: in a shared file and without a connection there is nowhere to load them from.
- The canvas will be printed to PDF later: cards are ordinary DOM, without `<canvas>` drawing and without hiding nodes beyond the edge of the screen.
- Everything is in English: interface, messages, docs, comments, commits. The interface speaks to the person as "you", in sentence case.
- The logo outline is repeated in four files, change all of them: `web/src/components/logo.tsx`, `web/src/assets/icon.svg`, `docs/logo-light.svg`, `docs/logo-dark.svg`.
