const paths = {
  "settings": "M9.1 4.5 10 2.8h4l.9 1.7 1.8 1 2 .1 2 3.5-1 1.7v2.4l1 1.7-2 3.5-2 .1-1.8 1-.9 1.7h-4l-.9-1.7-1.8-1-2-.1-2-3.5 1-1.7v-2.4l-1-1.7 2-3.5 2-.1z M15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 0 1 6.6 0z",
  "sound": "M3 9h4l5-4v14l-5-4H3z M15.8 8.5a5.2 5.2 0 0 1 0 7 M18.6 5.5a9.1 9.1 0 0 1 0 13",
  "muted": "M3 9h4l5-4v14l-5-4H3z M16 9l5 6m0-6-5 6",
  "rules": "M12 6.7C9 4.4 5.8 4.3 2.7 5v13c3.3-.8 6.1-.5 9.3 1.5 3.2-2 6-2.3 9.3-1.5V5c-3.1-.7-6.3-.6-9.3 1.7Zm0 0v12",
  "cards": "M5.8 17 3.6 6.5l8.5-2 M8 5l11.5-1.6L22 18.6l-11.5 1.7z M14.7 8.2l3.5 3.1-2.4 4.3-3.5-3.1z",
  "people": "M14.5 8.2a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z M3.5 20v-1.4a7.5 7.5 0 0 1 15 0V20z M17 5.5a3.4 3.4 0 0 1 0 6.4 M19.6 14.7a6.2 6.2 0 0 1 2.4 4.9",
  "tutorial": "M2.2 9.1 12 4.8l9.8 4.3-9.8 4.3z M6 11v5.2c3.8 2.9 8.2 2.9 12 0V11m3.8-1.9v5.4",
  "practice": "M7.5 4.4 17 3l2.5 16.7-11.4 1.6L5.9 7 M3.4 7.8l-.7 10.9 M10.6 9.5l4.8 2.2-3.8 3.5z",
  "invite": "M8 13.5a4.2 4.2 0 0 1 0-6l3.5-3.4a4.3 4.3 0 1 1 6 6l-2 2 M16 10.5a4.2 4.2 0 0 1 0 6L12.5 20a4.3 4.3 0 0 1-6-6l2-2",
  "flag": "M5 21V4m0 1c4-3 8 2 14-1l-1 9c-6 2-9-3-13 0",
  "exit": "M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5",
  "online": "M14.4 12a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0z M7 7.8a6.5 6.5 0 0 0 0 8.4m10-8.4a6.5 6.5 0 0 1 0 8.4 M4.1 5a10.6 10.6 0 0 0 0 14m15.8-14a10.6 10.6 0 0 1 0 14",
  "arrow-right": "M3.8 12h16.4m-6.9-7 7 7-7 7",
  "back": "M20.2 12H3.8m6.9 7-7-7 7-7",
  "check": "m4.5 12.3 4.8 4.9L19.5 6.8",
  "close": "m5.8 5.8 12.4 12.4m0-12.4L5.8 18.2",
  "play": "m7.7 4.8 11.2 7.2-11.2 7.2z",
  "log": "M5 3.2h14v17.6l-3.5-1.7-3.5 1.7-3.5-1.7L5 20.8z M8.7 7.8h6.6m-6.6 4h6.6",
  "search": "M16.2 9.5a6.7 6.7 0 1 1-13.4 0 6.7 6.7 0 0 1 13.4 0zm-1.8 4.9 6.4 6.4",
  "expand": "M3.5 9V3.5H9m6 0h5.5V9m0 6v5.5H15m-6 0H3.5V15",
  "info": "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 10.8V16 M12 7.5v.15",
  "thumbs-up": "M3 10.4h4v10H3z M7.4 11l4.9-7.9c.4-.6 1.3-.4 1.7.1.8 1.1.9 2.4.5 4.1l-.5 2.1h4.7c1.7 0 2.4 1.1 2 2.7l-1.3 6.2c-.2 1-1 1.7-2 1.7h-5.7c-1.4 0-2.8-.5-4.3-1.1",
} as const;

export type UiIconName = keyof typeof paths;

interface UiIconProps {
  name: UiIconName;
  size?: number;
  className?: string;
}

/** The surrounding control supplies the accessible name. */
export function UiIcon({ name, size = 22, className }: UiIconProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={size} height={size}
      className={className} fill="none" stroke="currentColor" strokeWidth={2.4}
      strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
