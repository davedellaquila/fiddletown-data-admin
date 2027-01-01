/**
 * Main entry point for the React application.
 *
 * This file initializes the React application and mounts it to the DOM.
 * React.StrictMode is enabled to help identify potential problems during development.
 *
 * The root element is expected to exist in index.html with id="root".
 *
 * Config guard (added Jan 1, 2027, after the blank-admin deploy): a
 * production build made without web/.env.local bakes the Firebase
 * config in as `undefined`, and firebaseClient's getAuth() then throws
 * auth/invalid-api-key while the module graph loads — before React can
 * render anything, leaving a blank page with no explanation. Check the
 * config HERE, before importing the app tree (a static import would
 * hoist firebaseClient above this code), and render the reason on the
 * page instead. The build script also fails fast on missing env
 * (scripts/check-env.mjs); this guard covers builds that bypass it.
 */
import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'

// Mount the React application to the root DOM element
// Using createRoot API (React 18+) for concurrent rendering support
const root = ReactDOM.createRoot(document.getElementById('root')!)

const missingConfig = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID'].filter(
  (key) => !import.meta.env[key],
)

if (missingConfig.length > 0) {
  root.render(
    <React.StrictMode>
      <div
        style={{
          fontFamily: 'system-ui, sans-serif',
          maxWidth: 560,
          margin: '10vh auto',
          padding: '0 20px',
          lineHeight: 1.5,
        }}
      >
        <h1>Configuration missing</h1>
        <p>
          This build of SSA Admin was made without its Firebase environment variables (
          {missingConfig.join(', ')}), so the app cannot start.
        </p>
        <p>
          Rebuild with <code>web/.env.local</code> in place on the build machine, then
          redeploy.
        </p>
      </div>
    </React.StrictMode>,
  )
} else {
  import('./App').then(({ default: App }) => {
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    )
  })
}
