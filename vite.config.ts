import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
// Show the same version number as the App Store build (MARKETING_VERSION in Xcode).
let version = '1.0';
try { version = /MARKETING_VERSION = ([\d.]+);/.exec(readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8'))?.[1] || version; } catch { /* no iOS project */ }
// BASE_PATH lets the same build run at the domain root or in a sub-folder
// (GitHub Pages serves this project under /handwrite-studio/).
export default defineConfig({ base: process.env.BASE_PATH || '/', plugins: [react(), tailwindcss()], server: { host: '127.0.0.1' }, define: { __APP_VERSION__: JSON.stringify(version) } });
