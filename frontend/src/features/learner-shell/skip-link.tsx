'use client';

import type { MouseEvent } from 'react';

/**
 * First stop of the keyboard in the `/learn` frame: past the sidebar and the
 * top bar, to the page's own `<main>`. Before hydration it goes to the box
 * around the page (`#noi-dung`).
 */
export function SkipLink() {
  function skip(event: MouseEvent) {
    const main = document.querySelector('main');
    if (!main) return;
    event.preventDefault();
    if (!main.hasAttribute('tabindex')) {
      // Focusable only while parked: a click must not focus it later.
      main.tabIndex = -1;
      const unpark = () => {
        // The window lost focus, not the page.
        if (document.activeElement === main) return;
        main.removeAttribute('tabindex');
        main.removeEventListener('blur', unpark);
      };
      main.addEventListener('blur', unpark);
    }
    main.focus();
  }

  return (
    <a className="skip-link" href="#noi-dung" onClick={skip}>
      Đến nội dung chính
    </a>
  );
}
