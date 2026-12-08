import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api } from "./api";
import {
PRODUCERS,
UPGRADES,
PRESTIGE_UPGRADES,
PRESTIGE_TIER_NAMES,
GRAND_UPGRADES,
GRAND_THRESHOLD,
freshState,
shardsForRun,
prestigeMult,
grandShardsFor,
grandMult,
shardGainMult,
totalCps,
clickPower,
producerMult,
globalMult,
producerCost,
bulkCost,
maxAffordable,
fmt,
fmtInt,
type GameState,
type ProducerDef,
type UpgradeDef,
} from "./game";
import hamsterImg from "./assets/hamster.webp";

const FRENZY_MULT = 7;
const FRENZY_SECONDS = 20;

type Tab = "shop" | "prestige" | "stats";
type BuyQty = 1 | 10 | 100 | "max";

interface Floater {
  id: number;
  x: number;
  y: number;
  text: string;
  golden: boolean;
}

interface Particle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  color: string;
  round: boolean;
  spin: number;
}

const PARTICLE_COLORS = ["#e8862e", "#f5b921", "#7cb350", "#d96f32", "#f2a65a"];
const GOLD_PARTICLE_COLORS = ["#f5b921", "#ffd95e", "#e8862e", "#fff3b0"];

function sanitize(raw: unknown): GameState {
  const base = freshState();
  if (typeof raw !== "object" || raw === null) return base;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, d: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d;
  const producers: Record<string, number> = {};
  if (typeof r.producers === "object" && r.producers !== null) {
    for (const p of PRODUCERS) {
      const v = (r.producers as Record<string, unknown>)[p.id];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        producers[p.id] = Math.floor(v);
      }
    }
  }
  const idList = (v: unknown, known: string[]) =>
    Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string" && known.includes(x))
      : [];
  return {
    treats: num(r.treats, 0),
    runTreats: num(r.runTreats, 0),
    allTimeTreats: num(r.allTimeTreats, 0),
    totalClicks: num(r.totalClicks, 0),
    rebirths: num(r.rebirths, 0),
    shards: num(r.shards, 0),
    totalShards: num(r.totalShards, 0),
    producers,
    upgrades: idList(r.upgrades, UPGRADES.map((u) => u.id)),
    prestigeUpgrades: idList(r.prestigeUpgrades, PRESTIGE_UPGRADES.map((u) => u.id)),
    goldenTreats: num(r.goldenTreats, 0),
    grandShards: num(r.grandShards, 0),
    totalGrandShards: num(r.totalGrandShards, 0),
    grandRebirths: num(r.grandRebirths, 0),
    grandUpgrades: idList(r.grandUpgrades, GRAND_UPGRADES.map((u) => u.id)),
  };
}

export function App() {
  const load = useQuery({ queryKey: ["game-save"], queryFn: () => api.loadGame({}) });
  const [state, setState] = useState<GameState>(() => freshState());
  const [ready, setReady] = useState(false);
  const [offlineInfo, setOfflineInfo] = useState<{ seconds: number; gain: number } | null>(null);
  const [tab, setTab] = useState<Tab>("shop");
  const [buyQty, setBuyQty] = useState<BuyQty>(1);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [popping, setPopping] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [goldenVisible, setGoldenVisible] = useState(false);
  const [goldenPos, setGoldenPos] = useState({ x: 70, y: 12 });
  const [confirmRebirth, setConfirmRebirth] = useState(false);
  const [confirmGrand, setConfirmGrand] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [frenzyLeft, setFrenzyLeft] = useState(0);

  const stateRef = useRef(state);
  stateRef.current = state;
  const frenzyUntilRef = useRef(0);
  const goldenRef = useRef({ nextAt: 0, visibleUntil: 0 });
  const floaterId = useRef(0);
  const particleId = useRef(0);
  const initRef = useRef(false);

  const saveMut = useMutation({
    mutationFn: async (payload: string) => await api.saveGame({ state: payload }),
    onSuccess: () => setLastSavedAt(new Date()),
  });
  const wipeMut = useMutation({
    mutationFn: async () => await api.wipeSave({}),
  });

  const doSave = () => {
    const s = stateRef.current;
    saveMut.mutate(JSON.stringify({ ...s, cps: totalCps(s) }));
  };
  const doSaveRef = useRef(doSave);
  doSaveRef.current = doSave;

  // ---- Load saved state + offline earnings (once) ----
  useEffect(() => {
    if (!load.data || initRef.current) return;
    initRef.current = true;
    let s = freshState();
    if (load.data.hasSave && load.data.state) {
      try {
        s = sanitize(JSON.parse(load.data.state));
      } catch {
        s = freshState();
      }
    }
    if (load.data.offlineGain > 0) {
      s = {
        ...s,
        treats: s.treats + load.data.offlineGain,
        runTreats: s.runTreats + load.data.offlineGain,
        allTimeTreats: s.allTimeTreats + load.data.offlineGain,
      };
      if (load.data.offlineSeconds >= 60) {
        setOfflineInfo({ seconds: load.data.offlineSeconds, gain: load.data.offlineGain });
      }
    }
    setState(s);
    setReady(true);
  }, [load.data]);

  // ---- Production tick (10x / sec) ----
  useEffect(() => {
    if (!ready) return;
    const iv = setInterval(() => {
      const now = Date.now();
      setFrenzyLeft(Math.max(0, Math.ceil((frenzyUntilRef.current - now) / 1000)));
      setState((prev) => {
        const frenzy = now < frenzyUntilRef.current ? FRENZY_MULT : 1;
        const gain = totalCps(prev) * frenzy * 0.1;
        if (gain <= 0) return prev;
        return {
          ...prev,
          treats: prev.treats + gain,
          runTreats: prev.runTreats + gain,
          allTimeTreats: prev.allTimeTreats + gain,
        };
      });
    }, 100);
    return () => clearInterval(iv);
  }, [ready]);

  // ---- Autosave ----
  useEffect(() => {
    if (!ready) return;
    const iv = setInterval(() => doSaveRef.current(), 10000);
    const onVis = () => {
      if (document.visibilityState === "hidden") doSaveRef.current();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ready]);

  // ---- Golden treat scheduling ----
  useEffect(() => {
    if (!ready) return;
    const schedule = () => {
      const s = stateRef.current;
      const rainbow = s.grandUpgrades.includes("g_crystal");
      const fast = s.prestigeUpgrades.includes("p_golden");
      const min = rainbow ? 30 : fast ? 45 : 90;
      const span = rainbow ? 50 : fast ? 75 : 150;
      goldenRef.current.nextAt = Date.now() + (min + Math.random() * span) * 1000;
    };
    schedule();
    const iv = setInterval(() => {
      const now = Date.now();
      const g = goldenRef.current;
      if (!goldenVisible && g.nextAt > 0 && now >= g.nextAt) {
        g.visibleUntil = now + 15000;
        setGoldenPos({ x: 8 + Math.random() * 68, y: 4 + Math.random() * 30 });
        setGoldenVisible(true);
      } else if (goldenVisible && now > g.visibleUntil) {
        setGoldenVisible(false);
        schedule();
      }
    }, 500);
    return () => clearInterval(iv);
  }, [ready, goldenVisible]);

  const cps = totalCps(state);
  const frenzyActive = frenzyLeft > 0;
  const displayCps = cps * (frenzyActive ? FRENZY_MULT : 1);
  const perClick = clickPower(state) * (frenzyActive ? FRENZY_MULT : 1);
  const pendingShards = shardsForRun(state.runTreats, shardGainMult(state));
  const coeff = prestigeMult(state.totalShards);
  const pendingGrand = grandShardsFor(state.totalShards);
  const grandCoeff = grandMult(state.totalGrandShards);

  const addFloater = (x: number, y: number, text: string, golden = false) => {
    const id = ++floaterId.current;
    setFloaters((f) => [...f.slice(-14), { id, x, y, text, golden }]);
    setTimeout(() => setFloaters((f) => f.filter((fl) => fl.id !== id)), 1000);
  };

  const spawnParticles = (x: number, y: number, golden = false) => {
    const palette = golden ? GOLD_PARTICLE_COLORS : PARTICLE_COLORS;
    const batch: Particle[] = Array.from({ length: golden ? 12 : 8 }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const dist = 36 + Math.random() * 56;
      return {
        id: ++particleId.current,
        x,
        y,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 34,
        size: 6 + Math.random() * 8,
        color: palette[i % palette.length] ?? "#e8862e",
        round: Math.random() < 0.7,
        spin: -120 + Math.random() * 240,
      };
    });
    setParticles((p) => [...p.slice(-48), ...batch]);
    const ids = new Set(batch.map((b) => b.id));
    setTimeout(() => setParticles((p) => p.filter((pt) => !ids.has(pt.id))), 780);
  };

  const showBanner = (text: string) => {
    setBanner(text);
    setTimeout(() => setBanner(null), 4500);
  };

  const handleClick = (e: PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const gain = perClick;
    setState((prev) => ({
      ...prev,
      treats: prev.treats + gain,
      runTreats: prev.runTreats + gain,
      allTimeTreats: prev.allTimeTreats + gain,
      totalClicks: prev.totalClicks + 1,
    }));
    addFloater(x, y, `+${fmt(gain)}`);
    spawnParticles(x, y);
    setPopping(true);
    setTimeout(() => setPopping(false), 230);
  };

  const handleGolden = () => {
    setGoldenVisible(false);
    goldenRef.current.nextAt = 0;
    spawnParticles(goldenPos.x, goldenPos.y, true);
    setState((prev) => ({ ...prev, goldenTreats: prev.goldenTreats + 1 }));
    if (Math.random() < 0.5) {
      frenzyUntilRef.current = Date.now() + FRENZY_SECONDS * 1000;
      showBanner(`フィーバー！ ${FRENZY_SECONDS}秒間、生産が${FRENZY_MULT}倍！`);
    } else {
      const gain = Math.max(cps * 60, clickPower(state) * 20, 10);
      setState((prev) => ({
        ...prev,
        treats: prev.treats + gain,
        runTreats: prev.runTreats + gain,
        allTimeTreats: prev.allTimeTreats + gain,
      }));
      showBanner(`金の種！ おやつをどっさり +${fmtInt(gain)}個 ゲット！`);
    }
  };

  const buyProducer = (def: ProducerDef) => {
    const ownedCount = state.producers[def.id] ?? 0;
    let qty = buyQty === "max" ? maxAffordable(def, ownedCount, state.treats) : buyQty;
    if (qty <= 0) return;
    let cost = bulkCost(def, ownedCount, qty);
    if (cost > state.treats) {
      qty = maxAffordable(def, ownedCount, state.treats);
      if (qty <= 0) return;
      cost = bulkCost(def, ownedCount, qty);
    }
    setState((prev) => ({
      ...prev,
      treats: prev.treats - cost,
      producers: { ...prev.producers, [def.id]: (prev.producers[def.id] ?? 0) + qty },
    }));
  };

  const buyUpgrade = (u: UpgradeDef) => {
    if (state.upgrades.includes(u.id) || state.treats < u.cost) return;
    setState((prev) => ({
      ...prev,
      treats: prev.treats - u.cost,
      upgrades: [...prev.upgrades, u.id],
    }));
  };

  const buyPrestigeUpgrade = (id: string, cost: number) => {
    if (state.prestigeUpgrades.includes(id) || state.shards < cost) return;
    setState((prev) => ({
      ...prev,
      shards: prev.shards - cost,
      prestigeUpgrades: [...prev.prestigeUpgrades, id],
    }));
    setTimeout(() => doSaveRef.current(), 50);
  };

  const buyGrandUpgrade = (id: string, cost: number) => {
    if (state.grandUpgrades.includes(id) || state.grandShards < cost) return;
    setState((prev) => ({
      ...prev,
      grandShards: prev.grandShards - cost,
      grandUpgrades: [...prev.grandUpgrades, id],
    }));
    setTimeout(() => doSaveRef.current(), 50);
  };

  /** Starting treats after a reset: 原初の種 (grand) beats 星の種 (prestige). */
  const startTreats = (s: GameState) =>
    s.grandUpgrades.includes("g_origin")
      ? 10000
      : s.prestigeUpgrades.includes("p_seed")
        ? 100
        : 0;

  const doRebirth = () => {
    if (pendingShards <= 0) return;
    const keep = stateRef.current;
    const gain = shardsForRun(keep.runTreats, shardGainMult(keep));
    const next: GameState = {
      ...freshState(),
      allTimeTreats: keep.allTimeTreats,
      totalClicks: keep.totalClicks,
      goldenTreats: keep.goldenTreats,
      rebirths: keep.rebirths + 1,
      shards: keep.shards + gain,
      totalShards: keep.totalShards + gain,
      prestigeUpgrades: keep.prestigeUpgrades,
      grandShards: keep.grandShards,
      totalGrandShards: keep.totalGrandShards,
      grandRebirths: keep.grandRebirths,
      grandUpgrades: keep.grandUpgrades,
      treats: startTreats(keep),
    };
    setState(next);
    setConfirmRebirth(false);
    frenzyUntilRef.current = 0;
    showBanner(`転生完了！ ほしのかけら +${gain}（生産係数 ×${prestigeMult(next.totalShards).toFixed(2)}）`);
    setTimeout(() => doSaveRef.current(), 50);
  };

  const doGrandRebirth = () => {
    const keep = stateRef.current;
    const gain = grandShardsFor(keep.totalShards);
    if (gain <= 0) return;
    const next: GameState = {
      ...freshState(),
      allTimeTreats: keep.allTimeTreats,
      totalClicks: keep.totalClicks,
      goldenTreats: keep.goldenTreats,
      rebirths: keep.rebirths,
      grandShards: keep.grandShards + gain,
      totalGrandShards: keep.totalGrandShards + gain,
      grandRebirths: keep.grandRebirths + 1,
      grandUpgrades: keep.grandUpgrades,
      // 転生アイテムは消えるので、スタート特典は大転生アイテムの原初の種だけ。
      treats: keep.grandUpgrades.includes("g_origin") ? 10000 : 0,
    };
    setState(next);
    setConfirmGrand(false);
    setConfirmRebirth(false);
    frenzyUntilRef.current = 0;
    showBanner(`大転生完了！ にじのかけら +${gain}（大転生係数 ×${grandMult(next.totalGrandShards).toFixed(2)}）`);
    setTimeout(() => doSaveRef.current(), 50);
  };

  const doWipe = () => {
    wipeMut.mutate();
    setState(freshState());
    setConfirmWipe(false);
    frenzyUntilRef.current = 0;
    showBanner("データをリセットしました。はじめからどうぞ！");
  };

  const availableUpgrades = useMemo(
    () =>
      UPGRADES.filter((u) => !state.upgrades.includes(u.id) && u.when(state)).sort(
        (a, b) => a.cost - b.cost,
      ),
    [state],
  );

  if (load.isPending || !ready) {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <main className="px-4 py-16 text-center">
          <p className="text-lg font-bold text-[var(--text)]">工房をあたためています…</p>
          <p className="mt-2 text-sm text-[var(--dim)]">ハムスターたちが集まってきています</p>
        </main>
      </div>
    );
  }

  if (load.isError) {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <main className="px-4 py-16 text-center">
          <p className="text-lg font-bold text-[var(--text)]">セーブデータを読み込めませんでした</p>
          <button
            type="button"
            onClick={() => load.refetch()}
            className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2 font-bold text-white"
          >
            もう一度読み込む
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-5xl px-4 pb-10">
        {/* ---- Counter header ---- */}
        <header className="pt-4 text-center">
          <p className="text-sm font-bold text-[var(--dim)]">おやつ</p>
          <p className="text-5xl font-extrabold leading-tight text-[var(--text)]">
            {fmtInt(state.treats)}
            <span className="ml-1 text-2xl">個</span>
          </p>
          <p className="mt-1 text-sm font-medium text-[var(--dim)]">
            毎秒 {fmt(displayCps)}個 ・ クリック {fmt(perClick)}個
            {state.totalShards > 0 && (
              <span className="ml-2 font-bold text-[var(--accent-strong)]">
                転生係数 ×{coeff.toFixed(2)}
              </span>
            )}
            {state.totalGrandShards > 0 && (
              <span className="ml-2 font-bold text-[#7c3aed]">
                大転生係数 ×{grandCoeff.toFixed(2)}
              </span>
            )}
          </p>
          {frenzyActive && (
            <p className="mt-1 inline-block rounded-full bg-[var(--gold)] px-3 py-0.5 text-sm font-extrabold text-[#5c3d05]">
              フィーバー中！ あと{frenzyLeft}秒
            </p>
          )}
          {saveMut.isError && (
            <p className="mt-1 text-xs font-bold text-red-600">
              保存に失敗しました。通信環境を確認してください。
            </p>
          )}
        </header>

        {offlineInfo && (
          <div className="mx-auto mt-3 max-w-md rounded-2xl border-2 border-[var(--gold)] bg-[var(--surface)] px-4 py-3 text-center">
            <p className="font-bold">おかえりなさい！</p>
            <p className="mt-1 text-sm">
              お留守の間（{Math.floor(offlineInfo.seconds / 3600)}時間
              {Math.floor((offlineInfo.seconds % 3600) / 60)}分）、ハムスターたちが
              <span className="font-extrabold text-[var(--accent-strong)]">
                {" "}{fmtInt(offlineInfo.gain)}個
              </span>
              のおやつを作ってくれました。
            </p>
            <button
              type="button"
              onClick={() => setOfflineInfo(null)}
              className="mt-2 rounded-full bg-[var(--accent)] px-5 py-1.5 text-sm font-bold text-white"
            >
              受け取る
            </button>
          </div>
        )}

        {banner && (
          <div className="mx-auto mt-3 max-w-md rounded-2xl bg-[var(--gold)] px-4 py-2 text-center text-sm font-extrabold text-[#5c3d05]">
            {banner}
          </div>
        )}

        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* ---- Play area ---- */}
          <section aria-label="ハムスター" className="relative mx-auto w-full max-w-sm lg:sticky lg:top-6 lg:self-start">
            <div className="relative">
              <button
                type="button"
                aria-label="ハムスターをタップしておやつをにぎる"
                onPointerDown={handleClick}
                className={`relative block aspect-[10/9] w-full touch-manipulation select-none overflow-hidden rounded-[2rem] border-4 border-[var(--accent)] shadow-lg active:cursor-grabbing ${popping ? "ham-popping" : ""} ${frenzyActive ? "frenzy-glow" : ""}`}
              >
                <RoomScene state={state} />
                <span className="pointer-events-none absolute inset-x-0 bottom-[9%] flex h-[64%] items-end justify-center">
                  <img
                    src={hamsterImg}
                    alt="はむにぎり（グレーと白のハムスターぬいぐるみ）"
                    className="ham-idle block h-full w-auto object-contain"
                    draggable={false}
                  />
                </span>
              </button>
              {particles.map((p) => (
                <span
                  key={p.id}
                  aria-hidden="true"
                  className="particle pointer-events-none absolute z-10"
                  style={
                    {
                      left: `${p.x}%`,
                      top: `${p.y}%`,
                      width: p.size,
                      height: p.size,
                      backgroundColor: p.color,
                      borderRadius: p.round ? "50%" : "3px",
                      "--dx": `${p.dx}px`,
                      "--dy": `${p.dy}px`,
                      "--spin": `${p.spin}deg`,
                    } as CSSProperties
                  }
                />
              ))}
              {floaters.map((f) => (
                <span
                  key={f.id}
                  className={`float-number pointer-events-none absolute z-10 text-2xl font-extrabold ${f.golden ? "text-[var(--gold)]" : "text-[var(--accent-strong)]"}`}
                  style={{ left: `${f.x}%`, top: `${f.y}%` }}
                >
                  {f.text}
                </span>
              ))}
              {goldenVisible && (
                <button
                  type="button"
                  aria-label="金の種をつかまえる"
                  onClick={handleGolden}
                  className="golden-in golden-pulse absolute z-20 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--gold)] text-3xl shadow-xl"
                  style={{ left: `${goldenPos.x}%`, top: `${goldenPos.y}%` }}
                >
                  <span aria-hidden="true">✦</span>
                </button>
              )}
            </div>
            <p className="mt-3 text-center text-sm text-[var(--dim)]">
              タップでにぎにぎ！ 金の種（✦）が出たらタップでボーナス
            </p>
            <p className="mt-1 text-center text-xs text-[var(--dim)]">
              {lastSavedAt
                ? `保存済み ${lastSavedAt.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
                : "自動保存します"}
            </p>
            <WorkshopScene state={state} />
          </section>

          {/* ---- Tabbed panel ---- */}
          <section>
            <div
              role="tablist"
              aria-label="工房メニュー"
              className="flex gap-1 rounded-full bg-[var(--surface-alt)] p-1"
            >
              {(
                [
                  ["shop", "🏠 工房"],
                  ["prestige", `✨ 転生${pendingShards > 0 ? `（+${pendingShards}）` : ""}${pendingGrand > 0 ? " 🌈" : ""}`],
                  ["stats", "📊 記録"],
                ] as Array<[Tab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`flex-1 rounded-full px-3 py-2 text-sm font-extrabold transition-colors ${
                    tab === key
                      ? "bg-[var(--accent)] text-white shadow"
                      : "text-[var(--dim)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === "shop" && (
              <div className="mt-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">生産ライン</h2>
                  <div className="flex gap-1" role="group" aria-label="購入数">
                    {([1, 10, 100, "max"] as BuyQty[]).map((q) => (
                      <button
                        key={String(q)}
                        type="button"
                        aria-pressed={buyQty === q}
                        onClick={() => setBuyQty(q)}
                        className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                          buyQty === q
                            ? "bg-[var(--text)] text-[var(--bg)]"
                            : "bg-[var(--surface-alt)] text-[var(--dim)]"
                        }`}
                      >
                        {q === "max" ? "MAX" : `×${q}`}
                      </button>
                    ))}
                  </div>
                </div>
                <ul className="space-y-2">
                  {PRODUCERS.map((def, i) => (
                    <ProducerRow
                      key={def.id}
                      def={def}
                      state={state}
                      buyQty={buyQty}
                      revealed={
                        i === 0 ||
                        (state.producers[def.id] ?? 0) > 0 ||
                        (state.producers[PRODUCERS[i - 1]?.id ?? ""] ?? 0) > 0 ||
                        state.allTimeTreats >= def.baseCost * 0.5
                      }
                      onBuy={() => buyProducer(def)}
                    />
                  ))}
                </ul>

                <h2 className="mb-3 mt-6 text-lg font-extrabold">強化アイテム</h2>
                {availableUpgrades.length === 0 ? (
                  <p className="rounded-2xl bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">
                    今は買える強化がありません。生産ラインを増やすと新しい強化が解放されます。
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {availableUpgrades.map((u) => {
                      const afford = state.treats >= u.cost;
                      return (
                        <li key={u.id}>
                          <button
                            type="button"
                            aria-label={`強化「${u.name}」を買う`}
                            disabled={!afford}
                            onClick={() => buyUpgrade(u)}
                            className={`flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition-colors ${
                              afford
                                ? "border-[var(--gold)] bg-[var(--surface)]"
                                : "border-[var(--border)] bg-[var(--surface)] opacity-55"
                            }`}
                          >
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--gold)] text-[22px] leading-none">
                              <span aria-hidden="true">{u.emoji}</span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-extrabold">{u.name}</span>
                              <span className="block text-xs text-[var(--dim)]">{u.desc}</span>
                            </span>
                            <span className="shrink-0 text-sm font-extrabold text-[var(--accent-strong)]">
                              {fmtInt(u.cost)}個
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {state.upgrades.length > 0 && (
                  <p className="mt-3 text-xs text-[var(--dim)]">
                    購入済みの強化：{state.upgrades.length}件
                  </p>
                )}
              </div>
            )}

            {tab === "prestige" && (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl bg-[var(--surface)] p-4">
                  <h2 className="text-lg font-extrabold">転生の間</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                    工房を最初からやり直す代わりに「ほしのかけら」が手に入ります。
                    かけら1個につき生産が永続的に+2%（現在 ×{coeff.toFixed(2)}）。
                    施設・強化・おやつはリセットされますが、転生アイテムと記録は残ります。
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-xl bg-[var(--surface-alt)] p-3">
                      <dt className="text-xs font-bold text-[var(--dim)]">所持かけら</dt>
                      <dd className="text-2xl font-extrabold">{state.shards}個</dd>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-alt)] p-3">
                      <dt className="text-xs font-bold text-[var(--dim)]">今転生すると</dt>
                      <dd className="text-2xl font-extrabold text-[var(--accent-strong)]">
                        +{pendingShards}個
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-xs text-[var(--dim)]">
                    この周回で作ったおやつ：{fmtInt(state.runTreats)}個（累計で増えるほど、もらえるかけらが増えます）
                  </p>
                  {confirmRebirth ? (
                    <div className="mt-3 rounded-xl border-2 border-[var(--accent)] p-3">
                      <p className="text-sm font-bold">
                        本当に転生しますか？ 施設とおやつはリセットされます。
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={doRebirth}
                          className="flex-1 rounded-full bg-[var(--accent)] px-4 py-2 font-extrabold text-white"
                        >
                          転生する（+{pendingShards}）
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRebirth(false)}
                          className="flex-1 rounded-full bg-[var(--surface-alt)] px-4 py-2 font-bold"
                        >
                          やめておく
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingShards <= 0}
                      onClick={() => setConfirmRebirth(true)}
                      className="mt-3 w-full rounded-full bg-[var(--accent)] px-4 py-3 font-extrabold text-white disabled:opacity-40"
                    >
                      {pendingShards > 0
                        ? `転生して ほしのかけら +${pendingShards} を受け取る`
                        : "転生するには、この周回でもっとおやつを作ろう"}
                    </button>
                  )}
                </div>

                <div className="rounded-2xl bg-[var(--surface)] p-4">
                  <h3 className="font-extrabold">
                    転生アイテム（永続） {state.prestigeUpgrades.length}/{PRESTIGE_UPGRADES.length}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    上位ティアほど強力です。大転生すると転生アイテムはすべてリセットされます（大転生アイテムは残ります）。
                  </p>
                  <ul className="mt-3 space-y-2">
                    {PRESTIGE_UPGRADES.map((p, idx) => {
                      const ownedIt = state.prestigeUpgrades.includes(p.id);
                      const afford = state.shards >= p.cost;
                      const showTier =
                        idx === 0 || PRESTIGE_UPGRADES[idx - 1]?.tier !== p.tier;
                      return (
                        <Fragment key={p.id}>
                        {showTier && (
                          <li className="px-1 pb-0.5 pt-2 text-xs font-extrabold tracking-wide text-[#8e7cc3]">
                            {PRESTIGE_TIER_NAMES[p.tier]}
                          </li>
                        )}
                        <li
                          className={`flex items-center gap-3 rounded-2xl border-2 p-3 ${
                            ownedIt
                              ? "border-[var(--leaf)] bg-[var(--surface)]"
                              : "border-[var(--border)] bg-[var(--surface)]"
                          }`}
                        >
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#8e7cc3] text-[22px] leading-none">
                            <span aria-hidden="true">{p.emoji}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-extrabold">{p.name}</span>
                            <span className="block text-xs text-[var(--dim)]">{p.desc}</span>
                          </span>
                          {ownedIt ? (
                            <span className="shrink-0 text-sm font-extrabold text-[var(--leaf)]">
                              適用中
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`転生アイテム「${p.name}」を買う`}
                              disabled={!afford}
                              onClick={() => buyPrestigeUpgrade(p.id, p.cost)}
                              className="shrink-0 rounded-full bg-[#8e7cc3] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-40"
                            >
                              ✦ {p.cost}
                            </button>
                          )}
                        </li>
                        </Fragment>
                      );
                    })}
                  </ul>
                </div>

                <div className="rounded-2xl border-2 border-[#7c3aed] bg-[var(--surface)] p-4">
                  <h2 className="text-lg font-extrabold">🌈 大転生の間</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                    転生を重ねて貯めた実績そのものを捧げる、二段目の転生です。
                    おやつ・施設・強化に加えて、<span className="font-bold">ほしのかけらと転生アイテムもすべてリセット</span>されます。
                    代わりに「にじのかけら」が手に入り、1個につき生産が永続的に+10%（現在 ×{grandCoeff.toFixed(2)}）。
                    大転生アイテムは大転生しても残ります。
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-xl bg-[var(--surface-alt)] p-3">
                      <dt className="text-xs font-bold text-[var(--dim)]">所持にじのかけら</dt>
                      <dd className="text-2xl font-extrabold text-[#7c3aed]">{state.grandShards}個</dd>
                    </div>
                    <div className="rounded-xl bg-[var(--surface-alt)] p-3">
                      <dt className="text-xs font-bold text-[var(--dim)]">今大転生すると</dt>
                      <dd className="text-2xl font-extrabold text-[#7c3aed]">
                        +{pendingGrand}個
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-xs text-[var(--dim)]">
                    累計ほしのかけら {state.totalShards}個 ／ {GRAND_THRESHOLD}個ごとに大転生が可能になり、20個につき にじのかけら 1個に変換されます
                    {shardGainMult(state) > 1 && (
                      <>（かけら増幅中：転生のかけら ×{shardGainMult(state)}）</>
                    )}
                  </p>
                  {confirmGrand ? (
                    <div className="mt-3 rounded-xl border-2 border-[#7c3aed] p-3">
                      <p className="text-sm font-bold">
                        本当に大転生しますか？ ほしのかけら（{state.totalShards}個）と転生アイテム（{state.prestigeUpgrades.length}件）もすべて消えます。
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={doGrandRebirth}
                          className="flex-1 rounded-full bg-[#7c3aed] px-4 py-2 font-extrabold text-white"
                        >
                          大転生する（+{pendingGrand}）
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmGrand(false)}
                          className="flex-1 rounded-full bg-[var(--surface-alt)] px-4 py-2 font-bold"
                        >
                          やめておく
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingGrand <= 0}
                      onClick={() => setConfirmGrand(true)}
                      className="mt-3 w-full rounded-full bg-[#7c3aed] px-4 py-3 font-extrabold text-white disabled:opacity-40"
                    >
                      {pendingGrand > 0
                        ? `大転生して にじのかけら +${pendingGrand} を受け取る`
                        : `大転生には累計ほしのかけら ${GRAND_THRESHOLD}個が必要（あと ${Math.max(0, GRAND_THRESHOLD - state.totalShards)}個）`}
                    </button>
                  )}
                </div>

                <div className="rounded-2xl bg-[var(--surface)] p-4">
                  <h3 className="font-extrabold">
                    大転生アイテム（永続・大転生でも残る） {state.grandUpgrades.length}/{GRAND_UPGRADES.length}
                  </h3>
                  <ul className="mt-3 space-y-2">
                    {GRAND_UPGRADES.map((g) => {
                      const ownedIt = state.grandUpgrades.includes(g.id);
                      const afford = state.grandShards >= g.cost;
                      return (
                        <li
                          key={g.id}
                          className={`flex items-center gap-3 rounded-2xl border-2 p-3 ${
                            ownedIt
                              ? "border-[#7c3aed] bg-[var(--surface)]"
                              : "border-[var(--border)] bg-[var(--surface)]"
                          }`}
                        >
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7c3aed] text-[22px] leading-none">
                            <span aria-hidden="true">{g.emoji}</span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-extrabold">{g.name}</span>
                            <span className="block text-xs text-[var(--dim)]">{g.desc}</span>
                          </span>
                          {ownedIt ? (
                            <span className="shrink-0 text-sm font-extrabold text-[#7c3aed]">
                              適用中
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`大転生アイテム「${g.name}」を買う`}
                              disabled={!afford}
                              onClick={() => buyGrandUpgrade(g.id, g.cost)}
                              className="shrink-0 rounded-full bg-[#7c3aed] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-40"
                            >
                              🌈 {g.cost}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}

            {tab === "stats" && (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl bg-[var(--surface)] p-4">
                  <h2 className="text-lg font-extrabold">工房の記録</h2>
                  <dl className="mt-3 space-y-2 text-sm">
                    <StatRow label="累計で作ったおやつ" value={`${fmtInt(state.allTimeTreats)}個`} />
                    <StatRow label="この周回で作ったおやつ" value={`${fmtInt(state.runTreats)}個`} />
                    <StatRow label="総クリック数" value={`${fmtInt(state.totalClicks)}回`} />
                    <StatRow label="転生回数" value={`${state.rebirths}回`} />
                    <StatRow label="金の種をつかんだ回数" value={`${state.goldenTreats}回`} />
                    <StatRow label="累計ほしのかけら" value={`${state.totalShards}個（係数 ×${coeff.toFixed(2)}）`} />
                    <StatRow label="大転生回数" value={`${state.grandRebirths}回`} />
                    <StatRow label="累計にじのかけら" value={`${state.totalGrandShards}個（係数 ×${grandCoeff.toFixed(2)}）`} />
                    <StatRow label="全体の倍率（転生・大転生・強化込み）" value={`×${globalMult(state).toFixed(2)}`} />
                  </dl>
                </div>
                <div className="rounded-2xl bg-[var(--surface)] p-4">
                  <h3 className="font-extrabold">あそびかた</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-[var(--dim)]">
                    <li>ハムスターをタップするとおやつが増えます。</li>
                    <li>生産ラインを買うと、放置しても自動でおやつが増え続けます。買ったラインはハムスターの下の「工房のようす」に並んでいきます。</li>
                    <li>ラインを増やすと強化アイテムが解放され、生産が跳ね上がります。</li>
                    <li>たまに現れる金の種（✦）をタップすると、フィーバーか大入りボーナス！</li>
                    <li>おやつが貯まったら転生して、永続の生産係数を積み上げましょう。転生アイテムは全24種、上位ティアほど強力です。</li>
                    <li>累計ほしのかけらが100個以上になったら「大転生」ができます。かけらも転生アイテムも消えますが、新通貨「にじのかけら」（1個で永続+10%）と、大転生でも残る専用アイテムが手に入ります。</li>
                    <li>閉じている間も50%の効率で生産されます（最大8時間分）。</li>
                  </ul>
                </div>
                <div className="rounded-2xl border-2 border-red-300 bg-[var(--surface)] p-4">
                  <h3 className="font-extrabold text-red-700">データの完全リセット</h3>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    転生の記録も含め、すべてのデータを消して本当の最初から始めます。
                  </p>
                  {confirmWipe ? (
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={doWipe}
                        className="flex-1 rounded-full bg-red-600 px-4 py-2 font-extrabold text-white"
                      >
                        本当に消す
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmWipe(false)}
                        className="flex-1 rounded-full bg-[var(--surface-alt)] px-4 py-2 font-bold"
                      >
                        キャンセル
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(true)}
                      className="mt-2 rounded-full border-2 border-red-400 px-4 py-2 text-sm font-extrabold text-red-700"
                    >
                      すべてリセットする
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] pb-1.5 last:border-0">
      <dt className="text-[var(--dim)]">{label}</dt>
      <dd className="font-extrabold">{value}</dd>
    </div>
  );
}

function ProducerRow({
  def,
  state,
  buyQty,
  revealed,
  onBuy,
}: {
  def: ProducerDef;
  state: GameState;
  buyQty: BuyQty;
  revealed: boolean;
  onBuy: () => void;
}) {
  const count = state.producers[def.id] ?? 0;
  let qty =
    buyQty === "max" ? Math.max(1, maxAffordable(def, count, state.treats)) : buyQty;
  if (bulkCost(def, count, qty) > state.treats) {
    qty = Math.max(1, maxAffordable(def, count, state.treats));
  }
  const cost = bulkCost(def, count, qty);
  const afford = state.treats >= bulkCost(def, count, 1) && cost <= state.treats;
  const canBuySomething = state.treats >= producerCost(def, count);
  const each = def.baseCps * producerMult(state, def.id) * globalMult(state);

  if (!revealed) {
    return (
      <li className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface)] p-3 opacity-60">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface-alt)] text-2xl">
          <span aria-hidden="true">🥚</span>
        </span>
        <span className="flex-1">
          <span className="block font-extrabold">？？？</span>
          <span className="block text-xs text-[var(--dim)]">
            おやつを {fmtInt(def.baseCost)}個 くらい集めると姿が見えるかも
          </span>
        </span>
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        aria-label={`${def.name}を買う`}
        disabled={!canBuySomething}
        onClick={onBuy}
        className={`flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition-colors ${
          canBuySomething
            ? "border-[var(--border)] bg-[var(--surface)]"
            : "border-[var(--border)] bg-[var(--surface)] opacity-55"
        }`}
      >
        <span
          className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[26px] leading-none"
          style={{ backgroundColor: def.color }}
        >
          <span aria-hidden="true">{def.emoji}</span>
          {count > 0 && (
            <span className="absolute -right-1.5 -top-1.5 rounded-full bg-[var(--text)] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-[var(--bg)]">
              {count}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold leading-snug">{def.name}</span>
          <span className="block truncate text-xs text-[var(--dim)]">{def.desc}</span>
          <span className="block text-xs font-bold text-[var(--dim)]">
            1つあたり毎秒 {fmt(each)}個
            {count > 0 && <> ・ 合計 {fmt(each * count)}個/秒</>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span
            className={`block text-sm font-extrabold ${afford ? "text-[var(--accent-strong)]" : "text-[var(--dim)]"}`}
          >
            {fmtInt(cost)}個
          </span>
          {buyQty !== 1 && (
            <span className="block text-[10px] font-bold text-[var(--dim)]">×{qty}まとめ買い</span>
          )}
        </span>
      </button>
    </li>
  );
}

/**
 * お部屋シーン — the room diorama inside the click area, around the hamster:
 * dotted wallpaper and a sunny window for depth, a wood-chip floor, a soft
 * shadow and cushion under the hamster, and cage props (seed pile, water
 * bottle, treat basket, house, running wheel, sunflowers…). Decorations
 * unlock in stages as lifetime production grows, so the room visibly fills
 * up the further the workshop gets. Pure decoration: it only reads the
 * existing save state and is never clickable.
 */
function RoomScene({ state }: { state: GameState }) {
  // Stage 0..5 from lifetime treats: 100 / 5千 / 10万 / 100万 / 1億.
  const stage = [100, 5000, 100000, 1e6, 1e8].filter(
    (t) => state.allTimeTreats >= t,
  ).length;
  const wheelOwned = (state.producers.wheel ?? 0) > 0;
  const showWheel = wheelOwned || stage >= 2;
  const showField = (state.producers.field ?? 0) > 0 || stage >= 3;
  const roomName =
    [
      "ちいさなすみか",
      "おやつのある部屋",
      "にぎやか工房",
      "はむはむルーム",
      "おやつ御殿",
      "はむにぎり宮殿",
    ][stage] ?? "ちいさなすみか";

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 block">
      {/* Wallpaper with a dot pattern */}
      <span
        className="absolute inset-x-0 top-0 block h-[66%]"
        style={{
          backgroundColor: "#ffedcb",
          backgroundImage:
            "radial-gradient(rgba(217,111,50,0.18) 2.2px, transparent 2.8px)",
          backgroundSize: "22px 22px",
        }}
      />
      {/* Wood-chip floor */}
      <span
        className="absolute inset-x-0 bottom-0 block h-[34%]"
        style={{
          backgroundColor: "#eec27f",
          backgroundImage:
            "radial-gradient(rgba(160,82,45,0.35) 1.6px, transparent 2.2px), radial-gradient(rgba(255,250,240,0.55) 1.4px, transparent 2px)",
          backgroundSize: "15px 11px, 19px 13px",
        }}
      />
      {/* Baseboard between wall and floor */}
      <span className="absolute inset-x-0 top-[66%] block h-[6px] -translate-y-1/2 bg-[#fff7e6] shadow-sm" />

      {/* Window with sun and clouds */}
      <span
        className="absolute left-[5%] top-[5%] block h-[27%] w-[23%] overflow-hidden rounded-xl border-4 border-white shadow-md"
        style={{
          background:
            "linear-gradient(180deg,#aee1ff 0%,#dff4ff 70%,#fff6d8 100%)",
        }}
      >
        <span className="absolute left-[12%] top-[10%] block h-[26%] w-[26%] rounded-full bg-[#ffd83d] shadow" />
        <span className="absolute bottom-[16%] left-[8%] block h-[16%] w-[46%] rounded-full bg-white/90" />
        <span className="absolute bottom-[22%] right-[6%] block h-[13%] w-[34%] rounded-full bg-white/80" />
        <span className="absolute inset-y-0 left-1/2 block w-[3px] -translate-x-1/2 bg-white" />
        <span className="absolute inset-x-0 top-1/2 block h-[3px] -translate-y-1/2 bg-white" />
      </span>

      {/* Bunting garland across the top (stage 4+) */}
      {stage >= 4 && (
        <>
          <span className="absolute inset-x-2 top-0 block h-[2px] bg-[#b08d5a]/60" />
          <span className="absolute inset-x-3 top-[2px] flex justify-between">
            {["#e8862e", "#f5b921", "#7cb350", "#d96f32", "#f2a65a", "#e8862e", "#f5b921"].map(
              (c, i) => (
                <span
                  key={i}
                  className="block h-3.5 w-3 shadow-sm"
                  style={{
                    backgroundColor: c,
                    clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                    transform: `rotate(${i % 2 ? 5 : -5}deg)`,
                  }}
                />
              ),
            )}
          </span>
        </>
      )}

      {/* Room name plate */}
      <span
        className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/75 px-2.5 py-0.5 text-[10px] font-extrabold text-[#8a5a28] shadow-sm ${
          stage >= 4 ? "top-5" : "top-2"
        }`}
      >
        🏠 {roomName}
      </span>

      {/* Framed picture on the wall (stage 3+) */}
      {stage >= 3 && (
        <span className="absolute right-[6%] top-[6%] text-3xl drop-shadow">🖼️</span>
      )}

      {/* Drifting motes in the light */}
      <span className="mote absolute left-[38%] top-[16%] block h-1.5 w-1.5 rounded-full bg-white" />
      <span
        className="mote absolute left-[58%] top-[10%] block h-1 w-1 rounded-full bg-white"
        style={{ animationDelay: "1.4s" }}
      />
      <span
        className="mote absolute left-[70%] top-[24%] block h-1.5 w-1.5 rounded-full bg-white"
        style={{ animationDelay: "2.6s" }}
      />

      {/* Hanging water bottle (stage 1+) */}
      {stage >= 1 && (
        <span className="absolute left-[3.5%] top-[36%] flex w-[6%] flex-col items-center">
          <span className="block h-3 w-[3px] bg-[#b08d5a]" />
          <span
            className="block h-11 w-full rounded-b-full rounded-t-md shadow"
            style={{
              background: "linear-gradient(180deg,#cfeeff 0%,#7cc4ea 100%)",
            }}
          />
          <span className="block h-2 w-[3px] rotate-[30deg] bg-[#9aa3ab]" />
        </span>
      )}

      {/* Running wheel — appears with the wheel line, rocks when owned */}
      {showWheel && (
        <span
          className={`absolute bottom-[25%] right-[3%] text-5xl drop-shadow-md ${
            wheelOwned ? "wheel-rock" : ""
          }`}
        >
          🎡
        </span>
      )}

      {/* Little house (stage 2+) */}
      {stage >= 2 && (
        <span className="absolute bottom-[5%] left-[2%] text-5xl drop-shadow-md">🏠</span>
      )}

      {/* Sunflowers from the field line */}
      {showField && (
        <span className="absolute bottom-[5%] left-[19%] flex items-end">
          <span className="prop-sway text-4xl drop-shadow">🌻</span>
          <span
            className="prop-sway -ml-2 text-3xl drop-shadow"
            style={{ animationDelay: "0.9s" }}
          >
            🌻
          </span>
        </span>
      )}

      {/* Sunflower-seed pile — always there, grows with the stage */}
      <span
        className="absolute bottom-[3.5%] block rounded-t-full shadow-inner"
        style={{
          right: "19%",
          width: `${13 + stage * 2.5}%`,
          height: `${6 + stage * 1.2}%`,
          backgroundColor: "#d9a441",
          backgroundImage:
            "radial-gradient(rgba(90,50,10,0.55) 1.6px, transparent 2.2px), radial-gradient(rgba(255,240,200,0.6) 1.3px, transparent 1.9px)",
          backgroundSize: "11px 8px, 13px 9px",
        }}
      />

      {/* Treat basket (stage 1+) */}
      {stage >= 1 && (
        <span className="absolute bottom-[5%] right-[2%] text-4xl drop-shadow-md">🧺</span>
      )}

      {/* Soft shadow + cushion the hamster sits on */}
      <span className="absolute bottom-[3%] left-1/2 block h-[7%] w-[48%] -translate-x-1/2 rounded-full bg-black/25 blur-[6px]" />
      <span
        className="absolute bottom-[5%] left-1/2 block h-[10%] w-[60%] -translate-x-1/2 rounded-full shadow-md"
        style={{
          background:
            "radial-gradient(ellipse at center, #fff6ec 0%, #ffd9b8 55%, #f7b98a 100%)",
        }}
      />
      <span className="absolute bottom-[6%] left-1/2 block h-[8%] w-[52%] -translate-x-1/2 rounded-full border-2 border-dashed border-[#d96f32]/30" />
    </span>
  );
}

/**
 * 工房のようす — a little diorama of the workshop. Every owned producer type
 * shows up as a row of bobbing icon chips (up to 8, then a +N overflow chip),
 * so buying production lines visibly fills the workshop.
 */
function WorkshopScene({ state }: { state: GameState }) {
  const ownedDefs = PRODUCERS.filter((p) => (state.producers[p.id] ?? 0) > 0);
  const totalOwned = ownedDefs.reduce((sum, p) => sum + (state.producers[p.id] ?? 0), 0);
  return (
    <div className="mt-5 rounded-3xl border-2 border-[var(--border)] bg-[var(--surface)] p-3 text-left">
      <div className="flex items-baseline justify-between gap-2 px-1">
        <h2 className="text-sm font-extrabold">🏠 工房のようす</h2>
        <span className="text-xs font-bold text-[var(--dim)]">
          {totalOwned > 0 ? `仲間・設備 ${totalOwned}件` : ""}
        </span>
      </div>
      {ownedDefs.length === 0 ? (
        <p className="mt-2 rounded-2xl bg-[var(--surface-alt)] px-3 py-3 text-xs leading-relaxed text-[var(--dim)]">
          まだ何もありません。生産ラインを買うと、ここに仲間や設備が並んでにぎやかになっていきます。
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2 rounded-2xl bg-[var(--surface-alt)] px-3 pb-2 pt-3">
          {ownedDefs.map((def) => {
            const n = state.producers[def.id] ?? 0;
            const shown = Math.min(n, 8);
            return (
              <div key={def.id} className="flex flex-col items-center">
                <div className="flex -space-x-1.5">
                  {Array.from({ length: shown }, (_, i) => (
                    <span
                      key={i}
                      aria-hidden="true"
                      className="chip-bob flex h-8 w-8 items-center justify-center rounded-full border-2 border-[var(--surface)] text-base shadow-sm"
                      style={{ backgroundColor: def.color, animationDelay: `${(i % 5) * 0.28}s` }}
                    >
                      {def.emoji}
                    </span>
                  ))}
                  {n > shown && (
                    <span className="flex h-8 min-w-8 items-center justify-center rounded-full border-2 border-[var(--surface)] bg-[var(--text)] px-1 text-[10px] font-extrabold text-[var(--bg)]">
                      +{n - shown}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 max-w-24 truncate text-[10px] font-bold text-[var(--dim)]">
                  {def.name} ×{n}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
