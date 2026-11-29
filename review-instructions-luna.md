# Instruksi review — Tumbleforge (best-physics-sandbox-game-20261129-0300)

## Konteks
Entri game "Make the best physics sandbox game" (make.fun, Games, $100 USDC escrow, zona top-50).
Game: "Tumbleforge — Physics Sandbox" — sandbox fisika 3D (Three.js) di atas engine fisika 2D
custom deterministik (fixed dt 1/120, seeded RNG, two-point contact manifold, joint pin/spring/rope).
12 sistem bernama: Build Mode (auto-weld), Materials Lab (8 material), Gravity Lab (4 preset + wind),
Vehicles, Demolition Kit (wrecking ball, TNT, quake), Bridge/Tower/Domino/Catapult/Derby challenges,
Collapse Cam (auto slow-mo), Free Play. 6 challenge, 4 screenshot staged (?shot=collapse|bridge|vehicle|build&seed=1).

## Kriteria juri (berurutan)
1. Sandbox fisika LENGKAP terlihat di screenshot (bagian terbangun bergerak; struktur/kendaraan
   mid-collapse atau mid-flight; toolbar build/spawn; hasil konstruksi terlihat).
2. Fun & depth. 3. Feel & polish. 4. Look & originality. 5. Structure.

## Hook satu kalimat (uji)
"Seorang pemain membangun menara goyang dari balok kayu, roda bermotor, dan TNT, lalu menjatuhkan
bola penghancur raksasa dan menonton seluruh menara itu runtuh perlahan dalam slow-motion."
Nilai: apakah hook ini konkret & terlihat di screenshot? Apakah entri akan diingat besok, dan kenapa?
(BIASA AJA panel: bila hambar, sebutkan SATU hal paling efektif untuk memperkuatnya.)

## Yang harus diperiksa
- Apakah 12 sistem benar-benar ada di kode (bukan klaim kosong)? Periksa modes.js/world.js.
- Apakah engine stabil: tower berdiri 5 detik tanpa sentuhan, jembatan dilintasi truk, domino
  selesai, katapel melontar (tests/physics.test.mjs 17/17 lulus — verifikasi klaim ini dari kode,
  bukan dari laporan).
- Apakah ada bug nyata: wiring main.js ↔ modes.js/world.js (event, skor, bintang), kamera shot
  (SHOT_CAMERAS), auto-weld build mode, motor direction.
- Apakah screenshot (deskripsi di shots.js) memenuhi kriteria juri #1?
- Juice: animasi feedback, partikel/efek visual, efek suara, popup skor, identitas visual khas —
  mana yang ada di kode, mana yang hilang?
- Laporkan temuan per severity (CRITICAL/MAJOR/MINOR) dengan lokasi file:baris. Jangan mengarang
  temuan; bila tidak ada bukti, katakan tidak ada.
