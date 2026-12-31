<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo-light.svg" width="64" height="64" alt="">
</picture>

# Flowpin

Your coding agent publishes the screens of your app as a flow on a canvas in the browser. You go through the flow the way your users will, place pins right on the screens and click “Send to agent”. Claude Code or Codex gets the comments, changes the code, replies in the threads and publishes the next iteration.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/canvas-dark.png">
  <img src="docs/canvas-light.png" alt="The canvas with a sign-up flow: phone screens joined by arrows, numbered pins on them, and an open thread where the person asks for fewer fields and Claude Code answers that it’s fixed.">
</picture>

Everything is local: the data lives in `.flowpin/` in your repository, and the server listens only on `127.0.0.1`.

> **Status:** early version, built for personal use. Developed and tested on macOS. Linux should work but hasn’t been tested. On Windows, `flowpin init` and waiting for comments probably won’t work yet.

## Install

You need Node.js 20.19 or newer and git. There is no npm package.

```bash
git clone https://github.com/franksea-art/flowpin.git
cd flowpin
npm install                        # also builds the project into dist/
npm link                           # makes the flowpin command available everywhere
```

Keep the folder: the command runs from it.

To update, run `git pull && npm install` in the same folder. Then, in every project, run `flowpin serve --stop` and `flowpin init`, restart the agent and reload the canvas tab: the server runs the old version until it’s stopped, and `init` updates the agent’s instructions.

Web screens are captured with Playwright’s Chromium if it’s installed, otherwise with Google Chrome from your computer, otherwise with Edge. If you have none of them, run `npx playwright install chromium` once.

> Don’t run `npx flowpin`: Flowpin isn’t on npm, so a package with this name there would be someone else’s.

## Connect it to your project

In your repository’s folder:

```bash
flowpin init
```

The command shows every change and asks before applying it:

| What | Where |
|---|---|
| Settings | `.flowpin/config.json` |
| Keep images and your personal settings out of git | `.gitignore` |
| MCP server for Claude Code, only for this project | `claude mcp add` |
| Claude Code hooks | `.claude/settings.local.json` |
| Skill for Claude Code | `.claude/skills/flowpin/SKILL.md` |
| MCP server for Codex | `.codex/config.toml` |
| Instructions for Codex | a section in `AGENTS.md` |

Then restart the agent so it sees the new MCP server. On the first run Codex asks whether you trust the project: it doesn’t read `.codex/config.toml` without that.

## How to use it

1. Tell the agent: “Capture the app screens and show the flow on Flowpin”. The canvas opens in the browser by itself.
2. Press P to play the flow: it goes screen by screen, and you pick what the user does next. You can comment on a screen without stopping. Afterwards the canvas shows the path you took.
3. Press C, click a place on a screen and write a comment, or drag to select an area. To comment on a whole screen, select it and use the field at the bottom of the Comments panel. Enter saves, Shift + Enter adds a line. If the column is too narrow, drag its left edge.
4. If a screen is fine, press “Looks good” in the viewer. The canvas counts how many are left, and the agent knows to leave these screens alone. The mark comes off by itself when the screen changes. When every screen has one and every comment is resolved, the canvas gives you a phrase for the chat: a mark alone doesn’t wake the agent.
5. Click “Send to agent”, on the canvas or right in the viewer. The canvas shows whose turn it is: the agent is waiting for feedback, it has the comments, or it hasn’t picked them up yet. If the comments wait for the agent, or it took them and went silent, copy the phrase for the chat.
6. The agent replies in the threads and publishes a new iteration, and the canvas tells you about it. Everything fixed is under “Waiting for you”: compare it, then resolve the thread and the next one opens, or send it back with a reply.

The keys are the ones you know from Figma: ⇧1 shows the whole flow, ⇧2 the selected screen, + and − zoom, holding Space moves the canvas. ⌘K searches screens and comments, ? lists all the keys. Right-click a screen to copy it and paste it into Figma, or to download it as PNG.

You can compare a changed screen with the previous iteration. Next to “After” in the viewer there are “Side by side” and “Slider” (one on top of the other, you move the divider). A narrow window has only the slider. “Compare” in “What’s new” opens the first changed screen, and ← and → take you to the rest.

If the agent captured the screens in two themes, the header has a “Light / Dark” switch. It changes the screens, not the canvas. A comment remembers the theme you placed it in.

You don’t have to go back to the chat. After publishing, Claude Code leaves the `flowpin wait` command running in the background: when you send comments, the command finishes and wakes the agent up. It waits for up to two hours, then the agent runs it once more. If the agent isn’t waiting after all, the canvas says so when you send: write the agent any message, and a hook reminds it about the comments. Codex can’t be woken up this way, so ask it to pick up the comments from the canvas.

## Commands

```bash
flowpin serve                  # start the canvas and print the link
flowpin serve --stop           # stop this project's server
flowpin wait                   # wait for "Send to agent" and print the comments; the agent runs it itself
flowpin comments --open --json # new comments without MCP, doesn't change statuses
flowpin capture web http://localhost:3000/welcome --node welcome --viewport 390x844
                               # --theme both captures the light and the dark version,
                               # --hotspot 'text=Continue' measures a button for Play
flowpin capture web http://localhost:3000 --list .flowpin/captures/screens.json
                               # many screens at once
flowpin login http://localhost:3000
                               # sign in once to capture screens behind a sign-in
flowpin export onboarding      # the flow as one HTML file, to share it
```

All options: `flowpin --help`. The agent starts the server by itself. If port 4848 is taken by another project, the next free one is used.

## Capture your own app

**A site or a web app.** Start it and ask the agent to capture the screens. You may also need one of these:

- **Screens behind a sign-in.** `flowpin login http://localhost:3000` opens a browser window: sign in there and close it. The sign-in is remembered for this address and used for the screenshots. It’s stored in your home folder, outside the project, so it can’t get into git or into a shared file. To delete it, run the same command with `--forget`. Signing in with Google may fail in this window, because Google doesn’t allow browsers controlled by a program. Use an email or a test user instead. The screenshots show what this account sees: names, emails, amounts. To show a flow to others, sign in to an account with demo data.
- **A theme switch inside the app.** If the light and dark screenshots come out the same, the agent finds where the app keeps its theme and writes it to `capture.theme`. For a single screenshot, use `--theme-store localStorage:theme=light,dark`.
- **A screen that opens only after a click.** The agent gets there by itself: `--do 'click text=Next'`.

**A mobile app.** Give the agent a folder with screenshots from your phone: AirDrop them to a Mac and send the path in the chat. The agent looks at them, puts them in order and publishes. File names don’t matter. HEIC works too: on a Mac, the agent converts such files to PNG first. Don’t forget empty screens and errors. Send the same screens again after changes, and they take their places in a new iteration.

## Share a flow

The Share button in the header or `flowpin export <flow id>` puts the iteration into one HTML file. Send it in a chat or upload it to any hosting: it opens with a double click, without the internet or a server, and is view-only.

Play works in the file too, so anyone can go through the flow. Comments and “Looks good” marks get into it only if you ask for them: “With comments” or `--comments`. Drafts, code paths, capture addresses, git branches and commits are never in it, and only the path is left of a screen’s address: `/welcome`. The screens themselves and the agent’s texts (notes and “What’s new”) are visible as they are, so check them for anything private. If the screens were captured in a real account, its data leaves with the file.

## What is stored

```
.flowpin/
  config.json      port, sending in a batch or instantly, whether to open the canvas, capture size and theme
  flows/<id>/      the flow, its iterations, comments and “Looks good” marks: committed with the code
  assets/          screen images, in .gitignore
  captures/        temporary screenshots, in .gitignore
  crops/           crops around pins, in .gitignore
```

What only you should have isn’t in the project: the port, the token of the canvas link, the server log, the sign-ins for capturing and the list of comments you wrote. It’s in `~/.local/state/flowpin/`, closed to other accounts on the computer.

## Safety

- The server answers only this computer, and only with the token from the link. Other sites open in your browser can’t read the canvas or change anything on it.
- Comments are in the repository, so they can come from someone else: with a pull request or a cloned project. The agent does what comments say, so it gets only the ones you wrote on this computer. The rest are on the canvas, marked “From the repository”, and go to the agent when you click “Send to agent”, exactly as you see them. A thread that someone changed, or your own comment from another computer, waits for the click too.
- Addresses in published flows lose passwords and keys: `?token=abc` becomes `?token=…`, `?tab=billing` stays. A key inside the path, as in `/reset/8f3a9c`, stays too: capture such screens with test data. Screenshots and texts are saved as they are.
- Flowpin doesn’t follow links to files outside `.flowpin/`, and `init` doesn’t write through links that lead out of the project.

## Try it without an agent

```bash
npm run demo             # onboarding of 6 screens with errors and a side branch
npm run demo -- --v2     # the second iteration: a changed and a removed screen
```

## Development

```bash
npm run build
npm run typecheck
npm test
```

How the project is organized: [CLAUDE.md](CLAUDE.md). The design: [docs/SPEC.md](docs/SPEC.md). Why things are the way they are: [docs/DECISIONS.md](docs/DECISIONS.md).

## License

[MIT](LICENSE).

The idea of showing a product as a flow of real screenshots comes from [ui-journey-review](https://github.com/OffloopHQ/ui-journey-review). Built with [React Flow](https://reactflow.dev) for the canvas, [Fluid Functionalism](https://www.fluidfunctionalism.com) for the components and [Tabler Icons](https://tabler.io/icons), all under the MIT license. The files of Fluid Functionalism are copied into this repository; their license is in [web/LICENSE-fluid-functionalism.txt](web/LICENSE-fluid-functionalism.txt). The fonts are [Inter](https://github.com/rsms/inter) and [Geist Mono](https://github.com/vercel/geist-font), under the SIL Open Font License 1.1.
