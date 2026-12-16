/** Modifier presses and OS-level chords (screenshots, app switching) are not "user wants the UI back". */
export function isScreenshotChord(event: KeyboardEvent): boolean {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    ['Shift', 'Meta', 'Control', 'Alt', 'OS', 'PrintScreen', 'CapsLock'].includes(event.key)
  );
}
