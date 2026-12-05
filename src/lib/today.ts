import { getCurrentScope, onScopeDispose, readonly, ref } from 'vue'
import { type Day, todayLocal } from './dates'

/** One reactive "today" for the whole app, refreshed at local midnight and when the tab becomes visible. */
const today = ref<Day>(todayLocal())
let users = 0
let timer: ReturnType<typeof setTimeout> | undefined

function refresh() {
  today.value = todayLocal()
}

function armMidnight() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  timer = setTimeout(() => {
    refresh()
    armMidnight()
  }, next.getTime() - now.getTime())
}

function onVisible() {
  if (document.visibilityState === 'visible') refresh()
}

function start() {
  refresh()
  armMidnight()
  document.addEventListener('visibilitychange', onVisible)
}

function stop() {
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', onVisible)
}

/** Read the shared today from a component or composable; the timer runs while any scope uses it. */
export function useToday() {
  if (users++ === 0) start()
  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (--users === 0) stop()
    })
  }
  return readonly(today)
}
