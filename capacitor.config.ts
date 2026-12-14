import type { CapacitorConfig } from '@capacitor/cli'

/**
 * iOS app shell (Capacitor). The app shows the built site from `dist/` in a native web view,
 * so Stockfish, the Maia network and all data files ship inside the app and work offline.
 * Build + open in Xcode: `npm run ios` (macOS only).
 */
const config: CapacitorConfig = {
  // Must be unique to your Apple account. Change it here (and in Xcode) if signing complains.
  appId: 'io.github.david770370.chesspath',
  appName: 'ChessPath',
  webDir: 'dist',
  backgroundColor: '#0c0a09',
  ios: {
    // Keep content clear of the notch / home indicator.
    contentInset: 'always',
    backgroundColor: '#0c0a09',
  },
}

export default config
