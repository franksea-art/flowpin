# Decisions

Why things are the way they are. The design itself is in [SPEC.md](SPEC.md).

## Server and agents

- **No `npx`.** Flowpin isn't published on npm, so `npx flowpin` would run whatever someone else publishes under this name. The agents' configs call the `flowpin` command, or the full path to the built file if the command isn't in PATH.
- **One server per repository.** If port 4848 is taken by another project, the next free one is used. The port, token and log are in the person's home folder, in `~/.local/state/flowpin/`, not in the project. They used to be in `.flowpin/.runtime/` with its own `.gitignore`, but that doesn't cover files that are already in git: a repository could bring a sign-in file of its own, and the real sign-in would be written over it and committed.
- **The token is permanent** for a project, otherwise an open tab would stop working after a server restart.
- **`wait_for_comments` waits for 50 s** by default, 110 s in Claude Code and 280 s in Codex. Codex cuts a tool off after 60 s, and Claude Code moves a call to the background after 2 minutes. For Codex, `init` writes `tool_timeout_sec = 300` together with the 280 s. The server lowers a larger value from the agent to the limit.
- **MCP over stdio only.** Both agents work with it, so the server has no `/mcp` over HTTP.
- **Drafts are stored by the server**, in `comments.json` with the `draft` status: they survive a reload and are visible in every tab. The agent never gets them.
- **The person's reply in a thread** also waits for "Send to agent" in batch mode and counts in its number. After sending, the thread is `open` again.
- **The pin number is the comment number**, shared across the project: the person and the agent call it the same.
- **A dropped `wait_for_comments` call** returns its comments to `open`, so they don't get lost.
- **Comments become `acknowledged` last**, after everything else that goes out with them is read. An unreadable file, such as one with git conflict markers, gives the agent an error that names it, and the comments wait for the next try.
- **`pending_comments`** counts only `open` ones: sent but not picked up yet.
- **The agent gets only the comments written on this computer.** `comments.json` is committed, so anyone can add a comment to it with a pull request, and the hooks would hand it over as the person's words. The server keeps a list of fingerprints of everything the agent reads in a comment, not of numbers: git can change the text, the name or the context under the same number. Whether a comment was sent is in the fingerprint too: a draft is on the list from the moment it's written, and a branch must not send it. The status isn't, so an older branch where a comment is still open delivers it once more: these are the person's own words, and checking out a branch does the same. The rest wait on the canvas for "Send to agent", even when sending is instant. A warning for the agent next to the text wouldn't be enough: it would still read the text.
- **"Send to agent" names the comments from the repository it takes**, by the same fingerprint: a `git pull` between the look and the click must not add any or change their text. What the canvas doesn't show in a comment goes away or is made again from the iteration: the context, extra messages in a draft, invisible characters.
- **The crop is made anew for every delivery**, and only from the screenshot the person saw, by its `sha256` in the comment: a picture in `crops/` or `assets/` could have come with the repository, and the agent opens it.
- **The canvas names the flow along with the comment's number.** Numbers are shared across the project, but two branches can each create `c_6`, and a merge brings both.
- **The agent's side sends the token only to a server that proves it knows it** (`/api/proof`), and asks before every call: any program can take the port of a stopped server.
- **A background command wakes the agent**, `flowpin wait`, not a tool called in a loop: the turn is over, no tokens are spent, and it can wait for hours. Claude Code channels (`claude/channel`) weren't used: they are a preview, and the agent would have to be started with a special flag. The limit is 115 minutes, slightly less than the two hours Claude Code keeps a background command. Only one run waits: a new one replaces the previous one, otherwise a closed chat could take the comments. Codex keeps `wait_for_comments`.
- **The Stop hook** hands comments over and makes them `acknowledged`, so one comment holds the turn at most once, `stop_hook_active` included.
- **Claude Code hooks** go to the personal `.claude/settings.local.json`: in the shared file they would fail for teammates without `flowpin`. `init` adds this file to `.gitignore`: Claude Code hides it from git only when it makes the file itself.
- **Codex** is set up in the project's `.codex/config.toml`, not in the global file. Codex reads it only in a trusted project. It also has a Stop hook with the same format as Claude Code's, but `init` doesn't set it up yet.
- **No tuples in tool schemas** (`z.tuple`): on seeing `items` as a list, Codex 0.177 silently drops the whole tool. That's how `publish_flow` disappeared because of `hotspot`. A test watches for this.
- **Pins go only on the latest iteration.** The agent would take a comment on an old version of a screen for one about the current version.
- **A changed node** without an image (a decision, a note, a terminal) is detected by its text.
- **A crop of a text screen** isn't an image but the lines around the pin, in `context.excerpt`.

## The canvas

- **Fluid Functionalism** ([site](https://www.fluidfunctionalism.com), MIT) in its Base UI version provides the components. Its files are copied into the repository, and only the ones the canvas uses are kept. The same goes for its styles in `web/src/index.css`: adding a component can bring unused ones back.
- **The theme** is dark by default, D switches it, the browser remembers the choice. The system setting isn't taken into account.
- **`noUncheckedIndexedAccess`** is off in `web/tsconfig.json`: the library's files don't pass with it. The server keeps it on.
- **The canvas takes the whole window**, panels lie on top. `use-viewport-controls.ts` computes the area they leave free.
- **The list of screens** on the left navigates over already loaded data, without new requests.
- **The minimap** is in the bottom corner, only in windows from 1024 px. M hides it, the browser remembers the choice.
- **The note** under a screen's title is `description` in one line. It's visible from 45% zoom on the main path and from 75% in branches: below that the layout has no room for it, and the height of a card's header can't change because old iterations are immutable. For the sake of 45%, the line that goes around the main path is raised by 56 instead of 16.
- **Enter** in a comment field saves it, Shift + Enter adds a line: that's how the library's field works. On a touch screen Enter adds a line.
- **A large flow opens from the start.** Shown whole, it would be smaller than 35%, and nothing on the screens could be read. Instead, the first screen is shown at 50% at most.
- **The canvas stays on the flow it opened with.** The list is sorted by the last publish, and without a flow in the address a publish elsewhere would switch the screen. So the shown flow is written into the address.
- **Branches stand in rows** on both sides of the trunk, the vertical under their screen, not in a column: five errors of one screen used to push the flow far down.
- **The viewer doesn't show a screenshot larger than its native size**, the size the screen has in the app. Screens are captured at double or triple density, and a screenshot stretched to its own pixels gets blurry. The size comes from `capture.device`, otherwise from the image width. A long page opens fitted to width, with scrolling.
- **Whose turn it is** depends on the last word in the thread, not only on the status: the agent asks a question with a reply, and the status stays "With the agent". Such a thread is labeled "Agent has a question" and sits in "Waiting for you". A reply that hasn't left yet labels its thread "Reply not sent", whatever the status under it; a comment from the repository keeps saying where it came from. The canvas never says that the agent is working: the server only knows that the comments were picked up and when an agent last took comments, answered or published. After 15 minutes without any of that "With the agent" turns into "No answer yet" with a phrase for the chat: a closed session never comes back for what it took, and a new one gets only new comments unless it's asked. A hook's check and a wait that bring nothing don't count: any chat in the project does both.
- **Transition labels keep their size on screen** and hide where they would cover a screenshot: `edge-route.ts` computes the threshold for every line.
- **Comparison is only with the previous iteration.** "Changed" is measured against it, and the person has one question: what changed after my comments. Both iterations are immutable, so the server needed no new data. A shared file has no comparison: past screens would bloat it.
- **"Looks good" is tied to how the screen looks**, not to the iteration: `approvals.json` keeps a hash of the image, both themes included, or of the text. The next iteration keeps the mark on screens that didn't change, and putting an old picture back brings its mark back. The mark is worked out on every read, so nothing has to be cleaned up.
- **A newer "Change" comment takes the mark off, a question doesn't**: asking doesn't mean the screen is wrong. Resolving the comment, or deleting it while it's a draft, brings the mark back.
- **A mark alone doesn't wake the agent.** There is nothing to do about it, so it travels with the comments. When every screen has one and every comment is resolved, the canvas offers a phrase for the chat. No flow title goes into it: a title can come from someone else's repository, and the person doesn't see the phrase before pasting.
- **An area is drawn in comment mode only.** Outside it, dragging a screenshot moves the canvas, as everywhere else. In the viewer a finger scrolls the screenshot, so areas are drawn there with a mouse or from the keyboard.
- **Hotspots are measured, not guessed**: an agent is bad at reading percentages off an image. `flowpin capture --hotspot 'text=Continue'` finds the element on the page it captures.
- **Play is separate from the viewer.** The viewer goes through every screen in order, for comments. Play follows the transitions, to feel the flow as its user does and to notice an extra step or a dead end.
- **Play has one place for its controls**, the column beside the screen. The path runs down into “What happens next?”, and the ways stay at the bottom, in the same spot from step to step. The steps of the path have no numbers: next to the numbers that pick a way they read as the same list.
- **The comment field says “Add”, not an arrow**: a comment goes to drafts, and “Send to agent” is a separate step. When each comment leaves right away, it says “Send”. A reply that waits for the button says “Add reply”.
- **The width of the right column is a CSS variable** (`web/src/lib/side-width.ts`). While the edge is dragged only the variable changes: the canvas under the column would re-render on every move otherwise.
- **Letter keys are matched by position**, so they work in the Russian layout too. Signs (+, −, ?) and the digits in Play are matched by what they type, because their places differ from layout to layout, and by position too: that keeps the numpad and the key next to “−” working. ⇧1 and ⇧2 go by position only. `web/src/lib/shortcuts.ts` is the only list: the buttons, the hints and the ? window read from it.

## Two themes of a screen

- **`imageDark` next to `image`**, not a list of versions: there are exactly two themes, and older `publish_flow` calls keep working.
- **The proportions must match** (up to 1%): a pin is a percentage of the image. If they don't, the dark version is skipped with a warning.
- **The theme of the screens is switched separately** from the theme of the canvas.
- **A comment stores its theme** only if the screen has both versions: otherwise the agent would look for a second one.

## Capturing an app

- **The browser** is Playwright's Chromium if it's installed, otherwise Chrome or Edge from the computer: no separate 150 MB download.
- **The person signs in by hand** in a visible window, the tool never asks for passwords. Cookies, localStorage and IndexedDB are in the project's folder in the home folder, one file per address, permissions 600. Foreign cookies (Google's after signing in through it) are thrown away. Neighbors on a domain (`api.site.com` for `app.site.com`) are kept, but not on a shared hosting platform or in a two-part zone: `one.vercel.app` and `two.vercel.app`, `a.co.uk` and `b.co.uk` belong to different people.
- **The browser's own sandbox is on**, except on Linux: Playwright turns it off by default, and in Linux containers Chromium often can't start with it.
- **The sign-in page warning** is based on what was captured, not on what opened: the `--do` actions could have signed in.
- **An error about an action names only its verb**: a password may follow in the same line.
- **The sign-in state is taken once a second**: once the whole browser is closed, there is nobody to ask. IndexedDB (Firebase) is taken only at the end, when the window is closed but the program isn't: earlier it would mean opening a tab in front of the person.
- **The app's theme** is set before the page loads, together with the system one. There is one place per project, `capture.theme`: the tool doesn't guess the key, the agent sees it in the code. For one run or one screen, `--theme-store localStorage:theme=light,dark` overrides it (`themeStore` in a list).
- **Actions are strings** (`click #go`), not a script: they are visible in the command and can't run arbitrary code.
- **A batch** opens up to 4 pages at once, each in a clean window. A broken screen doesn't stop the others, but the exit code is 1.
- **There is no command for screenshots from a phone**: `publish_flow` accepts any path to an image, and the agent works out the order and the names.

## Sharing

- **HTML first, PDF later**: in a file like this a flow can be panned and zoomed.
- **One file, not a folder**: people send it in a chat and open it with a double click. A `file://` page can't load files next to it, so the canvas is built for it separately, with fonts and images inside (about 2 MB without screens).
- **Only the path of `route` stays**, without the scheme, host and parameters: the field is free text, and the agent may put a full localhost address, a link into the app or a path to a file there.
- **In committed files an address keeps harmless parameters**: `?tab=billing` tells screens apart. A value stays only when it's a plain word or a short number and its name doesn't sound like a key.
- **The file makes no outside requests**: the CSP in the page itself enforces it.
- **The PDF preview from the component library** isn't part of the build (`web/src/lib/no-pdf.ts`): the canvas doesn't need it, and it weighs half a megabyte.
