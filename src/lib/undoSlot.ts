/** One pending "Undo" at a time: it expires after `ms`, and a new one replaces the old. */
export type Undoable = {
  text: string
  /** Puts things back; the commit never runs. */
  undo: () => void
  /** Runs when the toast expires, is replaced, or the page goes away: the deferred real work. */
  commit?: () => void | Promise<void>
}

export function createUndoSlot(onChange: (current: Undoable | null) => void, ms = 6000) {
  let current: Undoable | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const set = (u: Undoable | null) => {
    current = u
    onChange(u)
  }
  /** Commits what is pending, now. */
  function flush() {
    clearTimeout(timer)
    const u = current
    if (!u) return
    set(null)
    void u.commit?.()
  }
  return {
    show(u: Undoable) {
      flush()
      set(u)
      timer = setTimeout(flush, ms)
    },
    undo() {
      clearTimeout(timer)
      const u = current
      if (!u) return
      set(null)
      u.undo()
    },
    flush,
    /** Drops the timer without committing (the app is going away in a test). */
    dispose() {
      clearTimeout(timer)
      current = null
    },
  }
}
