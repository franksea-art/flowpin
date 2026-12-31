# Flowpin: a canvas of app flows with comments over local MCP

Flowpin is a local tool. A coding agent shows the flow it built on a canvas, and a person leaves pin comments that go back to the agent through a local MCP server. The canvas doesn't depend on a stack: all it needs is images and JSON.

This document describes the idea and the design. Parts marked **planned** don't exist yet. Reasons behind particular choices are in [DECISIONS.md](DECISIONS.md).

## Problem and goals

When an agent builds a feature, the person sees the result in pieces: a screenshot in the chat, a localhost link, a diff. The whole flow (screens, transitions, branches, errors) is out of sight, and feedback has to be retyped into the chat: "the button on the third screen is wrong". The agent loses track of which screen and which place that means.

[ui-journey-review](https://github.com/OffloopHQ/ui-journey-review) solves the first half: the agent collects a `journey.json` with screenshots and builds a static offline site with a canvas from it. The site is for viewing: comments don't go back to the agent. [Agentation](https://github.com/benjitaylor/agentation) and [Vibe Annotations](https://github.com/RaphaelRegnier/vibe-annotations) solve the second half: comments on the elements of a live web page go to the agent through local MCP. They work on the running page, not on a map of the whole flow, and mobile app screenshots are outside their scope. [Plannotator](https://github.com/backnotprop/plannotator) opens plans, documents, diffs and local pages for review and returns the feedback to the agent; it isn't built around a flow of screens either. (As their READMEs described them in December 2026.)

**Goals**

- The agent publishes a flow with a single call: screens, transitions, branches, error states.
- The person sees the whole flow on one canvas, goes through it the way a user would, and comments on a screen, a point or an area of it.
- Comments reach the agent with structure: screen, coordinates, text, version of the flow.
- The agent replies to a comment and publishes a new iteration on the same canvas; the changes are visible.
- Any stack: web, React, Electron, iOS, Android, Flutter, React Native, CLI and TUI.
- Everything is local and lives in git: no account, no cloud, no site to build.

**Not goals**

- Editing on the canvas. Screens can't be moved, text can't be changed, nothing can be drawn. Only viewing, comments and the "Looks good" mark.
- Running the app's code inside the canvas. The canvas doesn't know how to build or start the project.
- Replacing Figma or design reviews. The source of truth is what the code actually rendered.
- Teamwork and the cloud. This is a tool for one person's review; to show a flow to others, export it to a file.

## The loop and the roles

One loop is one iteration of the flow: the agent publishes, the person comments, the agent picks up the comments, changes the code, captures the screens again and publishes the next iteration on the same canvas.

1. The agent builds a feature and captures the screens with an adapter, or supplies image files itself.
2. The agent calls `publish_flow`. The canvas on `localhost` updates by itself.
3. The person looks at the flow and places pins: on a point of a screen, on an area of it or on a whole screen. Every pin is a thread. Screens that need nothing more get "Looks good".
4. The person clicks "Send to agent" (a batch), or every comment leaves right away, depending on the setting.
5. The agent gets the comments (see "How the agent finds out about new comments").
6. The agent makes the changes, replies in the thread and sets the `addressed` status with `resolve_comment`.
7. The agent publishes iteration N+1. The canvas shows the difference: new, changed and removed screens.
8. The person resolves the thread or reopens it if the fix isn't right.

**Two ways to build a flow**

- **Along the way.** The agent publishes after every finished screen or step, and the canvas grows with the feature. Every time the agent sends the whole flow it knows about, and the server works out what was added and what changed.
- **An existing app.** If the code is already there, the agent goes through the app once, captures all screens and states (loading, empty, error, success) and publishes the whole flow as one iteration.

Both ways use the same `publish_flow`. Only the agent's skill tells them apart: when to publish and how many screens to capture at a time.

**Roles**

| Role | Who | What they can do |
| --- | --- | --- |
| Reviewer | A person in the browser | View flows and iterations, go through a flow in Play, place pins, reply in threads, resolve and reopen threads, mark screens "Looks good", send a batch to the agent |
| Agent | Claude Code and Codex | Publish flows, capture screens, read comments, reply in threads, mark them `addressed` or `wontfix` |
| Flowpin server | A local process | Store flows and comments, serve the canvas, hand comments to the agent, keep images intact |

The agent can't resolve a thread: the last word belongs to the person. The person can't change the flow, only comment on it and mark its screens. The agent and the browser never talk directly: everything goes through one local server, and adapters only supply images.

## The canvas

The canvas is one page on `localhost`: flows and screens on the left, an endless canvas in the middle, comments on the right. Nothing can be edited except comments and the "Looks good" mark.

**Layout**

- The main path runs left to right. Branches and errors sit under the screen they start from, and collapse.
- The server computes coordinates from the graph. The agent sends only nodes and transitions, never `x` and `y`.
- Node kinds: `screen` (a screenshot), `decision` (a question), `note` (text without an image, for a screen that isn't captured yet), `external` (an email, a push, a third-party service).
- Transitions are labeled with an action ("Tapped Continue"). The `error` tone draws a red line for refusals and failures.
- Mobile screens are tall cards, web and desktop screens are wide ones, a terminal is a block of monospaced text.
- Navigation: pan, zoom, zoom to fit, a minimap, a list of screens. Clicking a screen opens it large in the viewer. ⌘K searches screens and comments.
- The right column, on the canvas, in the viewer and in Play, widens from 320 to 640 px: drag its left edge or press the arrow keys on it, double-click to reset. The width is the same everywhere, and the browser remembers it.
- Keys are the ones designers know from Figma: ⇧1 fits the flow, ⇧2 the selected screen, + and − zoom, holding Space moves the canvas. ? lists every key.
- Right-clicking a screen copies it as an image, to paste into Figma, or downloads it as PNG.

**Comments**

| On what | How to place it | What the agent gets |
| --- | --- | --- |
| A point on a screen | Click in comment mode (C) | `nodeId`, coordinates in % of the image |
| An area of a screen | Drag over the screenshot in comment mode, or press Alt + arrow keys from the point | `nodeId`, the area in % of the image: `x`, `y` of its top left corner, `w`, `h` |
| A whole screen | Select it and write in the field of the Comments panel, or write in Play while going through the flow | `nodeId` |
| A transition, a whole flow | **Planned** | The types are already in the schema |

- A pin is a circle with a number. Its color shows the status. An area is a frame with the pin on its top right corner. Zoomed out below 50%, the canvas shows only the pins, and the frame of the selected one.
- A thread holds the person's first comment, then replies from the agent and the person.
- A comment is a change or a question: the agent answers a question and changes the code for a change.
- Drafts pile up until the person clicks "Send to agent". Sending each one right away is a setting.

**Comment statuses**

`draft` → `open` (sent to the agent) → `acknowledged` (the agent picked it up) → `addressed` (the agent says it's fixed) → `resolved` (the person confirmed). From `addressed` the person can return it to `open` with a new reply. The agent sets `wontfix` with an explanation, and the person resolves it.

**"Looks good"**

- The person marks a screen in the viewer, from the screen's menu or with G. The mark shows on the card, in the screen list and in search. The list and the viewer count "12 of 30" and jump to the next screen without the mark.
- Only screens with an image or text take the mark: a decision or a note has nothing to accept.
- A mark holds while the screen looks the same. It comes off when the image changes, or when the screen gets a newer "Change" comment that isn't resolved yet. There is no "Needs work" mark: a comment says the same and says why.
- The agent gets the marks with the comments, and after publishing it learns which marks its changes took off.

**Play**

- Play goes through the flow screen by screen, as a user of the app would. The actions that lead on are named by the labels of the transitions, and a fork is a list to pick from. A decision shows its question over the screen it was asked on.
- If a transition has a `hotspot`, the place is drawn on the screenshot and pressing it leads on. A click beside it shows where the places are.
- Back follows the walked path, not the order of screens. At the end of a path, Play offers the last fork with something left to try.
- The column beside the screen holds every control: the step and how many screens you've seen, the path so far, what happens next with Back, and a field for a comment on this screen. Of the screens, only the ones reachable from the start of the pass count.
- After Play the canvas marks the walked path until the person hides it. Play doesn't change the flow, and the only thing it sends is a comment. In a shared file there is no field for one, and the rest works.

**Iterations**

- Every `publish_flow` with the same `flowId` creates a new iteration (1, 2, 3…). Old ones aren't deleted.
- The header has an iteration switcher. The latest one opens by default.
- The server marks nodes as new, changed (a different image hash) or removed. In the viewer, a changed screen can be compared with the previous iteration: side by side or with a slider.
- A comment belongs to the iteration it was placed on. Open pins carry over to the screen with the same id. If the screen is gone, the comment moves to the "Detached" list.

## Data model

There are two objects: a flow (a graph of screens, immutable within an iteration) and a comment (alive, changes its status). The agent writes only flows and replies, the person writes only comments and "Looks good" marks.

**Flow: what the agent passes to `publish_flow`**

```json
{
  "flowId": "onboarding",
  "title": "New user onboarding",
  "platform": "mobile",
  "source": { "repo": "reader-app", "branch": "feat/onboarding", "commit": "a1b2c3d" },
  "summary": "Added a step for choosing interests and a network error",
  "nodes": [
    { "id": "welcome", "kind": "screen", "title": "Welcome",
      "image": { "path": ".flowpin/captures/welcome.png" },
      "state": "default", "route": "/welcome", "codeRefs": ["src/screens/Welcome.tsx"] },
    { "id": "has-account", "kind": "decision", "title": "Has an account?" },
    { "id": "net-error", "kind": "screen", "title": "No connection", "state": "error",
      "image": { "path": ".flowpin/captures/net-error.png" } }
  ],
  "edges": [
    { "id": "e1", "from": "welcome", "to": "has-account", "label": "Tapped “Get started”",
      "hotspot": [12, 80, 76, 8] },
    { "id": "e2", "from": "has-account", "to": "net-error", "label": "Timeout", "tone": "error" }
  ],
  "branches": [
    { "id": "errors", "from": "welcome", "title": "Errors", "nodes": ["net-error"] }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `flowId` | yes | A stable id. Publishing again with the same id creates a new iteration |
| `nodes[].id` | yes | A screen id that stays the same between iterations: comments are attached to it |
| `nodes[].kind` | yes | `screen`, `decision`, `note`, `external` |
| `nodes[].image` | for `screen` | `path` (a local file), `base64` or `text` (a terminal screenshot) |
| `nodes[].imageDark` | no | The same screen in the dark theme, with the same proportions |
| `nodes[].state` | no | `default`, `loading`, `empty`, `error`, `success` |
| `nodes[].codeRefs` | no | Files and components that render the screen: they help the agent find what to change |
| `edges[].hotspot` | no | What the user presses to get to the next screen: `x`, `y`, `w`, `h` on the source screen, in %. In Play it is drawn over the screenshot and leads on when pressed. `flowpin capture --hotspot` measures it |
| `edges[].tone` | no | `neutral` or `error` |
| `branches` | no | Collapsible groups under a screen of the main path |
| `source` | no | Repository, branch, commit |

On publish, the server copies the images into its storage and computes their `sha256`, sizes and the layout.

**Comment: what the agent gets from `get_comments`**

```json
{
  "id": "c_7",
  "flowId": "onboarding",
  "iteration": 3,
  "target": { "type": "point", "nodeId": "welcome", "x": 48.2, "y": 81.0 },
  "kind": "change",
  "status": "open",
  "thread": [
    { "author": "human", "at": "2026-01-14T21:03:00Z", "text": "The button should be primary and full width" }
  ],
  "context": {
    "nodeTitle": "Welcome",
    "codeRefs": ["src/screens/Welcome.tsx"],
    "crop": ".flowpin/crops/onboarding-c_7.png"
  }
}
```

An area comes as `{ "type": "area", "nodeId": "welcome", "x": 6, "y": 80, "w": 88, "h": 12 }`.

`context.crop` is a crop of the screen around the pin with a marker drawn on it: a circle on the point or a frame around the area. An agent that can see images sees where the person pointed instead of guessing from percentages.

## MCP: tools and delivery of comments

The hard part isn't the tools, it's how the agent finds out about new comments: an MCP server can't start the agent's turn, so several channels are needed.

**Tools**

| Tool | Parameters | Returns |
| --- | --- | --- |
| `publish_flow` | A Flow object (see the data model) | Iteration, canvas URL, validation warnings, `approved` and `approvalLost` (screens marked "Looks good" and the ones that lost the mark), what to do next |
| `get_comments` | `flowId?`, `status?` (`open` by default), `since?`, `includeCrops?` | A list of comments and the screens marked "Looks good". Returned comments become `acknowledged` |
| `wait_for_comments` | `flowId?`, `timeoutSec?` | Holds the call until the person sends a batch. On timeout: an empty list and advice to call again |
| `reply_comment` | `commentId`, `text` | The updated thread |
| `resolve_comment` | `commentId`, `status` (`addressed` or `wontfix`), `note`, `fixedInIteration?` | The updated comment |
| `list_flows` | none | Flows, their iterations and the number of new comments |

Every answer of every tool ends with the line `pending_comments: N`, so the agent notices new comments whenever it touches the canvas.

**How the agent finds out about new comments**

| Channel | How it works | Where it works |
| --- | --- | --- |
| Background command | After `publish_flow` the agent runs `flowpin wait` in the background and ends its turn. When the person sends comments, the command finishes and the client wakes the agent up | Claude Code |
| Waiting call | After `publish_flow` the agent calls `wait_for_comments` in a loop | Any MCP client, the main channel for Codex |
| Stop hook | `flowpin hook stop`: while there are new comments, the hook doesn't let the agent end its turn and hands them over | Claude Code |
| Prompt hook | `flowpin hook prompt` adds a line about new comments to the context | Claude Code |
| Counter in answers | `pending_comments: N` in every tool answer | Any MCP client |
| CLI | `flowpin comments --open --json` for agents without MCP and for scripts | Any terminal |

The canvas always shows whose turn it is: the agent is waiting for feedback, the comments are with the agent, or they are sent but nobody has picked them up yet. Where the agent won't go on by itself, a ready-made phrase for the chat is right there: nobody picked the comments up, the agent took them and has done nothing for 15 minutes ("No answer yet"), or every screen looks good and every comment is resolved.

**Transport**

- The agent starts `flowpin mcp` over stdio. It is a thin proxy: it finds or starts one background server per project.
- The background server holds the storage, the HTTP API and the WebSocket for the canvas. Several agent sessions and several browser tabs see the same thing.
- Security: `127.0.0.1` only, `Host` and `Origin` checks against DNS rebinding, a random token in the canvas URL. Before sending the token, the agent's side checks that the program on the port already knows it.
- Comments are delivered only if they were written on this computer. The ones that came with the repository are marked on the canvas and wait for "Send to agent"; until then the agent learns only how many there are, from `note` in the `get_comments` answer, and can't reply to them.

## Capture adapters

Any stack works because the canvas needs only an image or text. An adapter is a small module that captures a screen with the platform's own tool. If there is no adapter, the agent captures the screen itself and passes `image.path` or `image.base64`.

| Stack | Adapter | Captures with | State |
| --- | --- | --- | --- |
| Web | `web` | Playwright: open a URL, wait for a selector, capture the viewport or an element; light and dark themes, a saved sign-in, actions before the screenshot, many screens at once | Ready |
| Anything else | `file` | The agent supplies a PNG, JPEG or WebP | Ready |
| iOS | `ios` | `xcrun simctl io booted screenshot` | Planned |
| Android | `android` | `adb exec-out screencap -p` | Planned |
| Electron, Tauri | `electron` | Playwright `_electron.launch`, a system window screenshot | Planned |
| CLI, TUI | `tui` | A pseudo-terminal, the buffer as text | Planned |

- An adapter knows nothing about flows. It returns a file and the details of the capture: device, theme, locale, commit, time. The canvas shows them on the "About the screen" tab.
- Bringing the app to the right state is the agent's job: a URL, a deep link, a fixture, a mock or `--do` actions. Signing in is done by the person, once: `flowpin login URL`.
- A mobile app without a simulator: the person sends a folder of screenshots, the agent puts them in order and publishes them through `file`.
- A screenshot with fixture data is marked `fixture: true`, so the reviewer doesn't take it for the live product.

## Storage

Everything is in the `.flowpin/` folder at the repository root. These are plain files without a database: they can be read, diffed and committed.

```
.flowpin/
  config.json                  port, how comments are sent, capture size and theme
  flows/
    onboarding/
      flow.json                flow details and the latest iteration number
      iterations/
        001.json               the flow after layout: coordinates, image hashes
        002.json
      comments.json            all threads of the flow with their statuses
      approvals.json           screens marked "Looks good", with the hash of how they looked
  assets/                      images by sha256, shared by all iterations
  captures/                    temporary screenshots of the adapters
  crops/                       crops around pins
```

- Iterations are immutable. A new `publish_flow` writes a new file and doesn't touch the old ones.
- An identical screen in two iterations is stored once.
- `init` adds `assets/`, `captures/` and `crops/` to `.gitignore`, and with Claude Code also its personal settings, `.claude/settings.local.json`. The JSON of flows and comments is committed with the code: the flow is versioned by the same git as the feature.
- The server writes files atomically, through a temporary file and a rename.
- Links inside the folder aren't followed: a cloned repository could point them at private files.
- Keys in addresses (`route`, `capture.target`, `source.repo`) are removed before an iteration is written.

What must not travel with the repository is in the person's home folder, `~/.local/state/flowpin/<project>-<hash>/` (or under `XDG_STATE_HOME`), with permissions 700: the port, the token, the server log, the saved sign-ins. The list of comments written on this computer is next to it, one for all projects.

## Sharing

`flowpin export <flowId>` or the Share button puts one iteration into a single HTML file. It opens with a double click, without a server and without the internet, and is view-only. Play works in it. The "Looks good" marks get into the file only together with the comments.

**Planned:** export to PDF. The file would have a cover, the whole flow as one diagram, a page per screen with its pins and threads, and a list of open comments. It would be rendered from the same canvas page with Playwright's `page.pdf()`, so the cards stay ordinary DOM.

## What it's built with

| Part | Choice | Why |
| --- | --- | --- |
| Server and CLI | Node.js, TypeScript, the official MCP SDK | One language with the canvas |
| Canvas | React, TypeScript, Tailwind v4, Fluid Functionalism on Base UI | Components live in the repository and are quick to build with |
| Graph | React Flow (xyflow) | Nodes, lines, minimap, zoom and pan out of the box |
| Layout | ELK | Layered left-to-right layout |
| Live updates | WebSocket | The canvas redraws right after `publish_flow` |
| Capture | Playwright | Works with an installed Chrome or Edge |

## What's next

- Comments on a transition and a whole flow.
- Export to PDF.
- Adapters for iOS, Android, Electron and the terminal.
- Import of `journey.json` from ui-journey-review.
- Setup for other MCP clients.
