# Instruksi review kepatuhan kit & keamanan — Tumbleforge (best-physics-sandbox-game-20261129-0300)

## Konteks
Entri game make.fun "Make the best physics sandbox game" ($100, Games). Deliverable: main.ts
(Node 22, stdlib-only) di root + vendor/makefun-game.ts salinan kit TAK BERUBAH + game/ statis
(index.html) + 3–4 screenshot di screenshots/ + transkrip. Repo PUBLIC, LICENSE MIT 2026.

## Aturan kit (RULES.txt) — fokus kepatuhan
- main.ts Node 22 stdlib-only di root; vendor/makefun-game.ts dari kit, disalin utuh, tidak diubah.
- game/ file statis, index.html main di desktop Chrome, TANPA network load apa pun
  (tidak ada fetch/XHR ke luar, tidak ada CDN — Three.js WAJIB vendored lokal).
- 3–4 screenshot JPEG/PNG render asli (masing-masing ≤256 KiB, sisi panjang ≤1280, sisi pendek ≥480;
  pertama menurut nama = cover); dossier.json via buildDossier (teks ≤163.840 B).
- game_files ≤993 entri dan ≤48 MiB; index.html ≤1 MiB; tanpa symlink; tanpa placeholder/TODO.
- README template kit (3 badge make.fun live, tanpa placeholder {owner}); About repo: website
  bounty + topik makefun, ai-agents, bounties, games; .makefun/owner.json berisi wallet w37x.
- Determinisme bila disyaratkan: seeded RNG, fixed timestep, tanpa Math.random()/Date.now() di simulasi.

## Keamanan
- Tidak ada kredensial/secret/API key/private key di file yang direview (wallet w37x HANYA sebagai
  argumen --keypair saat submit, tidak pernah dibaca/dicetak).
- Tidak ada exfiltrasi, tidak ada eval()/Function() pada input luar, tidak ada URL luar yang dimuat.
- Tidak ada dependensi yang diunduh saat runtime.

## Yang harus diperiksa
- Verifikasi tiap aturan di atas terhadap file yang diberikan (sebutkan PASS/FAIL per aturan
  dengan bukti baris/path).
- Cari pelanggaran konkret: network load, CDN, Math.random di simulasi, file kit yang diubah,
  placeholder, secret.
- Laporkan temuan per severity (CRITICAL/MAJOR/MINOR) dengan lokasi file:baris. Jangan mengarang
  temuan; bila tidak ada bukti, katakan tidak ada.
