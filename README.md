# kiosko-plugin-kitchen

**¡Marchando!** Your AI agent sessions as the brigade of a restaurant kitchen, in pixel art. Cooks chop and sauté while they work; what needs you comes to the pass and **rings the bell**, its order hanging on the rail with the time it has waited, the longest first. Finished plates go out to the dining room, a pan smokes on an API error, subagents are apprentices, and **you are the head chef** at the pass. Now and then, **rush hour**.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![Kitchen](docs/kitchen.png)

![A minute in the kitchen](docs/demo.gif)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-kitchen`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-kitchen
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

## Requirements

- The `agents/sessions` source from [kiosko-plugin-agents](https://github.com/kiosko-lcd/kiosko-plugin-agents) (each session is a cook). Its 0.4.0 adds what the kitchen shows when the agents say it: the model (the toque), subagents (apprentices), tokens and cost (orders on the spike, dirty plates), an API error (smoke) and a pull request (the plate goes out to the dining room).
- Optional: `weather/current` from [kiosko-plugin-weather](https://github.com/kiosko-lcd/kiosko-plugin-weather), for the weather in the dining room's window.
- Optional: `calls/active` from [kiosko-plugin-calls](https://github.com/kiosko-lcd/kiosko-plugin-calls), for the head chef on the phone while you are in a call.
- Kiosko 0.2.17 or later (sources that read other sources).

## What it does on your machine

- **Reads** the sources `agents/sessions` and, when their plugins are installed, `weather/current` and `calls/active` (declared in `permissions.sources`). It asks nothing of the network, runs no programs and reads no files of yours.
- **Writes** `service.json` in its own data folder: today's tally for the rush (plates out, how many with a pull request, how long the brigade waited for you, and the state of each session at the last look, by id only). A new day starts it again.

## Widget

### Kitchen — `kitchen/kitchen`

| What a session does | What its cook does |
|---|---|
| working, a tool running | chops at the prep counter or sautés at the range (flames under the burner) |
| working, thinking (no tool) | whisks at its station |
| asks for a permission | goes to the pass with its plate, under the heat lamps; the one waiting longest **rings the bell**; its **order hangs on the rail** with how long it has waited, the oldest at the right end, by you |
| asks a question or waits for your input | the same, calling out: **¡Pregunta!** |
| finished its turn | wipes its hands, the plate ready on the counter; **with a pull request**, the waiter takes it out to the dining room and the kitchen says **¡Oído!** |
| its last answer was an API error | its pan **smokes**, a little flare in it (no flashes: WCAG 2.3.1) |
| silent for half the source's zombie time, or three failed commands in a row | rests on a crate by the back door |
| has subagents at work | apprentices (smaller cooks) by it: two at most, then `+N` |
| runs on a big model (opus, pro…) | the **tall pleated toque** of an executive chef; small models (haiku, mini, local) a **low cap**; the rest a cook's toque. Its band is the colour of the kind of agent (Claude Code, Codex, Gemini CLI…) |

- Every session keeps its station while there is room: one going to the pass leaves a gap and the others don't move. With more sessions than stations (nine), the ones at work keep theirs, and the rest are a `+N`.
- The dining room changes with the clock: breakfast and lunch by day, dinner by lamplight from half past seven, closed from midnight (the night shift: the kitchen dimmed, the chairs on the tables). Clouds and rain or snow in its street window from the weather plugin.
- **Dirty plates** by the sink for what the sessions cost (one per 2 US dollars at API prices) and **orders on the spike** for their tokens (one per half a million).
- **Urgent** while something waits at the pass (it keeps its tile); idle with nobody in.
- **Sizes**: a bar (1920×462 and other wide tiles) shows the whole kitchen; a medium tile (800×480, 320×240) the pass and the range; a small screen (an ESP32's 172×320) or an **e-ink** panel the order that waits longest as a ticket (its project, how long, how many more, and how many are cooking), black on white on e-ink.
- **Taps** (touch screens): a cook opens a card with its project, agent, model, state, tokens, cost, subagents and pull request; on smaller tiles each tap shows the next order at the pass.
- **Costs little at rest**: the kitchen of the moment is composed once per size and light and kept; at rest it paints once a minute, and short animations (flames, the bell, a cook walking to the pass, the plate going out) play now and then only while something moves. Only the pictures on screen are decoded.

| Option | Type | Default | |
|---|---|---|---|
| `labels` | `agent` · `state` · `none` | `agent` | The project over each cook and, under it, the agent or what it does. `none` for privacy (the orders show only the kind of agent). |
| `you` | text | `Chef` | Your name at the pass. |
| `service` | `clock` · `lunch` · `dinner` · `closed` | `clock` | The dining room by the clock, or always the same. |
| `showApprentices` | boolean | `true` | Subagents as apprentices. |
| `showDishes` | boolean | `true` | Dirty plates and done orders. |
| `showWeather` | boolean | `true` | The weather in the window. |
| `showCalls` | boolean | `true` | The head chef on the phone during your calls. |
| `projects` | filter | all | Which sessions come in: names or patterns of project, repository or folder (`web-app, acme-*, !scratch`). |
| `agents` | filter | all | Which kinds of agent come in (`claude, codex`, `!gemini`). |
| `senior`, `junior` | text | | Models of the tall toque and of the low cap (words of the model's name, or patterns with `*`). |

## Interlude

### Rush hour! — `kitchen/rush`

Now and then, your kitchen full screen at full speed for half a minute (30–45 s, 6 frames a second): **the real brigade of the moment**, every cook at work changing between the board, the pan and the whisk, the flames up, orders flying from the back door to the rail, the chef calling out your projects ("¡Marchando orders-api!") and the waiter going back and forth; at the end, the dining room's applause and **today's service**: plates out, how many with a pull request, and how long they waited for you in all.

![Rush hour](docs/rush.jpg)

- **Never while something waits for you** at the pass (a permission or a question): the screen should show that, not a show. Nor with nobody in, unless `showEmpty`.
- Add it in Kiosko → Screens → Interludes like any other: every 30 minutes for 40 seconds is `everyMs: 1800000`, `maxSeconds: 40`.

Options: those of the widget, and:

| Option | Type | Default | |
|---|---|---|---|
| `seconds` | number | `36` | How long it lasts, 30 to 45 seconds (if the slot lets it). |
| `showEmpty` | boolean | `false` | Also with an empty kitchen. |

## Pictures

| | |
|---|---|
| Light | [lunch](docs/kitchen.png) · [dinner (in Spanish)](docs/kitchen-es-dinner.png) · [night shift (in German)](docs/kitchen-night.png) |
| Smaller screens | [800×480, 320×240, ESP32 172×320, e-ink 400×300](docs/screens.png) |
| Moving | [the README's clip](docs/demo.gif) · [the rush (video)](docs/rush.webm) |

Painted with the sample kitchen (made-up sessions): `node scripts/screenshots.ts`; the clips and the demo video by `scripts/video.sh` (`scripts/video.ts` paints, `ffmpeg` in Docker encodes).

## Art

The kitchen, the cooks, the chef and the waiter were **generated with AI** (Google Gemini's image model), then cut and reduced to a palette by `scripts/prepare-art.py`; the prompts are in `scripts/art/`. Flames, smoke, toques, plates, the bell and the orders are drawn by the code. See [NOTICE](NOTICE).

## Development

```sh
npm install
npm test          # node:test
npm run check     # TypeScript
npm run build     # dist/index.js, what Kiosko loads
```

To try it in a running Kiosko without publishing: `kiosko plugins link .` and restart Kiosko.

## License

MIT. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
