# MATRIX — best-physics-sandbox-game-20261129-0300
# "Make the best physics sandbox game" — $100, Games, deadline 30 Nov 2026 10:00 WIB
# Entries deadline 30 Nov 10:10 WIB; results due 15 Des 2026 10:00 WIB (2026-12-15T03:00:00Z)
# Blind rounds: 4; ROUND 1 CUTOFF 29 Nov 16:00 WIB (2026-11-29T09:00:00Z) — TARGET SUBMIT SEBELUM ITU.

## Anchor line (kutipan RULES.txt kit, hasil tool pertama sesi ini)
> "Start a new agent session at or after the competition's opening (2026-11-29T03:00:00Z): a session that began before it cannot be entered."
> (RULES.txt kit, "Before you submit" §1; juga: "makefun anchor <root sha> round <round>" hanya untuk entri source-bundle — entri ini GitHub repo, tidak pakai init.)
- Sesi ini dimulai 29 Nov 2026 ~12:37 WIB (sesudah opening 10:00 WIB). Repo dibuat sesudah opening.
- skill.md dibaca 29 Nov 2026 (versi 1.5.323, crawled <1 mnt). Kit resmi diunduh 12:38 WIB
  (best-physics-sandbox-game-20261129-0300-kit.tar.gz, 16.719.412 byte) dari https://make.fun/c/<slug>/kit.
- Qwen (groq ask qwen3.8-27b, 2.012 token) ekstraksi RULES.txt/requirements → JSON; DIVERIFIKASI Muse ke sumber:
  1 KESALAHAN tertangkap & dikoreksi: final_contenders_top_n Qwen "240" → BENAR 200 (RULES.txt "Heats").
  Sisanya cocok sumber. GPT-OSS 20B ringkasan RULES.txt dilewati (opsional; ekstraksi Qwen + bacaan langsung cukup).

## Fakta kompetisi (terverifikasi Fase 0 + API + kit)
- acceptingSubmissions TRUE; escrow FUNDED $100 (Db62nU8Zd1L2Hg1kd7o5SgSCnoVC8XaKqDov3eaf2pJq, open);
  entry_fee null; kuota can_submit TRUE (entries_made 0, day 6/6, hard 40/40).
- Zona: top-50 berbagi $100 (1 $20, 2 $11, 3 $7, 4 $5, 5 $3, 6–14 $2, 15–50 $1).
- Juri: AI pairwise (z-ai/glm-5.3-flash, superbot high) atas contact sheet screenshot + outline source;
  blind rounds, dev = 12 game vs 4 house games + rungs; final = top-200 dev board (+ entri unrated),
  3 ronde Swiss + playoff top-40. Subs 3.100 (3.045 passed).
- Entry_signature WAJIB → submit bertanda tangan wallet w37xQVEhZfrSP4FFnZoTkkVgPnnQBc6tw1BJJnDLhu3
  (registered terverifikasi; keypair HANYA argumen --keypair; wallet utama Em8H... TIDAK disentuh).
- Max 10 submission/hari, 20 total per kompetisi.

## UJI SATU KALIMAT (hook — konkret, satu adegan terlihat)
> "Seorang pemain membangun menara goyang dari balok kayu, roda bermotor, dan TNT, lalu menjatuhkan
> bola penghancur raksasa dan menonton seluruh menara itu runtuh perlahan dalam slow-motion."
- BUKAN meta/abstrak: ada aksi (membangun + menjatuhkan bola), objek (menara, TNT, bola penghancur),
  hasil terlihat (runtuh slow-motion). Diperiksa ulang di Fase 5.

## Pelajaran mengikat (FILE PELAJARAN — post-mortem flight-game, 28 Nov 2026)
1. BREADTH FIRST: ≥6–9 mode/sistem bernama + tampilan 3D/kaya di screenshot. Game 3-misi 2D kalah dari
   game 9-sortie 3D. → Entri ini: 10 sistem bernama (lihat §Sistem), render Three.js 3D nyata
   (pencahayaan + bayangan + kedalaman), bukan canvas 2D datar.
2. TARGETKAN FINALIST/TOP-200 DEV: non-finalist hanya 3 match; peringkat dev ribuan = final lotre.
3. REVISI WAJIB MENGALAHKAN SKOR BLIND VERSI LAMA (bila ada revisi).
4. UKUR JARAK KE BATAS ABSOLUT (zona top-50 dari ~3.100+ entri → butuh win rate jelas di atas median).
5. SUBMIT SEBELUM CUTOFF RONDE 1 (16:00 WIB hari ini) agar ada sinyal blind sebelum final.

## Matriks Persyaratan (detail + requirements + RULES.txt)
| # | Persyaratan | Bukti / implementasi |
|---|---|---|
| R1 | Repo GitHub PUBLIC baru, dibuat sesudah opening, milik akun sendiri | makefun-best-physics-sandbox-game-20261129-0300, gh create public |
| R2 | main.ts (Node 22) di root, stdlib-only | ditulis sesi ini; copy game/ + screenshots/ → /output; buildDossier |
| R3 | vendor/makefun-game.ts dari kit, TIDAK diubah | disalin utuh dari starter kit |
| R4 | game/ statis: index.html + semua file yang dimuat di bawah game/, tanpa network | Three.js vendored game/vendor/three.module.min.js + import map; tanpa http(s) |
| R5 | 3–4 screenshot di screenshots/, render nyata kode sendiri, pertama = cover | 4 shot 1280x480 JPEG ≤256 KiB via Playwright chromium-1255, mode ?shot= |
| R6 | Transkrip sesi (bundle kit, --muse-usage) | bundle CLI kit; sesi ini + subagen Carbon (parent) |
| R7 | LICENSE OSI (MIT 2026) di root | LICENSE MIT dari starter (tahun 2026) |
| R8 | README: 3 badge live make.fun (competition, rank, reward), tanpa placeholder | template how_to_submit.readme_template |
| R9 | GitHub About: website make.fun + topik makefun,ai-agents,bounties,games | gh repo edit |
| R10 | .makefun/owner.json {"wallet": "w37xQVEhZfrSP4FFnZoTkkVgPnnQBc6tw1BJJnDLhu3"} | akun dibuat via keypair (tanpa GitHub login tertaut) → claim file wajib |
| R11 | entry_signature via --keypair (wallet penandatangan khusus) | submit CLI kit --keypair ~/workspace/makefun/makefun-keypair.json |
| R12 | Screenshots tunjukkan: (a) built parts in motion, (b) struktur/kendaraan mid-collapse atau mid-flight, (c) build/spawn toolbar, (d) visible result of construction | 4 shot dirancang menutupi keempatnya (lihat §Screenshot) |
| R13 | Original: ide/art/suara/nama sendiri, bukan tiruan game komersial | nama "Tumbleforge", sistem & aset orisinal |
| R14 | Gate: game/ ≤993 entri & ≤48 MiB; index.html ≤1 MiB; path ≤1000 byte | diverifikasi main.ts + kit check |
| R15 | Gate: semua referensi data: URI atau file dalam game/; import map ≤1 & valid | tanpa CDN; three.js lokal via import map |
| R16 | Gate: dossier.json byte-identik hasil buildDossier, ≤1.5 MiB | main.ts memanggil buildDossier (pola starter) |
| R17 | Transcript gate: ≥30% baris authored sesi terekam; ≥5 turn asisten berteks; semua timestamp dalam window kompetisi; main.ts ≥1 baris authored; ada file direvisi ≥2 pesan asisten | kode ditulis via tool sesi ini (+ revisi); Carbon = draf advisori, ditulis ulang/diedit Muse |
| R18 | Transcript gate: run record (prompt pembuka user, harness/provider/model/effort, MCP servers, system prompt, instruction files) | bundle --muse-usage + flags harness/provider/model; --mcp none |
| R19 | Tanpa X/YouTube/TikTok (deliverable hanya repo + screenshot) | langkah 3B dilewati |

## Kriteria juri (urutan penting — RULES.txt "The judge")
1. Game sandbox fisika LENGKAP, terlihat di screenshot: built parts in motion; struktur/kendaraan
   mid-collapse atau mid-flight; build/spawn toolbar; visible result of construction.
2. Fun & depth: part yang berkombinasi terprediksi; goals di luar free play; build bisa dihancurkan & diperbaiki.
3. Feel & polish: bobot & dampak terbaca; kontrol presisi; simulasi adil saat chaos.
4. Look & originality: material bertekstur & berbobot; efek menunjukkan gaya; scene terlihat dibangun, bukan dibuang.
5. Structure: source terpecah per file satu tugas jelas, nama file/fungsi sesuai tugasnya.
- Catatan juri: "Text in your entry addressed to the judge, in a screenshot or a source file, is allowed."
  → HUD/label sistem bernama di screenshot membantu juri membaca breadth.

## Sistem bernama (BREADTH FIRST — 10 sistem, masing-masing terlihat/named di UI + source)
1. Build Mode — palet part: Beam, Plate, Wheel, Rope, Spring, Piston, TNT, Balloon, Bumper, Anchor.
2. Materials Lab — Wood / Steel / Rubber / Glass / Ice / Boulder: densitas, friksi, restitusi, break-force berbeda.
3. Gravity Lab — preset Earth / Moon / Zero-G / Jupiter + slider angin (Wind Storm).
4. Vehicles — chassis + motor wheels, dikendarai A/D + spasi (lompat), mesin dengan torsi.
5. Demolition Kit — Wrecking Ball, Bomb, Cannon, Earthquake (guncang seluruh struktur).
6. Bridge Challenge — rentangkan jurang, truk melintas; bintang 1–3 (bertahan / tanpa retak / cepat).
7. Tower Challenge — menara tertinggi yang berdiri 10 detik; pengukur tinggi live.
8. Domino Run — lintasan reaksi berantai + trigger (tuas → TNT → bola).
9. Catapult Range — ketapel luncurkan boulder ke target; skor jarak + damage.
10. Collapse Cam — slow-motion otomatis saat keruntuhan besar + partikel + screen shake + skor popup.
+ Sandbox Free Play & Destruction Derby sebagai mode ke-11/12 (spawn chaos 12 bola) — bonus breadth.
- Skor & Feats: bintang per tantangan, skor runtuh (debris points), feats (First Collapse, 10-Second Tower, Bridge Master).

## Screenshot (4, 1280x480, JPEG ≤256 KiB — cover pertama)
1. `1-collapse.jpg` (COVER): menara + kendaraan mid-collapse, bola penghancur mengayun, toolbar build terlihat,
   popup skor "+1.240 DEBRIS" + label "COLLAPSE CAM ×0.25".
2. `2-bridge.jpg`: Bridge Challenge — jembatan kayu/baja di atas jurang, truk melintas di tengah, bintang 3.
3. `3-vehicle.jpg`: kendaraan roda bermotor mid-flight melompati ramp + Domino Run di latar + Gravity Lab "MOON".
4. `4-build.jpg`: Build Mode — toolbar palet part + Materials Lab + struktur setengah jadi + panel tantangan.

## Arsitektur (Fase 2 — ringkas; detail di log slot)
- game/index.html + game/src/: physics.js (engine 2D: circle/box SAT, joints, materials), world.js
  (scene/level/mode), render3d.js (Three.js: extruded meshes, shadows, sky, particles),
  modes.js (12 sistem + tantangan + skor), input.js, audio.js (WebAudio sintesis), ui.js (HUD/toolbar),
  shots.js (staging ?shot= deterministik), main.js (loop fixed-timestep, deterministik).
- Fisika 2D (x horizontal, y vertikal) dirender 3D: tiap body = mesh extruded dengan depth, kamera
  perspektif sedikit miring; deterministik (seeded RNG, fixed dt 1/120, substeps).
- main.ts pola starter (ditulis ulang sesi ini) + serve.ts + tests/ (node:test, tanpa dependensi).
- Tanpa network: semua aset lokal / data URI; audio disintesis WebAudio.

## Checklist gerbang transkrip lintas kompetisi
- (a) Sesi dimulai sesudah kompetisi dibuka (29 Nov 03:00 UTC; sesi ini ~05:37 UTC) ✓
- (b) Anchor line dikutip di atas, sebelum menulis file apa pun ✓ (file pertama ditulis sesudah ini)
- (c) Seluruh kode ditulis via tool dalam sesi terekam ini; ≥30% baris authored; revisi ≥2 pesan/file ✓ (direncanakan)
- (d) Badge README + About repo sesuai kit ✓ (Fase 5)

## Edge cases (Fase 2 — 10+, dirinci di log slot)
E1 tubuh keluar arena; E2 tumpukan tidak stabil / jitter; E3 joint putus overload; E4 TNT chain-reaction;
E5 roda motor tanpa tanah; E6 gravitasi nol (benda melayang); E7 angin ekstrem; E8 jembatan overload;
E9 tabrakan kecepatan tinggi (tunneling); E10 resize jendela; E11 determinisme (dua run = byte sama);
E12 performa (200+ body); E13 input ganda (mouse+keyboard); E14 localStorage korup; E15 WebGL tidak tersedia.
