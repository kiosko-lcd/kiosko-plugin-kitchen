/**
 * The kitchen: every AI agent session is a cook of a restaurant's brigade,
 * in pixel art, seen from the side. What a session does is what its cook
 * does (chopping, sautéing, whisking, resting on a crate by the back door,
 * a pan smoking), and what needs you comes to the pass, where you are the
 * head chef: its plate under the heat lamps, the bell rung, its order on
 * the rail with the time it has waited, the longest first. A finished turn
 * is plated; with a pull request a waiter takes it out to the dining room.
 */
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { definePlugin, defineInterlude, defineSource, defineWidget, matchFilter, t, type AnimationPlan, type Box, type Formatters, type Localized, type PluralForms, type Theme } from '@kiosko/sdk';
import * as kit from '@loksly/lcd-canvas-kit';
import { typeOf } from './agents.ts';
import { artReady, PEOPLE, preloadArt, useArtCanvas } from './art.ts';
import { layoutBrigade, type Brigade, type Pose } from './brigade.ts';
import { useCanvas } from './canvas.ts';
import { DEMO_WEATHER, demoSessions, demoTally } from './demo.ts';
import { DEFAULT_JUNIOR, DEFAULT_SENIOR, patternsOf } from './rank.ts';
import { hitRects, isWide, needsOf, paintedWhole, paintScene, type ChefState, type LabelMode, type Leaver, type Motion, type SceneInput, type Summary } from './scene.ts';
import { asTally, lightingOf, mealOf, tallyNext, type Meal, type Tally } from './service.ts';
import { CALLS, filterProjects, SESSIONS, sessionsOf, WEATHER, zombieMsOf, type SessionView } from './types.ts';
import { VERSION } from './version.ts';
import { CLEAR, skyOf } from './weather.ts';

const MIN = 60_000;
const L = (en: string, es: string, de: string, hant: string, hans: string): Localized => ({ en, es, de, 'zh-Hant': hant, 'zh-Hans': hans });

// ---------- Options ----------

const kitchenOptions = t.object({
  labels: t.enum(['agent', 'state', 'none'] as const, {
    label: L('Labels', 'Etiquetas', 'Etiketten', '標籤', '标签'),
    help: L(
      'The project over each cook, and under it the agent or what it is doing. Whoever is at the pass always says what they want and for how long.',
      'El proyecto sobre cada cocinero y, debajo, el agente o lo que está haciendo. Quien está en el pase siempre dice qué quiere y desde hace cuánto.',
      'Das Projekt über jedem Koch und darunter der Agent oder was er gerade tut. Wer am Pass steht, sagt immer, was er will und seit wann.',
      '每位廚師頭上顯示專案，下方是代理或正在做的事。站在出餐口的人一定會顯示要什麼、等了多久。',
      '每位厨师头上显示项目，下方是智能体或正在做的事。站在出餐口的人一定会显示要什么、等了多久。',
    ),
    labels: {
      agent: L('Project and agent', 'Proyecto y agente', 'Projekt und Agent', '專案與代理', '项目与智能体'),
      state: L('Project and what it is doing', 'Proyecto y qué hace', 'Projekt und was er tut', '專案與正在做的事', '项目与正在做的事'),
      none: L('None (privacy)', 'Ninguna (privacidad)', 'Keine (Privatsphäre)', '不顯示（隱私）', '不显示（隐私）'),
    },
  }),
  you: t.string({
    placeholder: 'Chef',
    maxLength: 24,
    label: L('Your name at the pass', 'Tu nombre en el pase', 'Dein Name am Pass', '你在出餐口的名牌', '你在出餐口的名牌'),
    help: L('Empty: "Chef".', 'Vacío: «Chef».', 'Leer: „Chef“.', '留空：「主廚」。', '留空：“主厨”。'),
  }),
  service: t.enum(['clock', 'lunch', 'dinner', 'closed'] as const, {
    label: L('Dining room', 'Comedor', 'Speisesaal', '餐廳', '餐厅'),
    help: L(
      'By the clock: breakfast and lunch by day, dinner by lamplight from half past seven, closed from midnight. Or always the same.',
      'Según la hora: desayunos y comidas de día, cenas con las lámparas desde las siete y media, cerrado desde medianoche. O siempre el mismo.',
      'Nach der Uhr: Frühstück und Mittag bei Tag, Abendessen bei Lampenlicht ab halb acht, ab Mitternacht geschlossen. Oder immer gleich.',
      '依時間：白天是早餐與午餐，七點半起點燈供應晚餐，午夜後打烊。或固定同一種。',
      '按时间：白天是早餐和午餐，七点半起点灯供应晚餐，午夜后打烊。或固定同一种。',
    ),
    labels: {
      clock: L('By the clock', 'Según la hora', 'Nach der Uhr', '依時間', '按时间'),
      lunch: L('Always lunch', 'Siempre comidas', 'Immer Mittag', '永遠是午餐', '永远是午餐'),
      dinner: L('Always dinner', 'Siempre cenas', 'Immer Abendessen', '永遠是晚餐', '永远是晚餐'),
      closed: L('Always the night shift', 'Siempre turno de noche', 'Immer Nachtschicht', '永遠是夜班', '永远是夜班'),
    },
  }),
  showApprentices: t.boolean({
    default: true,
    label: L('Subagents as apprentices', 'Subagentes como pinches', 'Subagenten als Lehrlinge', '子代理當學徒', '子智能体当学徒'),
    help: L(
      'Smaller cooks by a session while its subagents work (two at most, then "+N"). Only if the sessions say how many they have.',
      'Cocineros más pequeños junto a una sesión mientras trabajan sus subagentes (dos como mucho, luego «+N»). Solo si las sesiones dicen cuántos tienen.',
      'Kleinere Köche neben einer Sitzung, solange ihre Subagenten arbeiten (höchstens zwei, dann „+N“). Nur wenn die Sitzungen sagen, wie viele sie haben.',
      '工作階段的子代理工作時，旁邊會出現較小的廚師（最多兩位，其餘顯示「+N」）。僅限工作階段有提供數量時。',
      '会话的子智能体工作时，旁边会出现较小的厨师（最多两位，其余显示“+N”）。仅限会话提供了数量时。',
    ),
  }),
  showDishes: t.boolean({
    default: true,
    label: L('Dirty plates and done orders', 'Platos sucios y comandas hechas', 'Schmutzige Teller und erledigte Bons', '髒盤子與完成的單', '脏盘子与完成的单'),
    help: L(
      'A pile of plates by the sink for what the sessions cost (one for every 2 US dollars, at API prices) and orders on the spike for their tokens (one for every half a million).',
      'Una pila de platos junto al fregadero por lo que cuestan las sesiones (uno por cada 2 dólares, a precio de API) y comandas en el pincho por sus tokens (una por cada medio millón).',
      'Ein Tellerstapel an der Spüle für die Kosten der Sitzungen (einer je 2 US-Dollar, zu API-Preisen) und Bons auf dem Spieß für ihre Tokens (einer je halbe Million).',
      '水槽邊的盤子代表工作階段的花費（依 API 價格每 2 美元一個），單據插上的單代表 token（每五十萬一張）。',
      '水槽边的盘子代表会话的花费（按 API 价格每 2 美元一个），单据插上的单代表 token（每五十万一张）。',
    ),
  }),
  showWeather: t.boolean({
    default: true,
    label: L('Weather in the window', 'El tiempo en la ventana', 'Wetter im Fenster', '窗外天氣', '窗外天气'),
    help: L(
      'Clouds, rain and snow in the dining room’s street window, from the Weather plugin (if it is installed).',
      'Nubes, lluvia y nieve en la ventana del comedor, del plugin Tiempo (si está instalado).',
      'Wolken, Regen und Schnee im Straßenfenster des Speisesaals, vom Wetter-Plugin (falls installiert).',
      '餐廳臨街窗戶裡的雲、雨、雪，取自「天氣」外掛（若已安裝）。',
      '餐厅临街窗户里的云、雨、雪，取自“天气”插件（若已安装）。',
    ),
  }),
  showCalls: t.boolean({
    default: true,
    label: L('You on the phone', 'Tú al teléfono', 'Du am Telefon', '你在講電話', '你在打电话'),
    help: L(
      'The head chef on the phone while you are in a call, from the Calls plugin (if it is installed).',
      'El chef al teléfono mientras estás en una llamada, del plugin Llamadas (si está instalado).',
      'Der Chef am Telefon, solange du in einem Anruf bist, vom Anrufe-Plugin (falls installiert).',
      '你通話時，主廚會拿起電話，取自「通話」外掛（若已安裝）。',
      '你通话时，主厨会拿起电话，取自“通话”插件（若已安装）。',
    ),
  }),
  projects: t.filter({
    label: L('Projects', 'Proyectos', 'Projekte', '專案', '项目'),
    help: L(
      'Which sessions come to the kitchen. Empty: all. Project, repository or folder names or patterns, comma-separated: * matches anything, a leading ! leaves out (web-app, acme-*, !scratch).',
      'Qué sesiones vienen a la cocina. Vacío: todas. Nombres o patrones de proyecto, repositorio o carpeta, separados por comas: * vale por cualquier cosa y un ! delante excluye (web-app, acme-*, !pruebas).',
      'Welche Sitzungen in die Küche kommen. Leer: alle. Namen oder Muster von Projekten, Repositorys oder Ordnern, durch Kommas getrennt: * passt auf alles, ein ! davor schließt aus (web-app, acme-*, !test).',
      '哪些工作階段會進廚房。留空：全部。填入專案、儲存庫或資料夾的名稱或模式，以逗號分隔：* 代表任意字元，開頭加 ! 則排除（web-app, acme-*, !scratch）。',
      '哪些会话会进厨房。留空：全部。填写项目、仓库或文件夹的名称或模式，用逗号分隔：* 匹配任意内容，开头加 ! 表示排除（web-app, acme-*, !scratch）。',
    ),
  }),
  agents: t.filter({
    label: L('Kinds of agent', 'Tipos de agente', 'Agentenarten', '代理類型', '智能体类型'),
    help: L(
      'Which kinds of agent come to the kitchen, by the agents plugin’s id: claude, codex, gemini, agy, qwen, kimi, opencode… Empty: all; a leading ! leaves out (!gemini).',
      'Qué tipos de agente vienen a la cocina, por el identificador del plugin de agentes: claude, codex, gemini, agy, qwen, kimi, opencode… Vacío: todos; un ! delante excluye (!gemini).',
      'Welche Agentenarten in die Küche kommen, nach der ID des Agenten-Plugins: claude, codex, gemini, agy, qwen, kimi, opencode… Leer: alle; ein ! davor schließt aus (!gemini).',
      '哪些代理類型會進廚房，依代理外掛的 ID：claude、codex、gemini、agy、qwen、kimi、opencode……留空：全部；開頭加 ! 則排除（!gemini）。',
      '哪些智能体类型会进厨房，按智能体插件的 ID：claude、codex、gemini、agy、qwen、kimi、opencode……留空：全部；开头加 ! 表示排除（!gemini）。',
    ),
  }),
  senior: t.string({
    default: DEFAULT_SENIOR,
    label: L('Tall toque: models', 'Gorro alto: modelos', 'Hohe Kochmütze: Modelle', '高帽：模型', '高帽：模型'),
    help: L(
      'Models whose cooks wear the tall pleated toque of an executive chef: words of the model’s name, or patterns with *. Comma-separated.',
      'Modelos cuyos cocineros llevan el gorro alto plisado de chef ejecutivo: palabras del nombre del modelo, o patrones con *. Separados por comas.',
      'Modelle, deren Köche die hohe Faltenmütze eines Küchenchefs tragen: Wörter des Modellnamens oder Muster mit *. Durch Kommas getrennt.',
      '戴行政主廚高摺帽的模型：模型名稱中的字詞，或含 * 的模式，以逗號分隔。',
      '戴行政主厨高褶帽的模型：模型名称中的词，或含 * 的模式，用逗号分隔。',
    ),
  }),
  junior: t.string({
    default: DEFAULT_JUNIOR,
    label: L('Low cap: models', 'Gorro bajo: modelos', 'Flache Mütze: Modelle', '矮帽：模型', '矮帽：模型'),
    help: L(
      'Models whose cooks wear a low cap. The rest wear a cook’s toque.',
      'Modelos cuyos cocineros llevan un gorro bajo. Los demás, un gorro de cocinero.',
      'Modelle, deren Köche eine flache Mütze tragen. Die übrigen tragen eine Kochmütze.',
      '戴矮帽的模型。其餘戴一般廚師帽。',
      '戴矮帽的模型。其余戴普通厨师帽。',
    ),
  }),
});

type KitchenOptions = {
  labels: LabelMode;
  you: string;
  service: 'clock' | 'lunch' | 'dinner' | 'closed';
  showApprentices: boolean;
  showDishes: boolean;
  showWeather: boolean;
  showCalls: boolean;
  projects: string[];
  agents: string[];
  senior: string;
  junior: string;
};

// ---------- What a frame is made of ----------

/** The sessions the kitchen shows: filtered by project and kind of agent. */
export function kitchenSessions(sources: Record<string, unknown>, o: Pick<KitchenOptions, 'projects' | 'agents'>): SessionView[] {
  const byProject = filterProjects(sessionsOf(sources), o.projects ?? []);
  const kinds = o.agents ?? [];
  return kinds.length ? byProject.filter((s) => matchFilter([typeOf(s.provider)], kinds)) : byProject;
}

export function brigadeFor(sources: Record<string, unknown>, o: KitchenOptions, now: number): Brigade {
  return layoutBrigade(kitchenSessions(sources, o), {
    now,
    zombieMs: zombieMsOf(sources),
    people: PEOPLE,
    ranks: { senior: patternsOf(o.senior ?? DEFAULT_SENIOR), junior: patternsOf(o.junior ?? DEFAULT_JUNIOR) },
    apprentices: o.showApprentices !== false,
  });
}

export function mealFor(o: Pick<KitchenOptions, 'service'>, now: number): Meal {
  switch (o.service) {
    case 'lunch':
      return 'lunch';
    case 'dinner':
      return 'dinner';
    case 'closed':
      return 'closed';
    default:
      return mealOf(now);
  }
}

function chefOf(sources: Record<string, unknown>, o: KitchenOptions): ChefState {
  const c = sources[CALLS] as { active?: unknown } | undefined;
  return o.showCalls !== false && c && c.active === true ? 'phone' : 'calm';
}

/** Cooks that finished with a pull request in the last two minutes: their plate goes out. */
function oidoOf(b: Brigade, now: number): string[] {
  return b.cooks.filter((c) => c.activity === 'plated' && c.session.pr && now - c.session.since < 2 * MIN).map((c) => c.id);
}

interface FrameContext {
  options: unknown;
  sources: Record<string, unknown>;
  now: number;
  theme: Theme;
  kit: typeof kit;
  t: (x: Localized) => string;
  plural: (n: number, f: Record<string, PluralForms>) => string;
  fmt: Formatters;
  view?: unknown;
}

export function frameInput(c: FrameContext): SceneInput {
  const o = c.options as KitchenOptions;
  const meal = mealFor(o, c.now);
  const brigade = brigadeFor(c.sources, o, c.now);
  return {
    brigade,
    meal,
    lighting: lightingOf(meal),
    sky: o.showWeather !== false ? skyOf(c.sources[WEATHER]) : CLEAR,
    labels: o.labels ?? 'agent',
    youName: o.you ?? '',
    chef: chefOf(c.sources, o),
    dishes: o.showDishes !== false,
    oido: oidoOf(brigade, c.now),
    now: c.now,
    theme: c.theme,
    kit: c.kit,
    t: c.t,
    plural: c.plural,
    fmt: c.fmt,
    view: isView(c.view) ? c.view : null,
  };
}

function isView(v: unknown): v is { id: string } {
  return !!v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string';
}

// ---------- The service's tally ----------

let tally: Tally | null = null;

export const serviceSource = defineSource({
  id: 'service',
  name: L('Today’s service', 'El servicio de hoy', 'Der heutige Service', '今天的營業', '今天的营业'),
  description: L(
    'Plates out today (turns finished), how many with a pull request, and how long your sessions waited for you at the pass, counted from the Agents plugin’s sessions and kept until the day ends.',
    'Platos servidos hoy (turnos terminados), cuántos con pull request y cuánto te esperaron tus sesiones en el pase, contado de las sesiones del plugin Agentes y guardado hasta que acaba el día.',
    'Heute servierte Teller (beendete Durchgänge), wie viele mit Pull-Request und wie lange deine Sitzungen am Pass auf dich gewartet haben, gezählt aus den Sitzungen des Agenten-Plugins und bis zum Tagesende gespeichert.',
    '今天出了幾道菜（完成的回合）、幾道附拉取請求，以及你的工作階段在出餐口等了你多久，依「代理」外掛的工作階段計算，保留到當天結束。',
    '今天出了几道菜（完成的回合）、几道附拉取请求，以及你的会话在出餐口等了你多久，按“智能体”插件的会话计算，保留到当天结束。',
  ),
  sources: [SESSIONS],
  intervalMs: MIN,
  async read({ sources, now, dataDir }): Promise<Summary> {
    const file = join(dataDir, 'service.json');
    if (!tally) {
      try {
        tally = asTally(JSON.parse(readFileSync(file, 'utf8')));
      } catch {
        tally = null;
      }
    }
    tally = tallyNext(tally, sessionsOf(sources), now, zombieMsOf(sources));
    try {
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(file, JSON.stringify(tally));
    } catch {
      /* a read-only data folder: it counts while Kiosko runs */
    }
    return { served: tally.served, withPr: tally.withPr, waitedMs: tally.waitedMs };
  },
  demo: () => demoTally(),
});

// ---------- Animations ----------

const WORK_FPS = 6;

/** The cooks that moved (to the pass, back to their station, to the crates), came or went. */
export function walkPlan(before: Brigade, after: Brigade): AnimationPlan | null {
  const was = new Map(before.cooks.map((c) => [c.id, c]));
  const now = new Set(after.cooks.map((c) => c.id));
  const from: Record<string, { x: number; pose: Pose }> = {};
  let far = 0, moved = false;
  for (const c of after.cooks) {
    const b = was.get(c.id);
    if (b) {
      from[c.id] = { x: b.x, pose: b.pose };
      if (Math.abs(b.x - c.x) > 1) moved = true;
      far = Math.max(far, Math.abs(b.x - c.x));
    } else moved = true;
  }
  const gone: Leaver[] = before.cooks.filter((b) => !now.has(b.id)).map((b) => ({ id: b.id, x: b.x, pose: b.pose, person: b.person }));
  if (!moved && !gone.length) return null;
  const seconds = Math.max(1.2, Math.min(3, far / 500));
  return { id: 'walk', frames: Math.round(seconds * WORK_FPS) + 1, fps: WORK_FPS, params: { kind: 'walk', from, gone } };
}

function motionOf(anim: { plan: AnimationPlan; i: number; t: number } | undefined): Motion | undefined {
  if (!anim) return undefined;
  const p = anim.plan.params as { kind?: string; from?: Record<string, { x: number; pose: Pose }>; gone?: Leaver[] } | undefined;
  const { i, t: tt } = anim;
  if (p?.kind === 'walk') return { kind: 'walk', t: tt, i, from: p.from ?? {}, gone: p.gone ?? [] };
  if (p?.kind === 'oido') return { kind: 'oido', t: tt, i };
  return { kind: 'work', t: tt, i };
}

// ---------- The widget ----------

const SOURCES = [SESSIONS, WEATHER, CALLS];

export const kitchen = defineWidget({
  id: 'kitchen',
  name: L('Kitchen', 'Cocina', 'Küche', '廚房', '厨房'),
  description: L(
    'Your AI agent sessions as a restaurant brigade in pixel art: cooks chop and sauté while they work; what needs you comes to the pass and rings the bell, its order on the rail with the time it has waited, the longest first. Finished plates go out to the dining room, a pan smokes on an API error, subagents are apprentices, and you are the head chef.',
    'Tus sesiones de agentes IA como la brigada de un restaurante en pixel art: los cocineros cortan y saltean mientras trabajan; lo que te necesita sale al pase y toca la campanilla, con su comanda en el riel y el tiempo que lleva esperando, la más antigua primero. Los platos terminados salen al comedor, una sartén humea si hay un error de API, los subagentes son pinches y tú eres el chef.',
    'Deine KI-Agenten-Sitzungen als Küchenbrigade in Pixel-Art: Köche schneiden und braten, während sie arbeiten; was dich braucht, kommt an den Pass und läutet die Glocke, sein Bon an der Leiste mit der Wartezeit, der älteste zuerst. Fertige Teller gehen in den Speisesaal, eine Pfanne raucht bei einem API-Fehler, Subagenten sind Lehrlinge und du bist der Chef.',
    '把 AI 代理工作階段變成像素風的餐廳廚房團隊：工作時廚師切菜、翻炒；需要你的會到出餐口按鈴，單子掛在單軌上並顯示等了多久，最久的排最前。完成的菜送進餐廳，API 錯誤時鍋子冒煙，子代理是學徒，而你是主廚。',
    '把 AI 智能体会话变成像素风的餐厅厨房团队：工作时厨师切菜、翻炒；需要你的会到出餐口按铃，单子挂在单轨上并显示等了多久，最久的排最前。完成的菜送进餐厅，API 错误时锅子冒烟，子智能体是学徒，而你是主厨。',
  ),
  icon: 'chef-hat',
  category: 'agents',
  tags: ['agents', 'claude', 'codex', 'gemini', 'antigravity', 'pixel-art', 'scene', 'kitchen'],
  chrome: 'bare',
  size: { min: { w: 160, h: 120 }, preferred: { w: 1920, h: 462 } },
  options: kitchenOptions,
  sources: [...SOURCES],
  // Waits are counted in minutes; while its pictures are being decoded, again soon.
  redraw: () => (paintedWhole() ? 'minute' : { everyMs: 500 }),
  intervalMs: 60_000,
  async fetch({ options, sources, now, canvas }) {
    const o = options as KitchenOptions;
    // The editor's previews paint on this thread: the pictures they need ready for them (only those).
    const meal = mealFor(o, now);
    await preloadArt(canvas, needsOf({ brigade: brigadeFor(sources, o, now), lighting: lightingOf(meal), sky: o.showWeather !== false ? skyOf(sources[WEATHER]) : CLEAR }));
    return { at: now };
  },
  urgent: ({ sources, options }) => brigadeFor(sources, options as KitchenOptions, Date.now()).queue.length > 0,
  idle: ({ sources, options }) => kitchenSessions(sources, options as KitchenOptions).length === 0,
  animationGap: { minMs: 12_000, maxMs: 30_000 },
  animationCooldownMs: 4_000,
  animationSync: true,
  animation({ trigger, options, sources, now, prev }) {
    const o = options as KitchenOptions;
    const after = brigadeFor(sources, o, now);
    if (trigger === 'data') {
      if (!prev) return null;
      const before = brigadeFor(prev.sources, o, now);
      // A plate with a pull request out to the dining room.
      const had = new Set(oidoOf(before, now));
      if (oidoOf(after, now).some((id) => !had.has(id))) return { id: 'oido', frames: 4 * WORK_FPS + 1, fps: WORK_FPS, params: { kind: 'oido' } };
      return walkPlan(before, after);
    }
    const busy = after.cooks.some((c) => c.place === 'station' && (c.activity === 'cook' || c.activity === 'think' || c.activity === 'smoke')) || after.queue.length > 0;
    return busy ? { id: 'work', frames: 3 * WORK_FPS + 1, fps: WORK_FPS, params: { kind: 'work' } } : null;
  },
  viewMs: 20_000,
  tap({ event, box, view, options, sources, now }) {
    const o = options as KitchenOptions;
    const b = brigadeFor(sources, o, now);
    const current = isView(view) ? view.id : null;
    if (!isWide(box)) {
      // A smaller view: each tap shows the next one at the pass (or at work), then none.
      const ids = (b.queue.length ? b.queue.map((q) => q.session.session_id) : b.cooks.map((c) => c.id));
      if (!ids.length) return current ? { view: null } : { pass: true };
      const next = current ? ids.indexOf(current) + 1 : 0;
      return next < ids.length ? { view: { id: ids[next]! } } : { view: null };
    }
    const pad = Math.max(4, box.w / 200);
    const hit = hitRects({ brigade: b, lighting: lightingOf(mealFor(o, now)), chef: 'calm', oido: [] }, box as Box)
      .filter(({ rect: r }) => event.x >= r.x - pad && event.x <= r.x + r.w + pad && event.y >= r.y - pad && event.y <= r.y + r.h + pad)
      .sort((a, c) => Math.abs(a.rect.x + a.rect.w / 2 - event.x) - Math.abs(c.rect.x + c.rect.w / 2 - event.x))[0];
    if (hit) return { view: current === hit.id ? null : { id: hit.id } };
    return current ? { view: null } : { pass: true };
  },
  render(g, ctx) {
    useCanvas(ctx.canvas);
    useArtCanvas(ctx.canvas);
    const input = { ...frameInput({ options: ctx.options, sources: ctx.sources, now: ctx.now, theme: ctx.theme, kit: ctx.kit as typeof kit, t: ctx.t, plural: ctx.plural, fmt: ctx.fmt, view: ctx.view }), motion: motionOf(ctx.anim) };
    // Starts decoding what is missing (painted as soon as it is there: see `redraw`), and lets go of what isn't needed.
    artReady(needsOf(input));
    paintScene(g, ctx.box, input);
  },
  demo: ({ now, locale }) => ({
    sources: { [SESSIONS]: { sessions: demoSessions(now, locale), zombieMs: 15 * MIN }, [WEATHER]: DEMO_WEATHER },
    data: { at: now },
  }),
});

// ---------- The rush: the kitchen full screen, at full speed ----------

export const RUSH_FPS = 6;

const rushOptions = t.object({
  ...kitchenOptions.props,
  seconds: t.number({
    default: 36,
    min: 30,
    max: 45,
    unit: 's',
    label: L('Length', 'Duración', 'Länge', '長度', '长度'),
    help: L(
      'How long the rush lasts (30 to 45 seconds), if the screen’s slot lets it.',
      'Cuánto dura la hora punta (de 30 a 45 segundos), si el hueco de la pantalla lo permite.',
      'Wie lange die Stoßzeit dauert (30 bis 45 Sekunden), wenn der Platz des Bildschirms es zulässt.',
      '尖峰時段持續多久（30 到 45 秒），視螢幕的時段而定。',
      '高峰时段持续多久（30 到 45 秒），视屏幕的时段而定。',
    ),
  }),
  showEmpty: t.boolean({
    label: L('Also with an empty kitchen', 'También con la cocina vacía', 'Auch bei leerer Küche', '廚房沒人時也播放', '厨房没人时也播放'),
    help: L(
      'Off: with no session in the kitchen, the rush doesn’t interrupt the screen.',
      'Apagado: sin ninguna sesión en la cocina, la hora punta no interrumpe la pantalla.',
      'Aus: Ohne Sitzung in der Küche unterbricht die Stoßzeit den Bildschirm nicht.',
      '關閉：廚房裡沒有任何工作階段時，不會打斷螢幕。',
      '关闭：厨房里没有任何会话时，不会打断屏幕。',
    ),
  }),
});

type RushOptions = KitchenOptions & { seconds: number; showEmpty: boolean };

/** Not now: something waits for you at the pass (the screen should show that, not a show), or nobody is in. */
export function rushSkips(sources: Record<string, unknown>, o: RushOptions, now = Date.now()): boolean {
  const b = brigadeFor(sources, o, now);
  if (b.queue.length > 0) return true;
  return !o.showEmpty && b.cooks.length === 0;
}

export const rush = defineInterlude({
  id: 'rush',
  name: L('Rush hour!', '¡Hora punta!', 'Stoßzeit!', '尖峰時段！', '高峰时段！'),
  description: L(
    'Now and then, your kitchen full screen at full speed for half a minute: the real brigade of the moment at work, orders flying to the rail, the chef calling out dishes, and at the end the dining room’s applause and today’s service (plates out, how long they waited for you). Never while something waits for you at the pass. Set how often in the screen’s interludes.',
    'De vez en cuando, tu cocina a pantalla completa y a toda máquina durante medio minuto: la brigada real del momento trabajando, comandas volando al riel, el chef cantando platos y, al final, el aplauso del comedor y el servicio de hoy (platos servidos, cuánto te esperaron). Nunca mientras algo te espera en el pase. Cada cuánto se elige en los interludios de la pantalla.',
    'Ab und zu deine Küche im Vollbild auf Hochtouren für eine halbe Minute: die echte Brigade des Moments bei der Arbeit, Bons fliegen an die Leiste, der Chef ruft Gerichte aus, und am Ende Applaus aus dem Speisesaal und der heutige Service (servierte Teller, wie lange sie auf dich gewartet haben). Nie, während am Pass etwas auf dich wartet. Wie oft, stellst du in den Zwischenspielen des Bildschirms ein.',
    '每隔一段時間，你的廚房全螢幕火力全開半分鐘：當下真實的廚房團隊在工作，單子飛上單軌，主廚喊菜，最後是餐廳的掌聲與今天的營業（出了幾道菜、等了你多久）。出餐口有事等你時絕不播放。多久一次在螢幕的插播設定中選擇。',
    '每隔一段时间，你的厨房全屏火力全开半分钟：当下真实的厨房团队在工作，单子飞上单轨，主厨喊菜，最后是餐厅的掌声与今天的营业（出了几道菜、等了你多久）。出餐口有事等你时绝不播放。多久一次在屏幕的插播设置中选择。',
  ),
  icon: 'chef-hat',
  options: rushOptions,
  sources: [...SOURCES, 'kitchen/service'],
  fps: RUSH_FPS,
  preview: { video: 'docs/rush.webm', poster: 'docs/rush.jpg' },
  async prepare(ctx) {
    const o = ctx.options as RushOptions;
    if (rushSkips(ctx.sources, o, ctx.now)) return null;
    useCanvas(ctx.canvas);
    useArtCanvas(ctx.canvas);
    const input = frameInput({ options: o, sources: ctx.sources, now: ctx.now, theme: ctx.theme, kit, t: ctx.t, plural: ctx.plural, fmt: ctx.fmt });
    await preloadArt(ctx.canvas, needsOf(input));
    const summary = (ctx.sources['kitchen/service'] as Summary | undefined) ?? null;
    const calls = [...new Set(input.brigade.cooks.map((c) => (input.labels === 'none' ? '' : c.session.project)).filter(Boolean))];
    const frames = Math.round(Math.max(30, Math.min(45, o.seconds ?? 36)) * RUSH_FPS);
    const box = { x: 0, y: 0, w: ctx.width, h: ctx.height };
    return {
      frames,
      draw(g, i) {
        // Only the clock moves on.
        paintScene(g, box, { ...input, summary, now: input.now + Math.round((i * 1000) / RUSH_FPS), motion: { kind: 'rush', t: Math.min(0.999, (i + 0.5) / frames), i, fps: RUSH_FPS, calls } });
      },
    };
  },
  skip: ({ sources, options, now }) => rushSkips(sources, options as RushOptions, now),
});

// ---------- The plugin ----------

export default definePlugin({
  id: 'kitchen',
  name: L('Kitchen', 'Cocina', 'Küche', '廚房', '厨房'),
  version: VERSION,
  languages: ['en', 'es', 'de', 'zh-Hant', 'zh-Hans'],
  sdk: '^0.2.0',
  description: L(
    'Your AI agent sessions as a restaurant brigade in pixel art: what needs you comes to the pass and rings the bell. You are the head chef; a rush hour now and then.',
    'Tus sesiones de agentes IA como la brigada de un restaurante en pixel art: lo que te necesita sale al pase y toca la campanilla. Tú eres el chef; de vez en cuando, hora punta.',
    'Deine KI-Agenten-Sitzungen als Küchenbrigade in Pixel-Art: Was dich braucht, kommt an den Pass und läutet. Du bist der Chef; ab und zu Stoßzeit.',
    '把 AI 代理工作階段變成像素風的廚房團隊：需要你的會到出餐口按鈴。你是主廚，偶爾來個尖峰時段。',
    '把 AI 智能体会话变成像素风的厨房团队：需要你的会到出餐口按铃。你是主厨，偶尔来个高峰时段。',
  ),
  author: 'Kiosko',
  license: 'MIT',
  icon: 'chef-hat',
  // A scene too, besides its widget's own category: the store lists it under both.
  category: 'scene',
  permissions: { sources: [SESSIONS, WEATHER, CALLS] },
  // Measured: `kiosko plugins check --resources` (Kiosko 0.2.30, 900 simulated seconds) 47.8 MB settled
  // (peak 48.1), its paints 2.9 ms (median), a core 0.6 % busy at rest. The rush paints 6 frames a
  // second while it plays: `cpu: 'medium'`, as the office's visit. In a sandbox of Kiosko 0.2.29, isolated,
  // with real sessions on a 1920×462 bar and a 320×240 screen and the rush every 3 minutes for 40 s, its
  // process held 189–268 MB over 8 minutes and used 12.8 % of a core (rush included).
  resources: {
    memoryMb: 60,
    cpu: 'medium',
    note: L(
      'The kitchen of the moment and the cooks on duty, decoded (about 10 MB); the rush paints 6 frames a second while it plays.',
      'La cocina del momento y los cocineros de turno, decodificados (unos 10 MB); la hora punta pinta 6 fotogramas por segundo mientras dura.',
      'Die Küche des Moments und die Köche im Dienst, dekodiert (etwa 10 MB); die Stoßzeit malt 6 Bilder pro Sekunde, solange sie läuft.',
      '當下的廚房和值班廚師的圖片（約 10 MB）；尖峰時段播放時每秒繪製 6 格。',
      '当下的厨房和值班厨师的图片（约 10 MB）；高峰时段播放时每秒绘制 6 帧。',
    ),
  },
  requires: [SESSIONS, 'source-deps'],
  optional: [WEATHER, CALLS],
  sources: [serviceSource],
  widgets: [kitchen],
  interludes: [rush],
  templates: [
    {
      id: 'kitchen',
      name: L('Kitchen', 'Cocina', 'Küche', '廚房', '厨房'),
      icon: 'chef-hat',
      wide: [{ x: 0, y: 0, w: 1, h: 1, widgets: ['kitchen'], chrome: 'bare' }],
      square: [{ x: 0, y: 0, w: 1, h: 1, widgets: ['kitchen'], chrome: 'bare' }],
    },
  ],
});
