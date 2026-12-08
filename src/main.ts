import { createApp } from 'vue'
import App from './App.vue'
import { type CrewStore, LocalStore } from './lib/store'
import '@fontsource-variable/big-shoulders-display'
import './style.css'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env

// A failed Google redirect comes back as #error=…&error_code=…; show it once and clear the address.
const returned = new URLSearchParams(location.hash.slice(1))
const authError = returned.get('error') ? (returned.get('error_code') ?? returned.get('error_description') ?? 'error') : null
if (authError) history.replaceState(null, '', location.pathname + location.search)

// Without Supabase settings (local dev) crews live in this browser only.
// supabase-js is over half the bundle, so it loads as its own chunk and only when configured.
async function openStore(): Promise<CrewStore> {
  if (!(url && key)) return new LocalStore(localStorage)
  const [{ createClient }, { SupabaseStore }] = await Promise.all([import('@supabase/supabase-js'), import('./lib/supabaseStore')])
  return new SupabaseStore(createClient(url, key), location.origin + location.pathname)
}
const store = await openStore()

const app = createApp(App, { store, authError })
// Last resort: errors the boundary can't see (event handlers, watchers) are logged, never swallowed.
app.config.errorHandler = (err) => console.error(err)
app.mount('#app')
