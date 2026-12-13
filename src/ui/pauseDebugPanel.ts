import { button, node } from './dom';

const COLLAPSED_KEY = 'mi.pauseDebugCollapsed';

/** The pause menu's debug section. Collapsible so it does not cover the scene in screenshots; the choice is remembered. */
export function pauseDebugPanel(onCopy: () => void): { section: HTMLElement; text: HTMLPreElement } {
  const section = node('section', 'pause-debug');
  section.className = 'pause-debug';
  section.dataset.testid = 'pause-debug';
  const heading = node('h2', 'pause-debug-heading');
  const toggle = button('pause-debug-toggle', 'Debug info', () => setCollapsed(!section.classList.contains('collapsed')));
  heading.append(toggle);
  const text = node('pre', 'pause-debug-text');
  text.setAttribute('aria-label', 'Copyable debug information');
  const setCollapsed = (collapsed: boolean): void => {
    section.classList.toggle('collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    writeCollapsed(collapsed);
  };
  setCollapsed(readCollapsed());
  section.append(heading, text, button('pause-debug-copy', 'Copy', onCopy));
  return { section, text };
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Storage can be unavailable (private mode); the toggle still works for this session.
  }
}
