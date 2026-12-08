// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import ErrorBoundary from '../src/components/ErrorBoundary.vue'
import { closeApps, openApp, resetBrowser } from './helpers/app'

afterEach(closeApps)

const Bomb = defineComponent({
  render() {
    throw new Error('bad row')
  },
})

it('a child that throws while rendering shows the reload card, not a blank page', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const w = mount(ErrorBoundary, { slots: { default: () => h(Bomb) } })
  await flushPromises()
  expect(w.text()).toContain('Something broke')
  const reload = w.find('button')
  expect(reload.text()).toBe('Reload')
  expect(log).toHaveBeenCalled()
  w.unmount()
})

it('shows the slot untouched when nothing throws', () => {
  const w = mount(ErrorBoundary, { slots: { default: () => h('p', 'fine') } })
  expect(w.text()).toBe('fine')
  expect(w.find('.crash-card').exists()).toBe(false)
  w.unmount()
})

it('an unhandled rejection toasts once', async () => {
  resetBrowser()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await openApp('ann')
  const reject = () => window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('nope') }))
  reject()
  await flushPromises()
  expect(document.querySelectorAll('.toast')).toHaveLength(1)
  expect(document.body.textContent).toContain('Something went wrong in the background')
  expect(log).toHaveBeenCalled()
  reject()
  await flushPromises()
  expect(document.querySelectorAll('.toast')).toHaveLength(1)
})
