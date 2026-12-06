const paths = {
  play: "M8 5l12 7-12 7z",
  pause: "M8 5v14m8-14v14",
  metronome: "M8 3h8l5 18H3L8 3z M12 16l5-9",
  check: "m5 12 4 4L19 6",
  copy: "M9 8h11v12H9z M6 16H4V4h11v2",
  send: "M4 12h15m-6-6 6 6-6 6",
  scan: "M4 12h3l2-5 4 10 2-5h5",
};

export function KeyscanIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill={name === "play" ? "currentColor" : "none"}
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
