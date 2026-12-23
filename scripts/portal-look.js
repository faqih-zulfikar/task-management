'use strict';
/**
 * Tampilan bersama versi GitHub Pages dan Blogspot (dipakai scripts/build.js dan scripts/blogger.js):
 * tema warna Portal Menu (Default, Gelap, Bumi, ICS, Barbie), font Plus Jakarta Sans, dan halaman login
 * berlatar foto (blogger/login-bg.jpg) dengan pilihan tema. Sumbernya tetap web/index.html.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BG_FILE = path.join(__dirname, '..', 'blogger', 'login-bg.jpg');

/** Nama foto latar memuat sidik isinya, sehingga cache browser langsung berganti bila fotonya diganti. */
function bgName() {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(BG_FILE)).digest('hex').slice(0, 10);
  return `login-bg-${hash}.jpg`;
}

/** Ganti teks yang harus muncul tepat sekali. Bila web/index.html berubah bentuk, build berhenti dengan pesan jelas. */
function replaceOnce(page, oldText, newText, label) {
  const n = page.split(oldText).length - 1;
  if (n !== 1) throw new Error(`Bagian "${label}" ditemukan ${n} kali di web/index.html (harus 1). Sesuaikan scripts/portal-look.js.`);
  return page.replace(oldText, () => newText);
}

// Pilihan tema, sama dengan Portal Menu (menu-management.blogspot.com).
const THEMES = [
  ['default', 'Default', 'linear-gradient(135deg,#163f78 50%,#f5b301 50%)'],
  ['gelap', 'Gelap', 'linear-gradient(135deg,#0e141d 50%,#3b7dd8 50%)'],
  ['bumi', 'Bumi', 'linear-gradient(135deg,#4a5d2f 50%,#d9a441 50%)'],
  ['ics', 'ICS', 'linear-gradient(135deg,#fff 50%,#1d4a8c 50%)'],
  ['barbie', 'Barbie Pink', 'linear-gradient(135deg,#ff4fa8 50%,#b0136a 50%)']
];
const themeDots = (cls) => THEMES.map(([id, name, bg]) =>
  `<button type="button" data-theme-dot="${id}" onclick="setTheme('${id}')" class="${cls}" style="background:${bg}" title="Tema ${name}" aria-label="Tema ${name}"></button>`
).join('\n            ');

function themeCss(bgUrl) {
  return `
    /* ===== Versi Blogspot: tema dan font disamakan dengan Portal Menu ===== */
    * { font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
    html[data-theme="default"] {
      --bg-app: #eef2f7; --bg-surface: #ffffff; --bg-subtle: #f5f8fc;
      --text-primary: #16233a; --text-secondary: #4a5870; --border-color: #e3e8f0;
      --brand-primary: #1f5fae; --brand-secondary: #163f78; --brand-accent: #f5b301;
      --brand-soft: #e8f0fb; --brand-soft-text: #1f5fae;
      --sidebar-bg: linear-gradient(180deg, #0a1b33 0%, #0f2747 55%, #163560 100%);
      --header-bg: rgba(255, 255, 255, 0.94);
      --tk-line: #f5b301;
      --lg-fade: linear-gradient(90deg, rgba(246,248,251,.94) 0%, rgba(240,244,250,.8) 30%, rgba(240,244,250,.25) 54%, rgba(240,244,250,0) 70%);
      --lg-fade-m: rgba(10,27,51,.3); --lg-glass: rgba(255,255,255,.88); --lg-glass-b: rgba(255,255,255,.95); --lg-ink: #0b1f3a;
    }
    html[data-theme="gelap"] {
      color-scheme: dark;
      --bg-app: #0b0f15; --bg-surface: #141a23; --bg-subtle: #1a222d;
      --text-primary: #e6ebf2; --text-secondary: #b3bdcc; --border-color: #283243;
      --brand-primary: #3b7dd8; --brand-secondary: #1f4794; --brand-accent: #f5b301;
      --brand-soft: #1b2a3e; --brand-soft-text: #7fb0ee;
      --sidebar-bg: linear-gradient(180deg, #05080d 0%, #0e141d 60%, #151d29 100%);
      --header-bg: rgba(20, 26, 35, 0.94);
      --tk-line: #283243;
      --lg-fade: linear-gradient(90deg, rgba(11,15,21,.95) 0%, rgba(11,15,21,.82) 30%, rgba(11,15,21,.35) 54%, rgba(11,15,21,.1) 70%);
      --lg-fade-m: rgba(5,8,13,.55); --lg-glass: rgba(20,26,35,.88); --lg-glass-b: rgba(70,84,106,.55); --lg-ink: #e6ebf2;
    }
    html[data-theme="bumi"] {
      --bg-app: #f2efe4; --bg-surface: #fffdf7; --bg-subtle: #f7f4ea;
      --text-primary: #2b2a1f; --text-secondary: #5b5a48; --border-color: #e2ddcb;
      --brand-primary: #5a7a3a; --brand-secondary: #3a4a2b; --brand-accent: #d9a441;
      --brand-soft: #e8eedc; --brand-soft-text: #4a6230;
      --sidebar-bg: linear-gradient(180deg, #1c2414 0%, #2b3620 55%, #3a4a2b 100%);
      --header-bg: rgba(255, 253, 247, 0.94);
      --tk-line: #d9a441;
      --lg-fade: linear-gradient(90deg, rgba(248,246,238,.94) 0%, rgba(244,241,231,.8) 30%, rgba(244,241,231,.25) 54%, rgba(244,241,231,0) 70%);
      --lg-fade-m: rgba(28,36,20,.32); --lg-glass: rgba(255,253,247,.9); --lg-glass-b: rgba(255,253,247,.95); --lg-ink: #2b2a1f;
    }
    html[data-theme="ics"] {
      --bg-app: #f2f5f9; --bg-surface: #ffffff; --bg-subtle: #f6f8fb;
      --text-primary: #15233b; --text-secondary: #47566e; --border-color: #e3e8f0;
      --brand-primary: #1d4f91; --brand-secondary: #122d63; --brand-accent: #f2b705;
      --brand-soft: #e7eef8; --brand-soft-text: #1d4f91;
      --sidebar-bg: linear-gradient(180deg, #1d4a8c 0%, #173d78 55%, #11305f 100%);
      --header-bg: #ffffff;
      --tk-line: #f2b705;
      --lg-fade: linear-gradient(90deg, rgba(246,248,251,.94) 0%, rgba(240,244,250,.8) 30%, rgba(240,244,250,.25) 54%, rgba(240,244,250,0) 70%);
      --lg-fade-m: rgba(16,44,92,.32); --lg-glass: rgba(255,255,255,.9); --lg-glass-b: rgba(242,183,5,.55); --lg-ink: #15233b;
    }
    html[data-theme="barbie"] {
      --bg-app: #fff2f8; --bg-surface: #ffffff; --bg-subtle: #fff6fb;
      --text-primary: #3a1029; --text-secondary: #6e3d58; --border-color: #f6d5e6;
      --brand-primary: #e0218a; --brand-secondary: #b0136a; --brand-accent: #ff4fa8;
      --brand-soft: #ffe3f0; --brand-soft-text: #b0136a;
      --sidebar-bg: linear-gradient(180deg, #ff4fa8 0%, #e0218a 55%, #b0136a 100%);
      --header-bg: #ffffff;
      --tk-line: #ff4fa8;
      --lg-fade: linear-gradient(90deg, rgba(255,247,251,.94) 0%, rgba(255,242,248,.8) 30%, rgba(255,242,248,.25) 54%, rgba(255,242,248,0) 70%);
      --lg-fade-m: rgba(138,15,82,.28); --lg-glass: rgba(255,255,255,.9); --lg-glass-b: rgba(255,255,255,.95); --lg-ink: #3a1029;
    }

    /* Bilah atas bergaris warna aksen; ICS dan Barbie: garis lebih tebal dan sidebar melayang */
    .header-glass { border-bottom: 2px solid var(--tk-line) !important; }
    html[data-theme="barbie"] .header-glass { border-bottom-width: 3px !important; }
    html[data-theme="ics"] #desktop-sidebar, html[data-theme="barbie"] #desktop-sidebar {
      margin: 8px 0 8px 8px; top: 8px; height: calc(100vh - 16px); border-radius: 16px; overflow: hidden;
    }
    html[data-theme="ics"] #desktop-sidebar { box-shadow: 0 6px 20px rgba(15,40,85,.3); }
    html[data-theme="barbie"] #desktop-sidebar { box-shadow: 0 6px 20px rgba(200,20,120,.3); }
    html[data-theme="default"] .nav-item.bg-white\\/20,
    html[data-theme="ics"] .nav-item.bg-white\\/20 { box-shadow: inset 0 0 0 1px rgba(242,183,5,.6); }

    /* Kontras kolom isian di tema Gelap */
    html[data-theme="gelap"] input,
    html[data-theme="gelap"] select,
    html[data-theme="gelap"] textarea { background-color: #1a222d !important; color: #e6ebf2 !important; border-color: #2c384b !important; }
    html[data-theme="gelap"] input::placeholder,
    html[data-theme="gelap"] textarea::placeholder { color: #6f7b8e !important; }
    /* Teks berwarna --brand-secondary (biru tua di tema Gelap) dibuat lebih terang agar terbaca */
    html[data-theme="gelap"] [style*="color: var(--brand-secondary)"] { color: #7fb0ee !important; }

    /* Pilihan tema */
    [data-theme-dot] { border-radius: 9999px; border: 2px solid rgba(255,255,255,.9); box-shadow: 0 1px 4px rgba(0,0,0,.25); transition: transform .15s; }
    [data-theme-dot]:hover { transform: scale(1.12); }
    [data-theme-dot].on { outline: 2px solid var(--brand-primary); outline-offset: 1px; }
    .tk-theme-dots { display: flex; justify-content: center; gap: 8px; margin-top: 14px; }

    /* Halaman login berlatar foto */
    #login-view { isolation: isolate; }
    .tk-login-bg { position: absolute; inset: 0; z-index: -1; background: #0f2747 url('${bgUrl}') center / cover no-repeat; }
    .tk-login-bg::after { content: ""; position: absolute; inset: 0; background: var(--lg-fade-m); transition: background .25s; }
    .tk-login-card { background: var(--lg-glass) !important; border-color: var(--lg-glass-b) !important; color: var(--lg-ink) !important; backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
    @media (min-width: 1024px) {
      #login-view { justify-content: flex-start; padding-left: clamp(32px, 7vw, 136px); }
      .tk-login-bg::after { background: var(--lg-fade); }
    }

`;
}

/** Menerapkan tampilan Portal Menu ke halaman. bgUrl: alamat foto latar login. */
function applyPortalLook(page, bgUrl) {
  page = replaceOnce(page, '<meta name="theme-color" content="#005FAC" />', '<meta name="theme-color" content="#1f5fae" />', 'theme-color');
  // Font Portal Menu.
  page = replaceOnce(page, 'family=Inter:wght@400;500;600;700;800;900', 'family=Plus+Jakarta+Sans:wght@400;500;600;700;800', 'Google Fonts');
  // Tema.
  page = replaceOnce(page, '  </style>\n</head>', themeCss(bgUrl) + '  </style>\n</head>', 'akhir <style>');
  // Daftar tema (dipakai pilihan tema di Edit Profil dan setTheme): ganti dengan tema Portal Menu.
  const ts = page.indexOf('    // TEMA-MULAI'), te = page.indexOf('    // TEMA-SELESAI');
  if (ts < 0 || te < ts || page.indexOf('    // TEMA-MULAI', ts + 1) >= 0) throw new Error('Penanda TEMA-MULAI/TEMA-SELESAI di web/index.html tidak ditemukan tepat sekali.');
  page = page.slice(0, ts) + '    // TEMA-MULAI (tema Portal Menu, dari scripts/portal-look.js)\n' +
    '    const THEME_OPTIONS = ' + JSON.stringify(THEMES) + ';\n' +
    "    const THEME_ALIASES = { dark: 'gelap', pink: 'barbie', rainbow: 'default' };\n" + page.slice(te);
  // Login: latar foto, kartu kaca, dan pilihan tema.
  page = replaceOnce(page,
    '    <div class="absolute inset-0 pointer-events-none overflow-hidden">\n' +
    '      <div class="w-96 h-96 rounded-full bg-sky-500/10 blur-3xl -top-24 -left-24 absolute"></div>\n' +
    '      <div class="w-96 h-96 rounded-full bg-teal-500/10 blur-3xl -bottom-24 -right-24 absolute"></div>\n' +
    '    </div>',
    '    <div class="tk-login-bg" aria-hidden="true"></div>', 'latar login');
  page = replaceOnce(page, 'class="app-surface border rounded-3xl shadow-2xl w-full max-w-md p-6 sm:p-8 relative z-10 animate-fade"',
    'class="app-surface tk-login-card border rounded-3xl shadow-2xl w-full max-w-md p-6 sm:p-8 relative z-10 animate-fade"', 'kartu login');
  page = replaceOnce(page, '      <div class="mt-6 pt-4 border-t text-center text-[11px] opacity-65"',
    '      <div class="tk-theme-dots" role="group" aria-label="Pilih tema">\n            ' + themeDots('w-6 h-6') + '\n      </div>\n\n' +
    '      <div class="mt-6 pt-4 border-t text-center text-[11px] opacity-65"', 'kaki kartu login');
  return page;
}

module.exports = { applyPortalLook, bgName, BG_FILE, replaceOnce, THEMES };
