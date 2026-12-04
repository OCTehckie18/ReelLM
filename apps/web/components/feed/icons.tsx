const PATHS = {
  play: "M7 5v14l11-7z",
  pause: "M7 5h4v14H7zM13 5h4v14h-4z",
  sound: "M4 9v6h4l5 4V5L8 9H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12",
  soundOff: "M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6",
  music: "M9 18V6l11-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z",
  musicOff: "M9 18V6l11-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM3 3l18 18",
  captions: "M3 6h18v12H3zM7 11h4M13 11h4M7 14h6",
  transcript: "M6 3h9l4 4v14H6zM9 9h6M9 13h6M9 17h4",
  ask: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  replay: "M4 12a8 8 0 1 0 3-6.2M4 4v4h4",
  check: "M5 12l5 5L20 7",
  cross: "M6 6l12 12M18 6L6 18",
  close: "M6 6l12 12M18 6L6 18",
  doc: "M6 3h9l4 4v14H6zM14 3v5h5",
} as const;

export type IconName = keyof typeof PATHS;

/** Inline stroke icon, 2 px stroke (DESIGN §5.4). Decorative: the button carries the label. */
export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const filled = name === "play" || name === "pause";
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
