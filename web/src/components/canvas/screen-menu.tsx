import {
  IconClipboardText,
  IconCopy,
  IconDots,
  IconDownload,
  IconPlayerPlay,
  IconThumbUp,
  IconThumbUpOff,
  type Icon,
} from '@tabler/icons-react'
import { createContext, use, useState, type ReactNode } from 'react'
import { IconButton } from '@/components/icon-button'
import { menuIcon } from '@/components/menu-icon'
import { usePlayStart } from '@/components/play/play-launcher'
import { useIsMac } from '@/components/ui/command-menu'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger, type ContextMenuTriggerProps } from '@/components/ui/context-menu'
import { DropdownContent, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown'
import { MenuItem } from '@/components/ui/menu-item'
import { useCanvasUi } from '@/hooks/use-canvas-ui'
import { useDense } from '@/hooks/use-media-query'
import { isShared } from '@/lib/api'
import { KeyCaps } from '@/lib/key-cap'
import { copyPicture, pictureName, pngOf, saveFile } from '@/lib/screen-picture'
import type { Asset, PlacedNode, ScreenTheme } from '@shared/schema'
import { cardHeaderOf } from './find-card'
import { APPROVED_LABEL } from './node-labels'
import { seenTheme, shownVersion } from './screen-version'
import { useApproval } from './use-approval'

interface ScreenAction {
  label: string
  icon: Icon
  run: () => void
}

/** Everything the screen menu offers, in order: the right-click menu and the viewer's button show this one list. */
function useScreenActions(node: PlacedNode): ScreenAction[] {
  const { canvas, screenTheme, report, reportDone, viewerNode, play } = useCanvasUi()
  const approval = useApproval()
  const startPlay = usePlayStart(canvas.iteration)
  const mac = useIsMac()
  const flowTitle = canvas.iteration?.title

  // Reviewing is what the menu is opened for most, so the verdict comes before copying.
  const approved = approval.approved.has(node.id)
  const verdict: ScreenAction[] = approval.canApprove(node)
    ? [
        {
          label: approved ? `Remove “${APPROVED_LABEL}”` : APPROVED_LABEL,
          icon: approved ? IconThumbUpOff : IconThumbUp,
          run: () => approval.toggle(node),
        },
      ]
    : []
  // Only from the canvas: the viewer would hand the focus back to the canvas while Play opens over it.
  const fromHere: ScreenAction[] =
    startPlay && !viewerNode && !play
      ? [
          {
            label: 'Play from here',
            icon: IconPlayerPlay,
            run: () => startPlay(node.id, cardHeaderOf(node.id) ?? undefined),
          },
        ]
      : []
  const review = [...verdict, ...fromHere]

  if (!node.asset) {
    const { text } = node
    if (text === undefined) return review
    return [
      ...review,
      {
        label: 'Copy text',
        icon: IconClipboardText,
        run: () =>
          void navigator.clipboard.writeText(text).then(
            () => reportDone(`Copied the text of “${node.title}”.`),
            () => report('Couldn’t copy the text: the browser didn’t allow it. Open the screen and select the text by hand.'),
          ),
      },
    ]
  }

  // With two versions both are named, the one on screen first: a light and a dark PNG look alike in a list of files.
  const light = { theme: 'light' as const, asset: node.asset }
  const dark = node.assetDark && { theme: 'dark' as const, asset: node.assetDark }
  const versions: { theme?: ScreenTheme; asset: Asset }[] = !dark
    ? [{ asset: node.asset }]
    : shownVersion(node, screenTheme).theme === 'dark'
      ? [dark, light]
      : [light, dark]
  // A single screenshot is named by its theme only when the capture says which one it is.
  const fileTheme = (theme?: ScreenTheme) => theme ?? (node.capture?.theme ? seenTheme(node, undefined) : undefined)
  const named = (label: string, theme?: ScreenTheme) => (theme ? `${label} (${theme})` : label)
  const unreadable = isShared
    ? 'This screenshot isn’t in the file, so it can’t be copied or saved.'
    : 'Couldn’t read the screenshot. Check that Flowpin is still running, then try again.'

  const copy = (asset: Asset) => {
    const png = pngOf(asset)
    // An unreadable picture fails the copy too: this tells the two failures apart.
    const readable = png.then(
      () => true,
      () => false,
    )
    void copyPicture(png).then(
      () =>
        reportDone(
          <>
            Copied “{node.title}”. In Figma, press <KeyCaps keys={mac ? '⌘V' : 'Ctrl+V'} className="align-middle" /> to
            paste it.
          </>,
        ),
      () =>
        void readable.then((ok) =>
          report(
            ok
              ? 'Couldn’t copy the image: the browser didn’t allow it. Use “Download PNG” and drag the file into Figma.'
              : unreadable,
          ),
        ),
    )
  }

  const download = (asset: Asset, theme?: ScreenTheme) =>
    void pngOf(asset).then(
      (png) => saveFile(new File([png], pictureName([flowTitle, node.title, fileTheme(theme)]), { type: png.type })),
      () => report(unreadable),
    )

  return [
    ...review,
    ...versions.map(({ theme, asset }) => ({ label: named('Copy image', theme), icon: IconCopy, run: () => copy(asset) })),
    ...versions.map(({ theme, asset }) => ({
      label: named('Download PNG', theme),
      icon: IconDownload,
      run: () => download(asset, theme),
    })),
  ]
}

function ScreenMenuItems({ actions }: { actions: readonly ScreenAction[] }) {
  return actions.map((action, index) => (
    <MenuItem key={action.label} index={index} label={action.label} icon={menuIcon(action.icon)} onSelect={action.run} />
  ))
}

const AimContext = createContext<(nodeId: string) => void>(() => {})

/** One right-click menu for every screen inside: the screen that was right-clicked fills it. */
export function ScreenContextMenu({ children }: { children: ReactNode }) {
  const { canvas } = useCanvasUi()
  const dense = useDense()
  const [aimed, setAimed] = useState<string>()
  const node = canvas.iteration?.nodes.find((item) => item.id === aimed)
  return (
    <ContextMenu size={dense ? 'compact' : 'default'}>
      <AimContext value={setAimed}>{children}</AimContext>
      <ContextMenuContent>{node && <AimedItems node={node} />}</ContextMenuContent>
    </ContextMenu>
  )
}

function AimedItems({ node }: { node: PlacedNode }) {
  return <ScreenMenuItems actions={useScreenActions(node)} />
}

function selectedIn(target: Element): boolean {
  const selection = document.getSelection()
  return selection !== null && !selection.isCollapsed && selection.containsNode(target, true)
}

/** Where a right-click, Shift+F10 or the Menu key opens the menu of this screen. Elsewhere the browser keeps its own. */
export function ScreenMenuArea({ nodeId, filter, ...props }: ContextMenuTriggerProps & { nodeId: string }) {
  const aim = use(AimContext)
  return (
    <ContextMenuTrigger
      onContextMenu={() => aim(nodeId)}
      onKeyDown={(event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) aim(nodeId)
      }}
      // Selected terminal text keeps the browser's menu, with its Copy for just that part.
      filter={(target) => !selectedIn(target) && (!filter || filter(target))}
      {...props}
    />
  )
}

/** The same menu as a button: a tablet has no right click. */
export function ScreenMenuButton({ node }: { node: PlacedNode }) {
  const actions = useScreenActions(node)
  if (actions.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownTrigger
        render={
          <IconButton label="Screen actions">
            <IconDots />
          </IconButton>
        }
      />
      <DropdownContent>
        <ScreenMenuItems actions={actions} />
      </DropdownContent>
    </DropdownMenu>
  )
}
