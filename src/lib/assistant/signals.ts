/**
 * The small piece of assistant state the whole page shares: whether the panel is open, and what
 * the character should be doing. The launcher and the 3D character read it; the assistant's logic
 * (store.ts, loaded only once the panel opens) writes it. Kept tiny so the launcher costs almost
 * nothing on pages where nobody opens it.
 */

/** What the character is doing, driven by the conversation. */
export type Mood = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

/** One-off gestures layered over the mood. */
export type Cue = 'wave' | 'nod' | 'shake';

export interface DockState {
  open: boolean;
  mood: Mood;
}

class Dock {
  private state: DockState = { open: false, mood: 'idle' };
  private listeners = new Set<() => void>();
  /** Gestures waiting for the character to play them (it drains this each frame). */
  readonly cues: Cue[] = [];

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get = (): DockState => this.state;

  private set(patch: Partial<DockState>) {
    const next = { ...this.state, ...patch };
    if (next.open === this.state.open && next.mood === this.state.mood) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  setOpen(open: boolean) {
    this.set({ open });
  }

  setMood(mood: Mood) {
    this.set({ mood });
  }

  cue(cue: Cue) {
    if (this.cues.length < 4) this.cues.push(cue);
  }
}

export const dock = new Dock();

/** For useSyncExternalStore on the server: the panel is closed and the character idle. */
export const SERVER_DOCK: DockState = { open: false, mood: 'idle' };
