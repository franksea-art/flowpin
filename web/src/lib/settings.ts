/** A user's choice the browser remembers. Storage may be blocked: then the choice lasts until a reload. */
export function readSetting(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined
  } catch {
    return undefined
  }
}

export function saveSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // A page opened from a file, or the browser forbids it: there's nowhere to save.
  }
}
