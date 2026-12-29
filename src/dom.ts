/** Small tools for making the page. Words always go in as text, never as HTML: names, letters and files come from anywhere. */
type Kid = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value') (el as unknown as { value: unknown }).value = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids.filter((x): x is Node | string => x != null && x !== false));
  return el;
}

const shapes = {
  add: 'M12 5v14 M5 12h14', window: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z M3 9h18',
  wall: 'M4 4h7v7H4Z M13 4h7v7h-7Z M4 13h7v7H4Z M13 13h7v7h-7Z', diff: 'M12 4v10 M7 9h10 M7 19h10',
  menu: 'M4 6h16 M4 12h16 M4 18h16', close: 'M18 6 6 18 M6 6l12 12', chevron: 'm9 6 6 6-6 6', save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z M17 21v-8H7v8 M7 3v5h8',
  folder: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z', file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z M14 2v6h6', refresh: 'M21 12a9 9 0 0 1-15.300 6.400L3 16 M3 12a9 9 0 0 1 15.300-6.400L21 8 M21 3v5h-5 M3 21v-5h5',
  wallet: 'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1 M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.900 4.900l1.400 1.400 M17.700 17.700l1.400 1.400 M4.900 19.100l1.400-1.400 M17.700 6.300l1.400-1.400',
  moon: 'M21 12.800A9 9 0 1 1 11.200 3a7 7 0 0 0 9.800 9.800Z', install: 'M12 3v12 M7 10l5 5 5-5 M5 21h14',
} as const;
export type Icon = keyof typeof shapes;

const NS = 'http://www.w3.org/2000/svg';
export function icon(name: Icon): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', shapes[name]);
  svg.append(path);
  return svg;
}
