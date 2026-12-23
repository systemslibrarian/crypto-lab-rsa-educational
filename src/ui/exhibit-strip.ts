// The exhibit strip: one numbered jump link per exhibit, Challenge last.
// The number is aria-hidden, so each link is named by its exhibit's title alone.
// The link of the exhibit being read carries aria-current="true": the last
// exhibit whose top has passed the line just under the sticky top bar.

import { el } from './dom';

const EXHIBITS = [
  { id: 'overview', title: 'The big idea: a trapdoor' },
  { id: 'keygen', title: 'Generate a key, step by step' },
  { id: 'encrypt', title: 'Encrypt & decrypt' },
  { id: 'roundtrip', title: 'The round trip, in one picture' },
  { id: 'sign', title: 'Sign & verify' },
  { id: 'breaks', title: 'What breaks at scale' },
  { id: 'realworld', title: 'Why real RSA adds padding' },
  { id: 'challenge', title: 'Challenge' },
] as const;

export function exhibitStrip(): HTMLElement {
  return el('nav', { class: 'exhibit-strip', 'aria-label': 'Exhibits' }, [
    el(
      'ol',
      { role: 'list' },
      EXHIBITS.map(({ id, title }, index) =>
        el('li', {}, [
          el('a', { class: 'exhibit-strip-item', href: `#${id}` }, [
            el('span', { class: 'exhibit-strip-num', 'aria-hidden': 'true' }, [String(index + 1).padStart(2, '0')]),
            ` ${title}`,
          ]),
        ]),
      ),
    ),
  ]);
}

/** Marks the link of the exhibit being read. Call once the exhibits are on the page. */
export function trackCurrentExhibit(strip: HTMLElement): void {
  const links = Array.from(strip.querySelectorAll<HTMLAnchorElement>('a.exhibit-strip-item'));
  const update = (): void => {
    const bar = document.querySelector('.cl-topbar');
    const line = (bar ? bar.getBoundingClientRect().bottom : 0) + 24;
    let current: HTMLAnchorElement | null = null;
    for (const link of links) {
      const target = document.getElementById(link.hash.slice(1));
      if (target && target.getBoundingClientRect().top <= line) current = link;
    }
    for (const link of links) {
      if (link === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  // Browsers fire scroll at most once per frame, so update needs no throttle.
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  window.addEventListener('hashchange', update);
  update();
}
