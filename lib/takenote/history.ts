import type { Fields } from "../fields";

export type LyricVersion = { label: string; values: Fields };
type Change = { field: string; at: number };

export type LyricHistory = {
  values: Fields;
  past: Fields[];
  future: Fields[];
  versions: LyricVersion[];
  change?: Change;
};

type Action =
  | { type: "load"; values: Fields; versions?: LyricVersion[] }
  | { type: "edit"; values: Fields; at?: number }
  | { type: "transcription"; values: Fields }
  | { type: "undo" | "redo" | "save" }
  | { type: "restore"; index: number };

export function lyricHistory(values: Fields, versions: LyricVersion[] = []): LyricHistory {
  return { values, past: [], future: [], versions };
}

function edit(state: LyricHistory, values: Fields, at?: number): LyricHistory {
  const changed = Object.keys(values).filter(key => state.values[key] !== values[key]);
  if (!changed.length) return state;
  const change = at !== undefined && changed.length === 1 ? { field: changed[0], at } : undefined;
  const merge = change && state.change && change.field === state.change.field &&
    change.at - state.change.at < 750 && !state.future.length;
  return { ...state, values, change, past: merge ? state.past : [...state.past.slice(-49), state.values], future: [] };
}

export function lyricHistoryReducer(state: LyricHistory, action: Action): LyricHistory {
  switch (action.type) {
    case "load": return lyricHistory(action.values, action.versions);
    case "edit": return edit(state, action.values, action.at);
    case "transcription": {
      const next = edit(state, action.values);
      const count = state.versions.filter(version => version.label.startsWith("Transcripción")).length;
      const label = count ? "Transcripción " + (count + 1) : "Transcripción";
      return { ...next, versions: [...state.versions, { label, values: action.values }] };
    }
    case "undo": {
      const previous = state.past.at(-1);
      return previous ? { ...state, values: previous, past: state.past.slice(0, -1),
        future: [state.values, ...state.future], change: undefined } : state;
    }
    case "redo": {
      const next = state.future[0];
      return next ? { ...state, values: next, past: [...state.past, state.values],
        future: state.future.slice(1), change: undefined } : state;
    }
    case "save": {
      const index = state.versions.filter(version => version.label.startsWith("Versión ")).length + 1;
      return { ...state, change: undefined, versions: [...state.versions, { label: "Versión " + index, values: state.values }] };
    }
    case "restore": {
      const version = state.versions[action.index];
      return version ? edit(state, version.values) : state;
    }
  }
}
