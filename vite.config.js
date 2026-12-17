import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// Link previews. A text message or a chat app reads the preview from the
// HTML it is served and never runs the app, so a page that gets sent around
// needs its own copy of index.html with its own title, line and picture.
// Each entry here is written to dist/<route>/index.html after the build, and
// Vercel serves a file that exists before it falls through to the rewrite.
//
// To add one: make a 1200x630 PNG in public/ (scripts/og-winter-card.html is
// the card the winter ones were rendered from; change the line of text) and add a row.
const SITE = 'https://pcaleague.com';
const SHARE_PAGES = {
  winter: {
    title: 'PCAL 2027 Winter Tournament Interest Form',
    description: 'Choose at least three dates that work for you.',
    image: '/og-winter.png',
  },
  winterresults: {
    title: 'PCAL 2027 Winter Tournament Interest Form: Answers',
    description: 'Who can make each date. Commissioner login.',
    image: '/og-winterresults.png',
  },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function sharePages() {
  return {
    name: 'pcal-share-pages',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve('dist');
      const base = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
      if (!base.includes('<title>PCAL</title>')) {
        throw new Error('share pages: <title>PCAL</title> not found in index.html');
      }
      Object.entries(SHARE_PAGES).forEach(([route, p]) => {
        const tags = [
          `<title>${esc(p.title)}</title>`,
          `<meta name="description" content="${esc(p.description)}" />`,
          `<meta property="og:type" content="website" />`,
          `<meta property="og:site_name" content="PCAL" />`,
          `<meta property="og:title" content="${esc(p.title)}" />`,
          `<meta property="og:description" content="${esc(p.description)}" />`,
          `<meta property="og:url" content="${SITE}/${route}" />`,
          `<meta property="og:image" content="${SITE}${p.image}" />`,
          `<meta property="og:image:width" content="1200" />`,
          `<meta property="og:image:height" content="630" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
          `<meta name="twitter:title" content="${esc(p.title)}" />`,
          `<meta name="twitter:description" content="${esc(p.description)}" />`,
          `<meta name="twitter:image" content="${SITE}${p.image}" />`,
        ].join('\n    ');
        fs.mkdirSync(path.join(dist, route), { recursive: true });
        fs.writeFileSync(path.join(dist, route, 'index.html'), base.replace('<title>PCAL</title>', tags));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), sharePages()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
