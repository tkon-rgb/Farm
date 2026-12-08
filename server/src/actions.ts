// Actions for はむにぎり工房 — a hamster clicker / idle game.
//
// The whole game state lives client-side as a JSON blob; the server persists
// it in a single-row `game_save` table and, on load, computes offline
// earnings from the elapsed time since the last save (50% efficiency,
// capped at 8 hours — matching the constants in client/src/game.ts).

import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { eq } from "drizzle-orm";
import * as schema from "./schema";

const OFFLINE_RATE = 0.5;
const OFFLINE_CAP_SECONDS = 8 * 3600;

const stateShape = z.object({
  hasSave: z.boolean(),
  state: z.string().nullable(),
  offlineSeconds: z.number(),
  offlineGain: z.number(),
  offlineRate: z.number(),
});

export const Actions = {
  loadGame: defineAction({
    description:
      "Loads the saved clicker-game state, plus offline earnings accrued since the last save.",
    request: z.object({}),
    response: stateShape,
    async handler(ctx): Promise<z.infer<typeof stateShape>> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.gameSave)
        .where(eq(schema.gameSave.id, 1))
        .limit(1);
      const row = rows[0];
      if (!row) {
        return {
          hasSave: false,
          state: null,
          offlineSeconds: 0,
          offlineGain: 0,
          offlineRate: OFFLINE_RATE,
        };
      }
      let offlineGain = 0;
      let offlineSeconds = 0;
      let rate = OFFLINE_RATE;
      let capSeconds = OFFLINE_CAP_SECONDS;
      try {
        const parsed = JSON.parse(row.state) as {
          cps?: unknown;
          prestigeUpgrades?: unknown;
          grandUpgrades?: unknown;
        };
        const cps = typeof parsed.cps === "number" ? parsed.cps : 0;
        if (
          Array.isArray(parsed.prestigeUpgrades) &&
          parsed.prestigeUpgrades.includes("p_offline")
        ) {
          rate = 1;
        }
        // 大転生アイテム「夢渡りの毛布」: 100% efficiency and a 16h cap.
        if (
          Array.isArray(parsed.grandUpgrades) &&
          parsed.grandUpgrades.includes("g_dream")
        ) {
          rate = 1;
          capSeconds = 16 * 3600;
        }
        const elapsed = Math.max(
          0,
          Math.floor((Date.now() - row.updatedAt.getTime()) / 1000),
        );
        offlineSeconds = Math.min(elapsed, capSeconds);
        offlineGain = Math.floor(cps * offlineSeconds * rate);
      } catch {
        offlineGain = 0;
        offlineSeconds = 0;
      }
      return {
        hasSave: true,
        state: row.state,
        offlineSeconds,
        offlineGain,
        offlineRate: rate,
      };
    },
  }),

  saveGame: defineAction({
    description: "Persists the clicker-game state blob.",
    request: z.object({ state: z.string().min(2).max(200000) }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.gameSave)
        .values({ id: 1, state: args.state, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.gameSave.id,
          set: { state: args.state, updatedAt: new Date() },
        });
      return { ok: true as const };
    },
  }),

  wipeSave: defineAction({
    description: "Deletes the saved game entirely (full reset, including prestige).",
    request: z.object({}),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.gameSave).where(eq(schema.gameSave.id, 1));
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),
} satisfies ActionsModule;
