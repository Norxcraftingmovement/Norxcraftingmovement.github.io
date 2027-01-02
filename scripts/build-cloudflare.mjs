import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Publish only the approved storefront files; never publish source config or admin data.
const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const publicPaths = ['index.html', 'apple-touch-icon.png', 'favicon.ico', 'manifest.webmanifest', 'shop.js', 'assets', 'cart', 'home-terrain', 'woven-stride', 'pay', 'admin', 'events', 'community', 'help', 'story', 'journal', 'robots.txt', '_headers'];
// sitemap.xml is made by the Worker (src/event-sitemap.mjs) from the events table, so it is not copied here.
for (const path of publicPaths) statSync(join(root, path));
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const path of publicPaths) cpSync(join(root, path), join(dist, path), { recursive: true });
console.log('NORX static site prepared in dist/');
