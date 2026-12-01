import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createUndoSlot, type Undoable } from '../src/lib/undoSlot'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const make = () => {
  const seen: (Undoable | null)[] = []
  const slot = createUndoSlot((u) => seen.push(u), 6000)
  const item = (text: string) => ({ text, undo: vi.fn(), commit: vi.fn() })
  return { slot, seen, item }
}

it('commits when the time is up, and never after Undo', () => {
  const { slot, item, seen } = make()
  const a = item('a')
  slot.show(a)
  vi.advanceTimersByTime(5900)
  expect(a.commit).not.toHaveBeenCalled()
  vi.advanceTimersByTime(200)
  expect(a.commit).toHaveBeenCalledOnce()
  expect(seen.at(-1)).toBeNull()

  const b = item('b')
  slot.show(b)
  slot.undo()
  vi.advanceTimersByTime(10_000)
  expect(b.undo).toHaveBeenCalledOnce()
  expect(b.commit).not.toHaveBeenCalled()
})

it('a new toast commits the old one at once and gets its own full time', () => {
  const { slot, item } = make()
  const a = item('a')
  const b = item('b')
  slot.show(a)
  vi.advanceTimersByTime(5000)
  slot.show(b)
  expect(a.commit).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(5000)
  expect(b.commit).not.toHaveBeenCalled()
  slot.flush()
  expect(b.commit).toHaveBeenCalledOnce()
  slot.flush()
  expect(b.commit).toHaveBeenCalledOnce()
})
