import { KAOMOJI_FACES } from './kaomojiFaces.js';

export function createBubble(document) {
  const element = document.createElement('div');
  element.className = 'kaomoji-bubble';
  element.hidden = true;
  element.setAttribute('aria-hidden', 'true');
  document.body.append(element);
  let last = 0;
  return {
    element,
    update(face, point, camera, canvas) {
      const value = KAOMOJI_FACES[face];
      if (!value || !point || !canvas) { element.hidden = true; last = 0; return; }
      const box = canvas.getBoundingClientRect();
      const screen = point.clone().project(camera);
      if (screen.z < -1 || screen.z >= 1 || Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1) {
        element.hidden = true; last = 0; return;
      }
      if (last !== face) element.textContent = value;
      last = face;
      element.style.left = `${box.left + (screen.x + 1) * box.width / 2}px`;
      element.style.top = `${box.top + (1 - screen.y) * box.height / 2}px`;
      element.hidden = false;
    },
    hide() { element.hidden = true; last = 0; },
  };
}
