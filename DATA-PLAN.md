# Data Plan

## Context provenance
- `クッキークリッカーみたいなクリッカー放置ゲームがすきなんだけど、スペースで作ってほしいな。各要素レベル上げしてどんどんインフレ進んでいくようなゲーム。係数かかって初めからやり直す転生みたいな要素も欲しい。` (prior user statement; defines the core loop: click + auto-producers + leveling/inflation + prestige reset with a permanent multiplier)
- `はむにぎり工房：ハムスターがおやつを量産` (user's chosen theme; hamsters mass-producing snacks — currency is おやつ, producers are hamster-workshop themed)
- Assistant proposal in parent chat (click to earn, level up buildings/companions, inflationary costs, prestige points as permanent coefficient) was accepted implicitly by the user picking the theme.

## Tested sources
No external data sources. All game content (producer tiers, upgrade list, balance numbers) is original game design authored for this artifact, stored as code constants — not presented as real-world facts. No web fetch, no connector, no live data.

## Imagery
- Hero click target: a cutout from the user's own uploaded photo (`workspace/user/files/29868C9C-B8E2-42A5-9111-02C681893BFC-photo-43DC0D5E-1539-4C65-A771-E6EA93A95397.jpg` — the official はむにぎり group shot, 8 plushies on a blue backdrop). Per the user's instruction (2026-12-01), exactly one plushie — the gray×white one at the front center — was cropped out, the blue backdrop flood-filled to transparency, neighboring plushies masked away with a hand-fitted silhouette polygon, and the result saved as `client/src/assets/hamster.webp` (398×455, alpha). No onigiri: the user called it 蛇足 (superfluous). This replaces two earlier generated illustrations (a smiling orange hamster, then a cream avatar-style one holding an onigiri), both rejected by the user; the stale media-generation provenance JSON was removed with the last one. The photo is the user's own upload of the real はむにぎり product (ふわふわのハムスターぬいぐるみ、虚無顔), so the click target now shows the actual character rather than an artist's impression.
- Producer rows use typographic tiles (colored tile + glyph), no per-item photos needed: the items are fictional game units, so photography does not apply.
- Visual pass (2026-12-01, user: 「視覚的要素がすくなすぎる？」): producers / upgrades / prestige upgrades each carry an `emoji` field in `game.ts` rendered on their tiles (system emoji font, no external asset); a 「工房のようす」 diorama under the click target fills with bobbing icon chips as producers are bought; clicks burst treat-colored particles alongside the floating +N numbers (gold palette for the golden seed); the hamster photo gets a slow idle bob (`ham-idle`) on top of the existing click squash. All animations honor `prefers-reduced-motion`. Game logic, balance numbers, and the save format are unchanged.
- Room-scene pass (2026-12-01, user: 「はむにぎり本人と周辺がシンプルすぎるかなぁ」 + parent brief): the click area is now a room diorama (`RoomScene` in App.tsx) around the unchanged photo cutout — dotted wallpaper, a sunny window, wood-chip floor with baseboard, a soft shadow and stitched cushion under the hamster, and cage props (seed pile, hanging water bottle, treat basket, house, rocking running wheel, sunflowers, picture frame, bunting) that unlock in 6 stages keyed to lifetime treats (100 / 5k / 100k / 1M / 100M) or the wheel/field producer lines, with the room name plate changing per stage. All decoration is CSS/emoji (no new image assets), pointer-events-none, animations honor `prefers-reduced-motion`. Game logic, balance, and the save format are unchanged.

- Prestige expansion + 大転生 pass (2026-12-03, user: 「転生アイテムを増やして（上位ティアをたくさん追加）」「二段目の転生『大転生』を追加して」「両方実装して」): PRESTIGE_UPGRADES grew 6 → 24, adding tier 2 月光 (40–200 shards), tier 3 銀河 (280–1,350), tier 4 宇宙 (1,750–8,000); effects are now data-driven (`globalMult`/`clickMult` fields on the defs, applied in `globalMult`/`clickPower`). New second-tier prestige 大転生: requires 累計ほしのかけら ≥ 100 in the current era, converts them at 20:1 into a new currency にじのかけら (each worth a permanent +10% via `grandMult`), and resets treats/producers/upgrades **and** shards + prestige upgrades; only records, にじのかけら, and the 11 大転生アイテム (GRAND_UPGRADES, incl. shard-gain amplifiers ×2/×3, offline 100% + 16h cap via `g_dream` — server `loadGame` reads `grandUpgrades` for that — and a 10,000-treat head start via `g_origin`) survive. Save format is backward compatible: `sanitize()` defaults the four new fields (`grandShards`, `totalGrandShards`, `grandRebirths`, `grandUpgrades`) for old saves. No schema/migration change (state stays a JSON blob).

## Long-term data behavior
- **Refresh policy**: none — no external data. Game state is user-owned save data in ctx.db (single save row holding a JSON state blob + updated_at), loaded on open via `loadGame`, written by `saveGame` (client auto-saves ~every 10s and on hide/unload).
- **Growth**: one save row per artifact; state blob holds treats balance, lifetime totals, producer counts, purchased upgrades, prestige shards and permanent prestige upgrades, click count, rebirth count.
- **Ordering**: n/a.
- **Time semantics**: offline earnings computed from the stored updated_at timestamp vs server now at load: elapsed × current production/sec × 50%, capped at 8 hours, granted once at load and surfaced in a welcome-back panel.

## Rejected approaches
- **Tried**: localStorage-only save
  **Why rejected**: progress would not follow the user across devices; the artifact is server-backed, so the save belongs in ctx.db.
- **Tried**: per-producer generated images (10 tiers)
  **Why rejected**: heavy generation cost for marginal gain; typographic tiles keep rows fast and consistent.
