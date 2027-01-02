// Small DOM helpers shared by the menu and the run: everything the player
// reads or presses is a real element over the canvas.

import { iconDataURI } from './icons.js';

const BEST_KEY = 'highway-weave-best';

export const hasTouchScreen = () => window.matchMedia('(any-pointer: coarse)').matches;

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/// A wide pill button: a white Lucide symbol beside a word. Used for every
/// full-size choice (start, resume, retry).
export function pillButton(icon, label, onPress) {
  const button = el('button', 'pill-button');
  button.type = 'button';
  button.setAttribute('aria-label', label);

  const symbol = el('span', 'pill-icon');
  const uri = iconDataURI(icon);
  if (uri) symbol.style.backgroundImage = `url("${uri}")`;
  button.append(symbol, el('span', 'pill-label', label));

  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    // The overlay behind a pill also listens for the tap; this tap is the pill's.
    event.stopPropagation();
    onPress();
  });
  return button;
}

export function loadBest(key=BEST_KEY) {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

export function saveBest(value,key=BEST_KEY) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Private browsing can refuse storage; the run still counts.
  }
}
