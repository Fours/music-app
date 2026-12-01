import type { CapacitorConfig } from '@capacitor/cli'
import { KeyboardResize } from '@capacitor/keyboard'

// The iOS app wraps the same Vite build as the website. See docs/ios-app-plan.md.
const config: CapacitorConfig = {
  appId: 'com.kylewillett.skyloom',
  appName: 'Skyloom',
  webDir: 'dist',
  // The paper colour from index.html's theme-color, so launch doesn't flash white.
  backgroundColor: '#f6f4f0',
  ios: {
    // The page handles safe areas itself with env(safe-area-inset-*).
    contentInset: 'never',
  },
  plugins: {
    // The web view shrinks to the space above the on-screen keyboard, so the
    // Scenes sheet sits above it and a field being typed in stays in view.
    Keyboard: { resize: KeyboardResize.Native },
  },
}

export default config
