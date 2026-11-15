import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const publicDir = resolve(process.cwd(), 'public');
mkdirSync(publicDir, { recursive: true });

function renderSvgToPng(svg, width, outFile) {
  const resvg = new Resvg(svg, {
    fitTo: {
      mode: 'width',
      value: width,
    },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'Inter',
    },
  });
  const pngData = resvg.render();
  const pngBuffer = pngData.asPng();
  const outPath = resolve(publicDir, outFile);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, pngBuffer);
}

function createAppIconSvg({ size = 512, starScale = 0.72, bgColor = '#0c0d12' } = {}) {
  const starSize = 100 * starScale;
  const tx = (size - size * starScale) / 2;
  const factor = (size * starScale) / 100;
  void starSize;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none">
  <defs>
    <radialGradient id="bg-glow" cx="50%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#312e81" stop-opacity="0.45" />
      <stop offset="100%" stop-color="${bgColor}" stop-opacity="1" />
    </radialGradient>
    <linearGradient id="syntax-spark-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4f46e5" />
      <stop offset="40%" stop-color="#6366f1" />
      <stop offset="75%" stop-color="#06b6d4" />
      <stop offset="100%" stop-color="#38bdf8" />
    </linearGradient>
    <linearGradient id="inner-spark" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="100%" stop-color="#e0e7ff" />
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="${bgColor}" />
  <rect width="${size}" height="${size}" fill="url(#bg-glow)" />
  <g transform="translate(${tx}, ${tx}) scale(${factor})">
    <path d="M50 6 C50 32 32 50 6 50 C32 50 50 68 50 94 C50 68 68 50 94 50 C68 50 50 32 50 6 Z" fill="url(#syntax-spark-grad)" />
    <path d="M50 30 C50 42 42 50 30 50 C42 50 50 58 50 70 C50 58 58 50 70 50 C58 50 50 42 50 30 Z" fill="url(#inner-spark)" opacity="0.92" />
  </g>
</svg>`;
}

function createOgImageSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <defs>
    <radialGradient id="og-glow-top" cx="50%" cy="10%" r="70%">
      <stop offset="0%" stop-color="#4f46e5" stop-opacity="0.32" />
      <stop offset="55%" stop-color="#06b6d4" stop-opacity="0.10" />
      <stop offset="100%" stop-color="#0c0d12" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="og-star-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4f46e5" />
      <stop offset="45%" stop-color="#6366f1" />
      <stop offset="75%" stop-color="#06b6d4" />
      <stop offset="100%" stop-color="#38bdf8" />
    </linearGradient>
    <linearGradient id="og-inner" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="100%" stop-color="#e0e7ff" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#0c0d12" />
  <rect width="1200" height="630" fill="url(#og-glow-top)" />
  <rect x="44" y="44" width="1112" height="542" rx="32" fill="#14151e" stroke="#27273a" stroke-width="2" />

  <g transform="translate(108, 175) scale(1.7)">
    <path d="M50 6 C50 32 32 50 6 50 C32 50 50 68 50 94 C50 68 68 50 94 50 C68 50 50 32 50 6 Z" fill="url(#og-star-grad)" />
    <path d="M50 30 C50 42 42 50 30 50 C42 50 50 58 50 70 C50 58 58 50 70 50 C58 50 50 42 50 30 Z" fill="url(#og-inner)" opacity="0.92" />
  </g>

  <text x="320" y="255" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="78" fill="#ffffff" letter-spacing="-2">Syntax</text>
  <text x="320" y="328" font-family="Segoe UI, Arial, sans-serif" font-weight="600" font-size="34" fill="#c7d2fe">AI Chat &amp; Developer Workspace for Gemini</text>
  <text x="320" y="395" font-family="Segoe UI, Arial, sans-serif" font-weight="400" font-size="25" fill="#9ca3af">Client-side chat, sandboxed code previews, and browser-stored history.</text>

  <rect x="320" y="454" width="185" height="44" rx="22" fill="#1e1b4b" stroke="#4f46e5" stroke-width="1.5" />
  <text x="412" y="482" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="600" font-size="18" fill="#a5b4fc">Google Gemini API</text>

  <rect x="524" y="454" width="198" height="44" rx="22" fill="#0f2933" stroke="#0891b2" stroke-width="1.5" />
  <text x="623" y="482" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="600" font-size="18" fill="#67e8f9">HTML / JS Sandbox</text>

  <rect x="741" y="454" width="188" height="44" rx="22" fill="#18181f" stroke="#3f3f46" stroke-width="1.5" />
  <text x="835" y="482" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="600" font-size="18" fill="#d4d4d8">Bring Your Own Key</text>
</svg>`;
}

renderSvgToPng(createAppIconSvg({ size: 512, starScale: 0.72 }), 192, 'icon-192.png');
renderSvgToPng(createAppIconSvg({ size: 512, starScale: 0.72 }), 512, 'icon-512.png');
renderSvgToPng(createAppIconSvg({ size: 512, starScale: 0.56 }), 512, 'icon-maskable-512.png');
renderSvgToPng(createAppIconSvg({ size: 512, starScale: 0.7 }), 180, 'apple-touch-icon.png');
renderSvgToPng(createOgImageSvg(), 1200, 'og-image.png');
console.log(
  'Generated PNG assets in public/: icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png, og-image.png'
);
