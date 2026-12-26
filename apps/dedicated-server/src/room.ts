import { Room, type Client } from "@colyseus/core";
import { CharacterController, PlayerInputs, Renderable, Transform } from "@universe/engine";
import { loadHavokForNode } from "@universe/engine/node";
import { actionSchema, adminSchema, inputSchema, steamId64, type ServerConfig } from "@universe/protocol";
import { z } from "zod";
import type { Storage } from "./storage.js";
import { catalog, seed, simulation } from "./game.js";

type Player = {
  steam: string | null;
  id: string;
  entity: number;
  seq: number;
  last: number;
  known: Map<number, string>;
};

export async function makeRoom(cfg: ServerConfig, storage: Storage, dir?: string) {
  const saved = await storage.worlds.load(cfg.world);
  const doc = saved ?? (await seed(cfg));
  const content = await catalog(cfg, doc, dir);
  if (saved) storage.backup(cfg.backups.keep);
  const havok = loadHavokForNode();
  const players = new Map<Client, Player>();
  const broadcast = (plugin: string, message: string) => {
    for (const client of players.keys()) client.send("broadcast", { plugin, message });
  };
  let game = await simulation(cfg, doc, content, havok, broadcast);
  let counter = 0,
    elapsed = 0,
    closing = false;
  let resetting: Promise<void> | undefined;
  const save = (backup = false) =>
    storage.save(
      game.runtime.save(),
      backup ? "Copia de seguridad" : "Guardado",
      backup ? cfg.backups.keep : undefined,
    );
  function restart() {
    if (!resetting)
      resetting = simulation(cfg, game.runtime.save(), content, havok, broadcast)
        .then((next) => {
          game.dispose();
          game = next;
          for (const p of players.values()) {
            p.entity = next.runtime.spawnPlayer(p.id);
            p.known.clear();
          }
        })
        .finally(() => {
          resetting = undefined;
        });
    return resetting;
  }
  async function command(line: string) {
    const [op, arg] = line.trim().split(/\s+/);
    const action = adminSchema.parse(op);
    if (action === "players")
      return (
        [...players.values()].map((p) => p.id + " " + (p.steam ?? "invitado")).join("\n") || "Sala vacía"
      );
    if (action === "backup" || action === "save") await save(action === "backup");
    else if (action === "restart") await restart();
    else {
      if (action !== "kick") storage.ban(steamId64.parse(arg), action === "ban");
      if (action !== "unban")
        for (const [client, p] of players) if (p.steam === arg || p.id === arg) client.leave(4001);
    }
    return "Hecho";
  }

  function snapshot() {
    const { runtime, host } = game;
    const w = runtime.world;
    const objects = w.query(Transform, Renderable).map((id) => {
      const visual = w.require(id, Renderable);
      return { id, visual, key: JSON.stringify(visual), transform: w.require(id, Transform) };
    });
    const live = new Set(objects.map((o) => o.id));
    for (const [client, p] of players) {
      const changes = [];
      for (const o of objects)
        if (p.known.get(o.id) !== o.key) {
          changes.push({ id: o.id, visual: o.visual });
          p.known.set(o.id, o.key);
        }
      for (const id of p.known.keys()) if (!live.has(id)) p.known.delete(id);
      client.send("state", {
        tick: runtime.scheduler.tickCount,
        ack: p.seq,
        me: p.entity,
        player: p.id,
        online: players.size,
        settings: runtime.meta.settings,
        speeds: w.get(p.entity, CharacterController),
        changes,
        poses: objects.map(({ id, transform }) => ({ id, ...transform })),
        ui: host.ui(p.id),
        match: host.match,
        admin: !!p.steam && cfg.admins.includes(p.steam),
      });
    }
  }

  class WorldRoom extends Room {
    override onCreate() {
      this.autoDispose = false;
      this.maxClients = cfg.maxPlayers;
      this.maxMessagesPerSecond = 100;
      this.seatReservationTimeout = 6;
      this.onMessage("input", (c, raw: unknown) => {
        const p = players.get(c),
          data = inputSchema.safeParse(raw);
        if (!p || !data.success || data.data.seq <= p.seq) return;
        const { seq, ...input } = data.data;
        p.last = performance.now();
        p.seq = seq;
        game.runtime.world.getResource(PlayerInputs)!.set(p.id, input);
      });
      this.onMessage("action", (c, raw: unknown) => {
        const p = players.get(c),
          data = actionSchema.safeParse(raw);
        if (p && data.success) game.host.uiAction(data.data.plugin, data.data.action, p.id);
      });
      this.onMessage("admin", (c, raw: unknown) => {
        const id = players.get(c)?.steam;
        if (!id || !cfg.admins.includes(id) || typeof raw !== "string" || raw.length > 100) return;
        void command(raw).then(
          (msg) => c.send("notice", msg),
          () => c.send("notice", "No se pudo ejecutar el comando."),
        );
      });
      this.setSimulationInterval((dt) => {
        if (!players.size || resetting) return;
        const { runtime } = game;
        for (const p of players.values())
          if (performance.now() - p.last > 350) runtime.world.getResource(PlayerInputs)!.delete(p.id);
        const ticks = runtime.scheduler.frame(dt / 1000);
        elapsed += dt;
        if (ticks && elapsed >= 1000 / cfg.tickRate) {
          elapsed %= 1000 / cfg.tickRate;
          snapshot();
        }
      }, 1000 / 60);
      this.clock.setInterval(() => {
        void save(true).catch(() => console.error("Falló la copia de seguridad."));
      }, cfg.backups.everyMinutes * 60000);
    }
    override onJoin(client: Client, options: unknown) {
      const { steam } = z.object({ steam: steamId64.nullable() }).parse(options);
      if (steam && (storage.banned(steam) || [...players.values()].some((p) => p.steam === steam)))
        throw new Error("Cuenta bloqueada o ya conectada.");
      const id = "P" + ++counter;
      players.set(client, {
        id,
        steam,
        entity: game.runtime.spawnPlayer(id),
        last: 0,
        seq: 0,
        known: new Map(),
      });
    }
    override onLeave(client: Client) {
      const p = players.get(client);
      if (!p) return;
      players.delete(client);
      game.runtime.world.destroy(p.entity);
      game.runtime.world.getResource(PlayerInputs)!.delete(p.id);
      if (!closing && !players.size && cfg.gameMode !== "free")
        void restart().catch(() => console.error("No se pudo reiniciar la partida."));
    }
  }
  return {
    WorldRoom: WorldRoom as new () => Room,
    content,
    command,
    online: () => players.size,
    stop() {
      closing = true;
    },
    async close() {
      try {
        await resetting;
        await save();
      } finally {
        game.dispose();
      }
    },
  };
}
