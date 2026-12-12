# Linafa 27

Top-down arcade football in the browser. No build step and no dependencies.

**Play online:** https://chayotesudado.github.io/linafa27/

To play locally, open `index.html` in a browser (`xdg-open index.html`).

## Controls
Controller first, with the FIFA button layout. Pad 1 plays for P1 and pad 2 for P2. The keyboard counts as one more controller: it plays for P2 when one pad is plugged in, and for P1 when none are.

| | PlayStation | Xbox | Keyboard |
|---|---|---|---|
| Move | left stick / d-pad | left stick / d-pad | IJKL (or arrows) |
| Pass (low) | ✕ | A | S |
| Through ball | △ | Y | W |
| Lob pass / cross | □ | X | A |
| Shoot (hold for power, double tap = low) | ○ | B | D |
| Sprint | R2 | RT | Left Shift / Space |
| **Defending** | | | |
| Jockey (hold) | ✕ | A | S |
| Standing tackle | ○ | B | D |
| Slide tackle | □ | X | A |
| Switch player | L1 | LB | Q |
| Team-mate presses too (hold) | R1 | RB | E |
| Keeper rushes out (hold) | △ | Y | W |
| Pause / quit (when paused) | Options / Share | Start / Back | Esc / Q |

- **Headers:** with the ball in the air nearby, ✕ or △ heads it to a team-mate and ○ or □ heads it where you aim.
- **First time:** press pass, through ball, lob or shoot while a pass is on its way to you and the ball is played the moment it arrives.
- **Shooting:** a normal shot goes in at about mid height and rises with power; hold too long and it flies over the bar. Double tap for a low drive along the ground.
- **Sprint** runs down the bar over your player. Once it's empty you jog until it has partly refilled.
- **Aftertouch:** for half a second after any kick, push sideways to bend the ball, back to lift it (chips, crosses), or forward to keep it low.
- Control still switches automatically to the team-mate nearest the ball. After a manual switch it waits a moment. Press L1 again to move on to the next man.
- The menu works with a pad too: d-pad/stick up and down to move, left and right to change an option, ✕/A or Start to kick off.
- The menu plays an 8-bit samba. It starts straight away if the browser allows autoplay; otherwise on the first click or key press anywhere (the menu shows a hint until then).
- Esc (or Start) pauses (the game also pauses itself if you switch tab or window), M mutes (in the menu too, and it's remembered), ` (backtick) shows the frame rate and the average milliseconds per frame spent in each part (sim, pitch, crowd, players, effects, HUD).
- Every goal is shown again in a replay (the finish in slow motion) before the kick-off. Any other key or button skips it, and the half-time and full-time scenes too.

The game runs at 80% of real time (`SPEED` in `game.js`).

## Teams
Edit `teams.js`. The format is documented at the top of the file. Each player is `["Name", "GK|DF|MF|FW", rating]`, or an object that also sets any of the individual stats (pace, shooting, passing, dribbling, tackling, heading, strength, stamina, decisions, keeping). Stats you don't set are generated from the rating, the position, an archetype picked for each player and the team's style.

## Styles of play
Each team has a `style` in `teams.js`, and the AI plays it for both CPU teams and the human team's off-ball players:

| Style | Plays like | Weak to |
|---|---|---|
| `positional` | Short passes, wingers on the touchline, swarms the ball for 5 s after losing it, high line. A one-two gives a burst of pace. | Balls over the top |
| `gegenpress` | Everyone near the ball charges it the moment it's lost, then straight forward and shoot fast. Narrow and high. | Fades as each half goes on |
| `lowblock` | Two deep, narrow lines and two forwards kept up. Presses only near its box, then goes long and sprints ("COUNTER!"). | Concedes possession and long shots |
| `direct` | Long balls to the forwards, team-mates crowd the knock-down, shoots from anywhere, centre-backs go up for corners. Harder, wilder headers and long shots. | Gives the ball away constantly |
| `manmark` | Everyone follows his man anywhere, defenders bomb on, lots of tackles. | Beat your man and there's no cover |
| `flair` | Crowds the ball, dribbles and skill moves, sudden switches to the one man left wide. Tricks work more often but fail badly. | The empty far side |

Every style is the same set of knobs (line height, pressing zone and counter-press, pass preferences, width, tempo, risk, transitions) with different values: see `STYLES` in `sim.js`. A possession clock forces a risky ball when a team goes nowhere for too long. When a team keeps pulling off its signature move (a long passing move, high turnovers, counter-attack shots, aerial wins, tricks), it goes *hot* for a few seconds and its traits are exaggerated ("ATB TIKI-TAKA!").

## Files
- `sim.js`: match simulation (physics, rules, AI). No DOM code, so it runs headless.
- `sprites.js`: player sprites (16x22 pixel art drawn at 2x, see `SCALE`), the crowd and the ball, all in the style of the sprite sheet. Standing and running use the hand-drawn grids from the sprite sheet (8 directions, 7 hairstyles, moustache/beard). Every other animation comes from the pose rig: a small 3D skeleton posed by joint angles, drawn in the same style with the hand-drawn head stamped on. Add an animation by adding a case to `poseParams`.
- `render.js`: stadium, crowd behaviour, officials, particles, the pixel-font HUD and banners. 640×400, 2 screen pixels per world unit.
- `game.js`: input, synthesised sound and jingles, menus, the demo match, the main loop.

## Weather
Pick it in the menu, or leave it on Random (rainy-season odds: sunny 30%, overcast 20%, drizzle 20%, rain 18%, storm 12%). Its local name comes up at kick-off, and an icon sits by the clock.

| Weather | Looks like | Plays like |
|---|---|---|
| Sunny (*soleado*) | Low afternoon sun: stand shadows on the pitch, shadows cast down-right | The game as it always was |
| Overcast (*nublado*) | Flat grey light, soft shadows straight underneath, flags blowing | A breeze drifts high balls a little |
| Drizzle (*pelo de gato*) | Fine rain, damp darker grass, splashes | The ball skids on and bounces lower, the odd heavy first touch, keepers spill a few |
| Rain (*aguacero*) | Floodlights on (four faint shadows each), steady rain, puddles filling as the match goes on, ponchos and umbrellas in a thinner crowd | All that, plus: players slip turning hard at a sprint, change direction more slowly and slide further, the ball dies in puddles (the CPU chips it over them and dribbles round them), muddy kits after a slide |
| Storm (*temporal*) | Wind-driven downpour, lightning and thunder, mud in the goalmouths and the centre circle, skid marks everywhere, kits caked by full time | Everything, harder: big puddles, mud kills the bounce, strong gusting wind on anything in the air |

The weather lives in the sim (`WEATHER` in `sim.js`: wetness, wind, how fast the pitch soaks, puddles, mud); the look is `LIGHT` in `render.js`. Don't yank the stick round at full sprint in a storm.

## Rules
- **Fouls:** a slide that takes the man before the ball, or a standing tackle through the back of him. From behind or late is worse.
- **Advantage:** in their attacking half the ref waits a moment; if the fouled side keeps the ball, play on ("ADVANTAGE"). If they lose it within a couple of seconds, he brings it back for the free kick.
- **Free kicks:** defenders retreat ten yards. In shooting range they put up a wall of 2-5 men (they jump for a chipped one) and the attackers line up in the box, onside. Tap fire to pass, hold to shoot, aftertouch to bend it round the wall.
- **Penalties:** for fouls in the box. Everyone waits outside the box and the D; the keeper guesses a side. A penalty is always taken, even if time is up.
- **Cards:** yellow for a reckless foul, red for a second yellow, a nasty one, or the last man stopping a clear run on goal. Cards are shown at the next stoppage; a sent-off player walks to the bench and his side plays a man down (red cards show under the score). If the keeper goes, the defender nearest goal takes the gloves. A card still owed when the half ends goes in the book.
- **Offside:** judged when a team-mate plays the ball (not from throw-ins, corners or goal kicks); flagged when the offside player gets involved, for an indirect free kick (someone else has to touch it before it can go in). CPU strikers hold the line and CPU passers rarely pick out an offside man; you have to time it yourself.

## Not yet implemented
Substitutions, career mode.
