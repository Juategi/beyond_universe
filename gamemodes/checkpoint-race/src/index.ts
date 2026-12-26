import {
  CORE,
  component,
  defineGameMode,
  defineSystem,
  ui,
  z,
  type EntityId,
  type MatchResult,
  type PlayerControlledData,
  type SpawnPointData,
  type TransformData,
  type UiNode,
  type Vec3,
} from "@universe/plugin-sdk";
import {
  formatTime,
  newRace,
  sortCheckpoints,
  step,
  type Checkpoint,
  type RaceRules,
  type RaceState,
} from "./race.js";

export const CHECKPOINT = "checkpoint-race:Checkpoint";

const CheckpointComponent = component(
  z.object({
    order: z
      .number()
      .int()
      .min(0)
      .max(999)
      .default(0)
      .meta({ title: "Orden", description: "Los anillos se pasan de menor a mayor; el último es la meta" }),
    radius: z
      .number()
      .min(0.5)
      .max(20)
      .default(2.5)
      .meta({ title: "Radio (m)", description: "Distancia al centro a la que cuenta como pasado" }),
  }),
);
type CheckpointData = z.infer<typeof CheckpointComponent.schema>;

const rulesSchema = z.object({
  laps: z.number().int().min(1).max(10).default(1).meta({ title: "Vueltas" }),
  countdown: z.number().min(0).max(10).default(3).meta({ title: "Cuenta atrás (s)" }),
  timeLimit: z
    .number()
    .min(0)
    .max(3600)
    .default(0)
    .meta({ title: "Tiempo límite (s)", description: "0 = sin límite" }),
});

let rules: RaceRules = { laps: 1, countdown: 3, timeLimit: 0 };
let goTick = 0;
const races = new Map<string, RaceState>();
/** Marcador flotante sobre el siguiente anillo (entidad del Game Mode, no se guarda). */
let beacon: EntityId | null = null;
let beaconTarget: number | null = null;

const seconds = (ticks: number, fixedDt: number) => ticks * fixedDt;

const race = defineSystem({
  name: "race",
  queries: {
    checkpoints: [CHECKPOINT, CORE.Transform],
    players: [CORE.PlayerControlled, CORE.Transform],
    spawns: [CORE.SpawnPoint, CORE.Transform],
  },
  onTick(ctx, { checkpoints, players, spawns }) {
    const ordered = sortCheckpoints(
      checkpoints.map((e): Checkpoint => ({
        id: e.id,
        order: e.get<CheckpointData>(CHECKPOINT)!.order,
        radius: e.get<CheckpointData>(CHECKPOINT)!.radius,
        position: e.get<TransformData>(CORE.Transform)!.position,
      })),
    );
    if (ordered.length === 0) {
      ctx.ui.setHud(ui.text("Este mundo no tiene anillos de control: añádelos en EDITAR", "muted"));
      return;
    }
    const spawn = spawns.find((s) => s.get<SpawnPointData>(CORE.SpawnPoint)!.tag === "default") ?? spawns[0];
    const spawnPos = spawn?.get<TransformData>(CORE.Transform)!.position;

    let shown: RaceState | undefined;
    for (const p of players) {
      const id = p.get<PlayerControlledData>(CORE.PlayerControlled)!.playerId;
      const t = p.get<TransformData>(CORE.Transform)!;
      const before = races.get(id) ?? newRace(goTick);
      // Durante la cuenta atrás, el jugador espera en la salida.
      if (
        before.phase === "countdown" &&
        ctx.tick < goTick &&
        spawnPos &&
        distance(t.position, spawnPos) > 0.3
      )
        ctx.world.set(p.id, CORE.Transform, { ...t, position: [...spawnPos] });
      const after = step(before, t.position, ordered, rules, ctx.tick, ctx.fixedDt);
      races.set(id, after);
      if (id === "local") shown = after;
      else ctx.ui.setHud(hud(after, ordered.length, ctx.tick, ctx.fixedDt), id);
    }
    if (!shown) return;

    updateBeacon(ctx, shown.phase === "racing" ? ordered[shown.next] : undefined);
    ctx.ui.setHud(hud(shown, ordered.length, ctx.tick, ctx.fixedDt));
  },
});

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function updateBeacon(ctx: Parameters<typeof race.onTick>[0], target: Checkpoint | undefined): void {
  if (!target) {
    if (beacon !== null) ctx.world.destroy(beacon);
    beacon = beaconTarget = null;
    return;
  }
  if (beaconTarget === target.id) return;
  const position: Vec3 = [target.position[0], target.position[1] + target.radius + 1.2, target.position[2]];
  if (beacon === null) {
    beacon = ctx.world.create({
      [CORE.Name]: { value: "Siguiente anillo" },
      [CORE.Transform]: { position },
      [CORE.Renderable]: { shape: { kind: "sphere", diameter: 0.7 }, material: { color: "#7cf3d0" } },
    });
  } else ctx.world.set(beacon, CORE.Transform, { position });
  beaconTarget = target.id;
}

function hud(state: RaceState, count: number, tick: number, fixedDt: number): UiNode {
  if (state.phase === "countdown") {
    const left = Math.ceil(seconds(state.startTick - tick, fixedDt));
    return ui.column(ui.text(left > 0 ? String(left) : "¡YA!", "title"), ui.text("Prepárate", "muted"));
  }
  const done = state.phase === "finished";
  const parts: UiNode[] = [ui.text(done ? "Meta" : `Anillo ${state.next + 1}/${count}`, "accent")];
  if (rules.laps > 1 && !done) parts.push(ui.text(`Vuelta ${state.lap + 1}/${rules.laps}`));
  parts.push(ui.timer(state.startTick, state.finishTick));
  if (rules.timeLimit > 0) parts.push(ui.text(`límite ${formatTime(rules.timeLimit)}`, "muted"));
  if (seconds(tick - state.startTick, fixedDt) < 1 && state.phase === "racing")
    parts.unshift(ui.text("¡YA!", "big"));
  return ui.row(...parts);
}

export default defineGameMode({
  components: { Checkpoint: CheckpointComponent },
  rules: rulesSchema,
  prefabs: {
    checkpoint: {
      label: "Anillo de control",
      description: "Punto de paso de la carrera. Ajusta su orden en el inspector.",
      components: {
        // De pie (girado 90° en X): se atraviesa avanzando en Z.
        [CORE.Transform]: { position: [0, 2.5, 0], rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] },
        [CORE.Renderable]: {
          shape: { kind: "torus", diameter: 5, thickness: 0.3 },
          material: { color: "#f3d27c" },
        },
        [CHECKPOINT]: { order: 0, radius: 2.5 },
      },
    },
  },
  systems: [race],
  onStart(ctx, r) {
    rules = r;
    goTick = ctx.tick + Math.round(r.countdown / ctx.fixedDt);
    races.clear();
  },
  onPlayerLeave(_ctx, player) {
    races.delete(player.id);
  },
  checkVictory(ctx): MatchResult | null {
    const finished = [...races.entries()]
      .filter(([, s]) => s.phase === "finished")
      .sort(([, a], [, b]) => a.finishTick! - b.finishTick!);
    const first = finished[0];
    if (first) {
      const [id, state] = first;
      return {
        winners: [id],
        reason: "Meta alcanzada",
        time: seconds(state.finishTick! - state.startTick, ctx.fixedDt),
        details: state.splits.map((t, i) => ({
          label: `Anillo ${i + 1}`,
          value: formatTime(seconds(t - state.startTick, ctx.fixedDt)),
        })),
      };
    }
    const states = [...races.values()];
    if (states.length > 0 && states.every((s) => s.phase === "timeout"))
      return { winners: [], reason: "Tiempo agotado", time: rules.timeLimit };
    return null;
  },
  onEnd(ctx) {
    updateBeacon(ctx, undefined);
  },
});
