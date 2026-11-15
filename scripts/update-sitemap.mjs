import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sitemapPath = resolve(process.cwd(), 'public', 'sitemap.xml');
const lastmod = new Date().toISOString().slice(0, 10);
const nextContent = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://adel-dev-2001.github.io/syntax/</loc>
    <lastmod>${lastmod}</lastmod>
  </url>
</urlset>
`;

const previous = existsSync(sitemapPath) ? readFileSync(sitemapPath, 'utf8') : '';
if (previous !== nextContent) {
  writeFileSync(sitemapPath, nextContent, 'utf8');
}
