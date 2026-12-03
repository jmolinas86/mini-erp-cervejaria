import type { ReactNode } from "react";

const paths = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /></>,
  flask: <><path d="M9 3h6m-5 0v7l-5.5 8.5A1.6 1.6 0 0 0 5.8 21h12.4a1.6 1.6 0 0 0 1.3-2.5L14 10V3M8 15h8" /></>,
  box: <><path d="m12 3 9 5v8l-9 5-9-5V8l9-5Zm-9 5 9 5 9-5m-9 5v8M7.5 5.5l9 5" /></>,
  document: <><path d="M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9Zm0 0v6h6M8 13h8m-8 4h6" /></>,
  cart: <><path d="M3 4h2l2.4 11h11.2l2-8H6" /><circle cx="9" cy="20" r="1" /><circle cx="17" cy="20" r="1" /></>,
  costs: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="12" cy="12" r="3" /><path d="M6 12h.01M18 12h.01" /></>,
  chart: <path d="M4 4v16h16M8 16v-3m4 3V8m4 8v-5m4 5V6" />,
  settings: <path d="M4 7h3m4 0h9M7 4v6m4-6v6M4 17h10m4 0h2m-6-3v6m4-6v6" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4m8-4v4" /></>,
  warning: <><path d="M10.3 4.9 3.1 18a1.3 1.3 0 0 0 1.1 2h15.6a1.3 1.3 0 0 0 1.1-2L13.7 4.9a1.9 1.9 0 0 0-3.4 0ZM12 9v4m0 3.5h.01" /></>,
  droplet: <path d="M12 3c-3 4.1-6.5 7.5-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10.5 15 7.1 12 3Z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  note: <path d="M14 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9Zm0 0v-5a2 2 0 0 1 2-2h5M7 8h10M7 12h5" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z" />,
  print: <><path d="M7 8V3h10v5M7 16H4V8h16v8h-3M16 11h1" /><path d="M7 14h10v7H7z" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  edit: <path d="m14 5 5 5M4 20l1-5L16 4a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L9 19l-5 1Z" />,
  check: <path d="m5 12 4 4L19 6" />,
  play: <path d="m8 5 11 7-11 7V5Z" />,
  save: <><path d="M20 8v12H4V4h12l4 4ZM8 4v6h8V4M8 20v-6h8v6" /></>,
  search: <><circle cx="10" cy="10" r="5.5" /><path d="m14 14 5 5" /></>,
  up: <path d="M12 19V5m-6 6 6-6 6 6" />,
  down: <path d="M12 5v14m6-6-6 6-6-6" />,
  arrowLeft: <path d="M19 12H5m6 6-6-6 6-6" />,
  arrowRight: <path d="M5 12h14m-6-6 6 6-6 6" />,
  download: <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  external: <path d="M13 4h7v7m-1-6-8 8m-1-8H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5" />,
  beer: <><path d="m5 7 1.5 14h9L17 7m0 2h3v4a3 3 0 0 1-3 3h-1M5 12h11M5 7a2 2 0 0 1 1.7-3h2.2a3 3 0 0 1 5.1 0H16a2 2 0 0 1 1 3H5Z" /></>,
  grain: <path d="M12 22V6m0 14c-4 0-7-3-7-7 4 0 7 3 7 7Zm0-5c-4 0-7-3-7-7 4 0 7 3 7 7Zm0 5c4 0 7-3 7-7-4 0-7 3-7 7Zm0-5c4 0 7-3 7-7-4 0-7 3-7 7Zm0-9c-1.5-1.2-1.5-3 0-4.5 1.5 1.5 1.5 3 0 4.5Z" />,
  leaf: <path d="M4 20c4-5 7-7 12-10M7 16C1 10 7 4 20 4c0 12-5 18-13 12Z" />,
  bottle: <path d="M10 3h4v6l3 4v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7l3-4Zm-3 11h10m-10 4h10" />,
  undo: <path d="m8 5-4 4 4 4M4 9h10a5 5 0 0 1 0 10h-3" />,
  phone: <><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="ui-icon"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
