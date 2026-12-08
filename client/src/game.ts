// はむにぎり工房 — game balance constants and pure calculations.
// Shared by the client UI; the server only stores the state blob and reads
// back `cps` / `treats` / `runTreats` / `allTimeTreats` for offline earnings.

export interface ProducerDef {
  id: string;
  name: string;
  glyph: string;
  emoji: string;
  color: string;
  desc: string;
  baseCost: number;
  baseCps: number;
}

export const COST_GROWTH = 1.15;

export const PRODUCERS: ProducerDef[] = [
  { id: "helper", name: "お手伝いハム", glyph: "ハ", emoji: "🐹", color: "#f2a65a", desc: "ちいさな手でおやつをにぎにぎ。", baseCost: 15, baseCps: 0.1 },
  { id: "wheel", name: "回し車", glyph: "車", emoji: "🎡", color: "#e8862e", desc: "カラカラ回して生地をこねる。", baseCost: 100, baseCps: 1 },
  { id: "field", name: "ひまわり畑", glyph: "畑", emoji: "🌻", color: "#f5b921", desc: "種はおやつの原料そのもの。", baseCost: 1100, baseCps: 8 },
  { id: "kitchen", name: "おやつキッチン", glyph: "厨", emoji: "🍳", color: "#d96f32", desc: "焼きたての香りが工房いっぱい。", baseCost: 12000, baseCps: 47 },
  { id: "tunnel", name: "ほっぺトンネル", glyph: "洞", emoji: "🕳️", color: "#b5651d", desc: "ほっぺに詰めて大量輸送。", baseCost: 130000, baseCps: 260 },
  { id: "factory", name: "はむにぎり工場", glyph: "工", emoji: "🏭", color: "#a0522d", desc: "ベルトコンベアでにぎりまくる。", baseCost: 1400000, baseCps: 1400 },
  { id: "lab", name: "おやつ研究所", glyph: "研", emoji: "🔬", color: "#7cb350", desc: "究極の配合を日々研究中。", baseCost: 20000000, baseCps: 7800 },
  { id: "rocket", name: "種まきロケット", glyph: "宙", emoji: "🚀", color: "#5b8c5a", desc: "宇宙から種をまけば畑は無限。", baseCost: 330000000, baseCps: 44000 },
  { id: "moon", name: "月面工房", glyph: "月", emoji: "🌕", color: "#8e7cc3", desc: "低重力だとふっくらにぎれる。", baseCost: 5100000000, baseCps: 260000 },
  { id: "temple", name: "はむにぎり神殿", glyph: "殿", emoji: "⛩️", color: "#c9a227", desc: "おやつの神様が宿る場所。", baseCost: 75000000000, baseCps: 1600000 },
];

export interface UpgradeDef {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  cost: number;
  kind: "click" | "producer" | "global";
  producerId?: string;
  mult: number;
  /** Unlock condition, checked against current state. */
  when: (s: GameState) => boolean;
}

export interface PrestigeUpgradeDef {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  cost: number; // in ほしのかけら
  /** 1 = 星屑, 2 = 月光, 3 = 銀河, 4 = 宇宙. Higher tiers are the long-game goal. */
  tier: 1 | 2 | 3 | 4;
  /** Permanent global production multiplier while owned (data-driven). */
  globalMult?: number;
  /** Permanent click multiplier while owned (data-driven). */
  clickMult?: number;
}

export interface GrandUpgradeDef {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  cost: number; // in にじのかけら
  /** Permanent global production multiplier while owned (survives 大転生). */
  globalMult?: number;
  /** Permanent click multiplier while owned (survives 大転生). */
  clickMult?: number;
  /** Multiplier on ほしのかけら gained from normal 転生. */
  shardMult?: number;
}

export interface GameState {
  treats: number;
  runTreats: number; // earned since last rebirth
  allTimeTreats: number;
  totalClicks: number;
  rebirths: number;
  shards: number; // unspent 転生 currency
  totalShards: number; // lifetime shards (drives the permanent coefficient)
  producers: Record<string, number>;
  upgrades: string[];
  prestigeUpgrades: string[];
  goldenTreats: number; // golden treats caught, lifetime
  // ---- 大転生 (grand rebirth) ----
  grandShards: number; // unspent にじのかけら
  totalGrandShards: number; // lifetime にじのかけら (drives the grand coefficient)
  grandRebirths: number;
  grandUpgrades: string[]; // 大転生アイテム — survive 大転生 itself
}

export function freshState(): GameState {
  return {
    treats: 0,
    runTreats: 0,
    allTimeTreats: 0,
    totalClicks: 0,
    rebirths: 0,
    shards: 0,
    totalShards: 0,
    producers: {},
    upgrades: [],
    prestigeUpgrades: [],
    goldenTreats: 0,
    grandShards: 0,
    totalGrandShards: 0,
    grandRebirths: 0,
    grandUpgrades: [],
  };
}

const owned = (id: string, n: number) => (s: GameState) =>
  (s.producers[id] ?? 0) >= n;

export const UPGRADES: UpgradeDef[] = [
  // Click upgrades — double click power each.
  { id: "click1", name: "つよい前歯", emoji: "🦷", desc: "クリックの生産量が2倍", cost: 100, kind: "click", mult: 2, when: (s) => s.totalClicks >= 25 },
  { id: "click2", name: "にぎり手袋", emoji: "🧤", desc: "クリックの生産量が2倍", cost: 5000, kind: "click", mult: 2, when: (s) => s.totalClicks >= 150 },
  { id: "click3", name: "高速にぎり", emoji: "💨", desc: "クリックの生産量が2倍", cost: 250000, kind: "click", mult: 2, when: (s) => s.totalClicks >= 400 },
  { id: "click4", name: "ほっぺブースト", emoji: "🎈", desc: "クリックの生産量が2倍", cost: 25000000, kind: "click", mult: 2, when: (s) => s.totalClicks >= 800 },
  { id: "click5", name: "神のにぎり", emoji: "✨", desc: "クリックの生産量が2倍", cost: 5000000000, kind: "click", mult: 2, when: (s) => s.totalClicks >= 1500 },
  // Per-producer doublers (emoji mirrors the producer they boost).
  { id: "helper10", name: "ハム団結", emoji: "🐹", desc: "お手伝いハムの生産が2倍", cost: 1000, kind: "producer", producerId: "helper", mult: 2, when: owned("helper", 10) },
  { id: "helper25", name: "ハム大行進", emoji: "🐹", desc: "お手伝いハムの生産が2倍", cost: 25000, kind: "producer", producerId: "helper", mult: 2, when: owned("helper", 25) },
  { id: "wheel10", name: "ベアリング車輪", emoji: "🎡", desc: "回し車の生産が2倍", cost: 8000, kind: "producer", producerId: "wheel", mult: 2, when: owned("wheel", 10) },
  { id: "wheel25", name: "ターボ回し車", emoji: "🎡", desc: "回し車の生産が2倍", cost: 200000, kind: "producer", producerId: "wheel", mult: 2, when: owned("wheel", 25) },
  { id: "field10", name: "特大ひまわり", emoji: "🌻", desc: "ひまわり畑の生産が2倍", cost: 90000, kind: "producer", producerId: "field", mult: 2, when: owned("field", 10) },
  { id: "field25", name: "太陽の恵み", emoji: "🌻", desc: "ひまわり畑の生産が2倍", cost: 2200000, kind: "producer", producerId: "field", mult: 2, when: owned("field", 25) },
  { id: "kitchen10", name: "黄金オーブン", emoji: "🍳", desc: "おやつキッチンの生産が2倍", cost: 1000000, kind: "producer", producerId: "kitchen", mult: 2, when: owned("kitchen", 10) },
  { id: "kitchen25", name: "炎の料理人", emoji: "🍳", desc: "おやつキッチンの生産が2倍", cost: 25000000, kind: "producer", producerId: "kitchen", mult: 2, when: owned("kitchen", 25) },
  { id: "tunnel10", name: "ほっぺ拡張工事", emoji: "🕳️", desc: "ほっぺトンネルの生産が2倍", cost: 11000000, kind: "producer", producerId: "tunnel", mult: 2, when: owned("tunnel", 10) },
  { id: "factory10", name: "フル稼働ライン", emoji: "🏭", desc: "はむにぎり工場の生産が2倍", cost: 120000000, kind: "producer", producerId: "factory", mult: 2, when: owned("factory", 10) },
  { id: "lab10", name: "秘伝のレシピ", emoji: "🔬", desc: "おやつ研究所の生産が2倍", cost: 1700000000, kind: "producer", producerId: "lab", mult: 2, when: owned("lab", 10) },
  { id: "rocket10", name: "種まき衛星群", emoji: "🚀", desc: "種まきロケットの生産が2倍", cost: 28000000000, kind: "producer", producerId: "rocket", mult: 2, when: owned("rocket", 10) },
  { id: "moon10", name: "月のうさぎ提携", emoji: "🌕", desc: "月面工房の生産が2倍", cost: 430000000000, kind: "producer", producerId: "moon", mult: 2, when: owned("moon", 10) },
  { id: "temple10", name: "神殿の大祭", emoji: "⛩️", desc: "はむにぎり神殿の生産が2倍", cost: 6400000000000, kind: "producer", producerId: "temple", mult: 2, when: owned("temple", 10) },
  // Global upgrades.
  { id: "global1", name: "工房の合言葉", emoji: "📣", desc: "全体の生産が+50%", cost: 50000, kind: "global", mult: 1.5, when: (s) => s.runTreats >= 100000 },
  { id: "global2", name: "おやつの日制定", emoji: "🎊", desc: "全体の生産が+50%", cost: 50000000, kind: "global", mult: 1.5, when: (s) => s.runTreats >= 100000000 },
  { id: "global3", name: "世界はむにぎり化計画", emoji: "🌍", desc: "全体の生産が2倍", cost: 100000000000, kind: "global", mult: 2, when: (s) => s.runTreats >= 1000000000000 },
];

export const PRESTIGE_UPGRADES: PrestigeUpgradeDef[] = [
  // ---- ティア1：星屑（従来の6個） ----
  { id: "p_seed", name: "星の種", emoji: "🌱", desc: "転生後、おやつ100個を持ってスタート", cost: 1, tier: 1 },
  { id: "p_click", name: "星屑の手袋", emoji: "🌠", desc: "クリックの生産量が永続的に3倍", cost: 3, tier: 1, clickMult: 3 },
  { id: "p_speed", name: "時渡りの回し車", emoji: "⏳", desc: "全体の生産が永続的に+50%", cost: 5, tier: 1, globalMult: 1.5 },
  { id: "p_offline", name: "おひるね上手", emoji: "😴", desc: "オフライン収益が50%→100%になる", cost: 8, tier: 1 },
  { id: "p_golden", name: "黄金の嗅覚", emoji: "👃", desc: "金の種の出現間隔が半分になる", cost: 12, tier: 1 },
  { id: "p_factory", name: "星屑オーブン", emoji: "🔥", desc: "全体の生産が永続的に2倍", cost: 25, tier: 1, globalMult: 2 },
  // ---- ティア2：月光 ----
  { id: "p_moonlight", name: "月光の毛布", emoji: "🌙", desc: "全体の生産が永続的に2倍", cost: 40, tier: 2, globalMult: 2 },
  { id: "p_comet", name: "彗星エキス", emoji: "☄️", desc: "クリックの生産量が永続的に3倍", cost: 60, tier: 2, clickMult: 3 },
  { id: "p_galaxy", name: "銀河の回し車", emoji: "🌌", desc: "全体の生産が永続的に2倍", cost: 90, tier: 2, globalMult: 2 },
  { id: "p_stardust_chef", name: "星屑シェフの帽子", emoji: "👨‍🍳", desc: "全体の生産が永続的に+50%", cost: 140, tier: 2, globalMult: 1.5 },
  { id: "p_nebula", name: "星雲のゆりかご", emoji: "🌠", desc: "全体の生産が永続的に2倍", cost: 200, tier: 2, globalMult: 2 },
  // ---- ティア3：銀河 ----
  { id: "p_blackhole", name: "ブラックホールほっぺ", emoji: "🕳️", desc: "クリックの生産量が永続的に4倍", cost: 280, tier: 3, clickMult: 4 },
  { id: "p_supernova", name: "超新星オーブン", emoji: "💥", desc: "全体の生産が永続的に3倍", cost: 400, tier: 3, globalMult: 3 },
  { id: "p_quasar", name: "クエーサーの灯", emoji: "🔆", desc: "全体の生産が永続的に2倍", cost: 550, tier: 3, globalMult: 2 },
  { id: "p_bigbang", name: "ビッグバンにぎり", emoji: "💫", desc: "全体の生産が永続的に3倍", cost: 750, tier: 3, globalMult: 3 },
  { id: "p_wormhole", name: "ワームホール前歯", emoji: "🌀", desc: "クリックの生産量が永続的に4倍", cost: 1000, tier: 3, clickMult: 4 },
  { id: "p_multiverse", name: "マルチバース工房", emoji: "🪐", desc: "全体の生産が永続的に3倍", cost: 1350, tier: 3, globalMult: 3 },
  // ---- ティア4：宇宙 ----
  { id: "p_darkenergy", name: "ダークエナジー種", emoji: "🌑", desc: "全体の生産が永続的に2倍", cost: 1750, tier: 4, globalMult: 2 },
  { id: "p_chronos", name: "時を超えたレシピ", emoji: "⏰", desc: "全体の生産が永続的に2倍", cost: 2250, tier: 4, globalMult: 2 },
  { id: "p_eternity", name: "永遠のほっぺ", emoji: "♾️", desc: "クリックの生産量が永続的に5倍", cost: 2900, tier: 4, clickMult: 5 },
  { id: "p_cosmos", name: "コスモス神殿", emoji: "🌸", desc: "全体の生産が永続的に4倍", cost: 3700, tier: 4, globalMult: 4 },
  { id: "p_infinity", name: "無限のにぎり", emoji: "🔮", desc: "全体の生産が永続的に3倍", cost: 4700, tier: 4, globalMult: 3 },
  { id: "p_omega", name: "オメガオーブン", emoji: "🔱", desc: "全体の生産が永続的に5倍", cost: 6000, tier: 4, globalMult: 5 },
  { id: "p_creator", name: "創世のにぎり手", emoji: "🌅", desc: "クリックの生産量が永続的に10倍", cost: 8000, tier: 4, clickMult: 10 },
];

export const PRESTIGE_TIER_NAMES: Record<number, string> = {
  1: "ティア1：星屑",
  2: "ティア2：月光",
  3: "ティア3：銀河",
  4: "ティア4：宇宙",
};

/** 大転生アイテム — bought with にじのかけら, survive 大転生 itself. */
export const GRAND_UPGRADES: GrandUpgradeDef[] = [
  { id: "g_origin", name: "原初の種", emoji: "🌱", desc: "転生・大転生のたびに、おやつ10,000個を持ってスタート", cost: 1 },
  { id: "g_gear", name: "時空の歯車", emoji: "⚙️", desc: "全体の生産が永続的に3倍", cost: 2, globalMult: 3 },
  { id: "g_glove", name: "虹にぎり手袋", emoji: "🌈", desc: "クリックの生産量が永続的に5倍", cost: 3, clickMult: 5 },
  { id: "g_amp", name: "かけら増幅器", emoji: "💠", desc: "転生でもらえる ほしのかけら が2倍", cost: 5, shardMult: 2 },
  { id: "g_dream", name: "夢渡りの毛布", emoji: "🛌", desc: "オフライン収益が100%になり、上限が8時間→16時間に伸びる", cost: 8 },
  { id: "g_crystal", name: "虹の水晶", emoji: "🔮", desc: "金の種の出現間隔が約1/3になる", cost: 12 },
  { id: "g_oven", name: "銀河オーブン", emoji: "🔥", desc: "全体の生産が永続的に3倍", cost: 18, globalMult: 3 },
  { id: "g_amp2", name: "かけら大増幅器", emoji: "💎", desc: "転生でもらえる ほしのかけら が3倍（増幅器と合わせて6倍）", cost: 25, shardMult: 3 },
  { id: "g_fang", name: "次元の前歯", emoji: "🦷", desc: "クリックの生産量が永続的に5倍", cost: 35, clickMult: 5 },
  { id: "g_heart", name: "宇宙の心臓", emoji: "❤️", desc: "全体の生産が永続的に5倍", cost: 55, globalMult: 5 },
  { id: "g_crown", name: "はむ神の加護", emoji: "👑", desc: "全体の生産が永続的に10倍、クリックも10倍", cost: 90, globalMult: 10, clickMult: 10 },
];

/** 大転生 requires at least this many lifetime ほしのかけら in the current era. */
export const GRAND_THRESHOLD = 100;
/** にじのかけら gained per GRAND_DIVISOR lifetime ほしのかけら. */
export const GRAND_DIVISOR = 20;

/** にじのかけら earned by grand-rebirthing with the given lifetime shards. */
export function grandShardsFor(totalShards: number): number {
  if (totalShards < GRAND_THRESHOLD) return 0;
  return Math.floor(totalShards / GRAND_DIVISOR);
}

/** Permanent production coefficient from lifetime にじのかけら: +10% each. */
export function grandMult(totalGrandShards: number): number {
  return 1 + totalGrandShards * 0.1;
}

/** Multiplier on ほしのかけら from 大転生アイテム (かけら増幅器 etc.). */
export function shardGainMult(state: GameState): number {
  let m = 1;
  for (const g of GRAND_UPGRADES) {
    if (g.shardMult && state.grandUpgrades.includes(g.id)) m *= g.shardMult;
  }
  return m;
}

/** Shards earned by rebirthing with the given run earnings (× 大転生の増幅). */
export function shardsForRun(runTreats: number, gainMult = 1): number {
  return Math.floor(150 * Math.cbrt(runTreats / 1e12) * gainMult);
}

/** Permanent production coefficient from lifetime shards: +2% each. */
export function prestigeMult(totalShards: number): number {
  return 1 + totalShards * 0.02;
}

export function producerMult(state: GameState, producerId: string): number {
  let m = 1;
  for (const u of UPGRADES) {
    if (u.kind === "producer" && u.producerId === producerId && state.upgrades.includes(u.id)) {
      m *= u.mult;
    }
  }
  return m;
}

export function globalMult(state: GameState): number {
  let m = prestigeMult(state.totalShards) * grandMult(state.totalGrandShards);
  for (const u of UPGRADES) {
    if (u.kind === "global" && state.upgrades.includes(u.id)) m *= u.mult;
  }
  for (const p of PRESTIGE_UPGRADES) {
    if (p.globalMult && state.prestigeUpgrades.includes(p.id)) m *= p.globalMult;
  }
  for (const g of GRAND_UPGRADES) {
    if (g.globalMult && state.grandUpgrades.includes(g.id)) m *= g.globalMult;
  }
  return m;
}

/** Total auto-production per second, including every multiplier. */
export function totalCps(state: GameState): number {
  const g = globalMult(state);
  let sum = 0;
  for (const p of PRODUCERS) {
    const n = state.producers[p.id] ?? 0;
    if (n > 0) sum += p.baseCps * n * producerMult(state, p.id);
  }
  return sum * g;
}

/** Treats gained per click (before any golden-treat frenzy multiplier). */
export function clickPower(state: GameState): number {
  let p = 1;
  for (const u of UPGRADES) {
    if (u.kind === "click" && state.upgrades.includes(u.id)) p *= u.mult;
  }
  for (const pu of PRESTIGE_UPGRADES) {
    if (pu.clickMult && state.prestigeUpgrades.includes(pu.id)) p *= pu.clickMult;
  }
  for (const g of GRAND_UPGRADES) {
    if (g.clickMult && state.grandUpgrades.includes(g.id)) p *= g.clickMult;
  }
  // Clicking scales a little with your factory output, Cookie-Clicker style.
  p += totalCps(state) * 0.02;
  return p;
}

export function producerCost(def: ProducerDef, ownedCount: number): number {
  return Math.ceil(def.baseCost * Math.pow(COST_GROWTH, ownedCount));
}

export function bulkCost(def: ProducerDef, ownedCount: number, qty: number): number {
  let total = 0;
  for (let i = 0; i < qty; i++) total += producerCost(def, ownedCount + i);
  return total;
}

export function maxAffordable(def: ProducerDef, ownedCount: number, budget: number): number {
  let qty = 0;
  let spent = 0;
  while (qty < 10000) {
    const c = producerCost(def, ownedCount + qty);
    if (spent + c > budget) break;
    spent += c;
    qty++;
  }
  return qty;
}

// ---- Number formatting (Japanese large units) ----

const UNITS: Array<[number, string]> = [
  [1e32, "溝"],
  [1e28, "穣"],
  [1e24, "𥝱"],
  [1e20, "垓"],
  [1e16, "京"],
  [1e12, "兆"],
  [1e8, "億"],
  [1e4, "万"],
];

export function fmt(n: number): string {
  if (!Number.isFinite(n)) return "∞";
  if (n < 0) return "-" + fmt(-n);
  if (n < 10000) {
    return Number.isInteger(n)
      ? Math.floor(n).toLocaleString("ja-JP")
      : n.toFixed(1);
  }
  for (const [value, label] of UNITS) {
    if (n >= value) {
      const v = n / value;
      const str = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
      return `${str}${label}`;
    }
  }
  return n.toExponential(2);
}

export function fmtInt(n: number): string {
  return fmt(Math.floor(n));
}
