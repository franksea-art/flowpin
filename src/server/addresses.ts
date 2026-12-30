/** Screen addresses come from the agent and from captures. They are free text, and they often carry keys. */

/** What stands before the last @ of a host: "ann:password@" with any scheme or none. */
const BEFORE_AT = /(^|\s|\/\/?)([^\s/?#]*)@/g
const PARAMETER = /([?&#;])([^=?&#;\s]+)=([^&#\s]+)/g
/** One word of a parameter's name: access_token, sessionId and a[key] are checked word by word, so "design" and "side" stay. */
const NAME_WORD = /[A-Z]?[a-z]+|[A-Z]+/g
const SECRET_WORD =
  /(token|key|secret|pass(word|code|phrase|wd)?|pwd?|auth|access|code|otp|pin|session|sid|sig(nature)?|jwt|ticket|credential|invite|verif(y|ication))s?$/i
const WORD = '([A-Z]?[a-z]+([A-Z][a-z]{2,})*|[A-Z]+)'
const PLAIN_VALUE = new RegExp(`^(${WORD}([-_]${WORD})*|\\d{1,5})$`)

/**
 * For files that get into git: a key there stays in the history forever. The login goes away, and a parameter keeps its
 * value only when it's plain words or a short number, like ?tab=billing, and its name doesn't sound like a key.
 */
export function withoutSecrets(address: string): string {
  return withoutLogin(address).replace(PARAMETER, (whole, mark: string, name: string, value: string) => {
    const isSecret = (name.match(NAME_WORD) ?? []).some((word) => SECRET_WORD.test(word))
    return PLAIN_VALUE.test(value) && !isSecret ? whole : `${mark}${name}=…`
  })
}

/** Without a scheme only "name:password@" is a login: git@github.com and ann@example.com stay. */
function withoutLogin(address: string): string {
  return address.replace(BEFORE_AT, (whole, before: string, login: string) =>
    before === '//' || login.includes(':') ? before : whole,
  )
}

/** A link to an editor is a local file too: vscode://file/Users/me/app/Welcome.tsx. */
const LOCAL_FILE = /^(file:|~\/|[\w-]+:\/\/file\/|[a-z]:[\\/])/i
/** Case matters: /users/42 is a screen, /Users/me/app and /Volumes/Work/app are folders on a Mac. The line may follow the file: Welcome.tsx:42. */
const HOME_FILE = /^\/((Users|Volumes)\/[^/]+\/|home\/[^/]+\/[^?#]*\.\w+(:\d+)*$)/
const WEB_HOST = /^(https?:)?\/\/[^/?#]*/i
/** An app's own link: in myapp://invite the screen comes right after the scheme. */
const APP_SCHEME = /^[a-z][\w+.-]*:\/\//i
const BARE_HOST = /^((localhost|[\w.-]+:\d+|\[[\da-f:]+\](:\d+)?)(?=[/?#]|$)|[\w-]+(\.[\w-]+)+(?=\/))/i

/** For a shared file: only the path is left. No scheme, host, parameters or path to a file on this computer. */
export function publicRoute(address: string | undefined): string | undefined {
  if (!address || LOCAL_FILE.test(address) || HOME_FILE.test(address)) return undefined
  const route = withoutLogin(address)
  const path = route.replace(WEB_HOST, '').replace(APP_SCHEME, '').replace(BARE_HOST, '')
  // "Have an account?" is a fine address too, so in plain text only a "?" with something right after it starts parameters.
  const isText = path === route && !route.startsWith('/')
  const bare = path.replace(isText ? /\?[^\s#]+/g : /\?[^#]*/g, '').replace(/#[^#\s]*=\S*/, '')
  return isText || bare.startsWith('/') ? bare : `/${bare}`
}
