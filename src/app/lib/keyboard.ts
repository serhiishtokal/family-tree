// Keep Ctrl+S and related commands usable with a Cyrillic keyboard layout.
export function shortcutKey(event: KeyboardEvent) {
  return /\p{Script=Cyrillic}/u.test(event.key) && event.code.startsWith('Key')
    ? event.code.slice(3).toLowerCase()
    : event.key.toLowerCase();
}
