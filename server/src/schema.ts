// Drizzle schema for this space.
//
// One table: `game_save`, a single-row table (id = 1) holding the player's
// whole clicker-game state as a JSON blob plus the server timestamp of the
// last save, which the load action uses to compute offline earnings.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const gameSave = sqliteTable("game_save", {
  id: integer("id").primaryKey(),
  state: text("state").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
