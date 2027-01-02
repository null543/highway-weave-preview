// Keyboard state shared by every scene.
//
// Read by event.code so WASD and the arrows stay where they are on any layout,
// and cleared on blur: a page that loses the keyboard never hears the keyup,
// and a key held at that moment would stay down for ever.

const GAME_KEYS = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'KeyA', 'KeyD', 'KeyW', 'KeyS',
  'Space', 'Enter', 'Escape', 'KeyP', 'KeyR', 'KeyC',
  'ShiftLeft', 'ShiftRight', 'KeyF'
]);

export class Keys {
  constructor() {
    this.held = new Set();
    this.pressHandlers = new Map();

    this.onKeyDown = (event) => {
      if(!GAME_KEYS.has(event.code)&&!this.pressHandlers.has(event.code))return;
      if(event.metaKey||event.ctrlKey||event.altKey)return;
      // Otherwise Space and the arrow keys act on the page as well.
      event.preventDefault();
      if (!event.repeat) {
        const handlers = this.pressHandlers.get(event.code);
        if (handlers) for (const fn of handlers) fn();
      }
      this.held.add(event.code);
    };
    this.onKeyUp = (event) => { this.held.delete(event.code); };
    this.onBlur = () => this.held.clear();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  /// Fires once per press (not on the repeats the system sends while held).
  onPress(codes, fn) {
    for (const code of codes) {
      const list = this.pressHandlers.get(code);
      if (list) list.push(fn);
      else this.pressHandlers.set(code, [fn]);
    }
  }

  any(...codes) {
    for (const code of codes) if (this.held.has(code)) return true;
    return false;
  }

  /// -1 left, +1 right, 0 when neither is held.
  get axisX() {
    const right = this.any('ArrowRight', 'KeyD') ? 1 : 0;
    const left = this.any('ArrowLeft', 'KeyA') ? 1 : 0;
    return right - left;
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.pressHandlers.clear();
  }
}
