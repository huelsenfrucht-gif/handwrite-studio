import type { CapacitorConfig } from '@capacitor/cli';

// Native iOS and Android shells around the web app. The bundle id can be changed in Xcode
// (Signing & Capabilities) to one registered with your Apple developer account.
const config: CapacitorConfig = {
  appId: 'de.vonhuelsen.handwritten',
  appName: 'Handwritten',
  webDir: 'dist',
  ios: { contentInset: 'never', backgroundColor: '#ffffff' },
  // Android (Google Play): paper behind the web view; the web view runs edge to edge and gets the real
  // safe areas through env(safe-area-inset-*) (index.html has viewport-fit=cover), like on the iPad.
  android: { backgroundColor: '#fff8f1' },
  plugins: { SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover' } },
};

export default config;
