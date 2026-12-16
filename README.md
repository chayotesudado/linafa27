# Linafa 27

Top-down arcade football in the browser. No build step and no dependencies.

| Estadio Municipal, storm | Plaza de San Rafael, sun | Playa Los Almendros, drizzle |
|:---:|:---:|:---:|
| ![A five-man move in the rain at the stadium, finished from range, then GOOOL!](media/estadio-storm.gif) | ![A long passing move on the dirt in front of the church, then GOOOL!](media/plaza-sunny.gif) | ![A goal at the beach end with the waves rolling in behind, then GOOOL!](media/playa-drizzle.gif) |

**Play online:** https://chayotesudado.github.io/linafa27/

To play locally, open `index.html` in a browser (`xdg-open index.html`).

## Controls
Controller first, with the FIFA button layout. Pad 1 plays for P1 and pad 2 for P2. The keyboard counts as one more controller: it plays for P2 when one pad is plugged in, and for P1 when none are.

| | PlayStation | Xbox | Keyboard |
|---|---|---|---|
| Move | left stick / d-pad | left stick / d-pad | IJKL (or arrows) |
| Pass (low) | ✕ | A | S |
| Through ball | △ | Y | W |
| Lob / long ball / cross (hold for distance) | □ | X | A |
| Shoot (hold for power, double tap = low) | ○ | B | D |
| Sprint | R2 | RT | Left Shift / Space |
| **Defending** | | | |
| Jockey (hold) | ✕ | A | S |
| Standing tackle | ○ | B | D |
| Slide tackle | □ | X | A |
| Switch to the man nearest the ball (again: the next nearest) | L1 | LB | Q |
| Team-mate presses too (hold) | R1 | RB | E |
| Keeper rushes out (hold) | △ | Y | W |
| Pause / quit (when paused) | Options / Share | Start / Back | Esc / Q |

- **Headers:** with the ball in the air nearby, ✕ or △ heads it to a team-mate and ○ or □ heads it where you aim.
- **First time:** press pass, through ball, lob or shoot while a pass is on its way to you and the ball is played the moment it arrives.
- **Shooting:** a normal shot goes in at about mid height and rises with power; hold too long and it flies over the bar. Double tap for a low drive along the ground.
- **Aiming with the keyboard or d-pad:** eight directions can't aim the way a stick can, so a shot (or headed shot) from the keyboard or d-pad pointed at the goal goes where it points, and one pointed up to 45° off it goes just inside the nearer post. From the middle, straight at goal is on target and the diagonals are the corners; from out wide, one direction is the near post and the next the far post. How tight to the post it goes, and how often it's off line, depends on the player's shooting (heading for headers), as it does for the CPU. A stick always aims exactly where it points. Aftertouch reads against the way you were facing, so still holding the key that aimed it doesn't bend it.
- **Sprint** runs down the bar over your player. Once it's empty you jog until it has partly refilled.
- **Aftertouch:** for half a second after any kick, push sideways to bend the ball, back to lift it (chips, crosses), or forward to keep it low.
- **Long balls:** the longer you hold □/X, the further it goes, from a little chip (~5 m) to about 45 m. It goes the way you're facing, bent a little toward a team-mate who's about that far away that way. Overhit it and it's nobody's ball. Throw-ins still pick a man out.
- **Switching:** L1 goes to the team-mate nearest the ball, or to the second nearest if you already have the nearest (so pressing again flips between the two). Control still switches automatically too; after a manual switch it waits a moment. When your keeper parries one, control jumps straight to whoever can get to the rebound first.
- **Your keeper:** when he has the ball in his hands he's yours. Walk him round his box, ✕ rolls or throws it to a team-mate, △ throws it into space for a runner, □ is a long ball (hold for distance) and ○ is a big kick upfield (hold for distance). After six seconds he lets it go himself. Goal kicks and his free kicks are yours to take the same way.
- **Penalties:** you take your own, and there's no marker: working out how to place one, and how hard to hit it, is part of the game. Facing one, you're the keeper: push the stick left or right to dive (a kick button stands him up big in the middle). Go too early and the taker will put it the other way.
- The menu works with a pad too: d-pad/stick up and down to move, left and right to change an option, ✕/A or Start to kick off.
- The menu plays an 8-bit samba. It starts straight away if the browser allows autoplay; otherwise on the first click or key press anywhere (the menu shows a hint until then).
- Esc (or Start) pauses (the game also pauses itself if you switch tab or window), M mutes (in the menu too, and it's remembered), ` (backtick) shows the frame rate and the average milliseconds per frame spent in each part (sim, pitch, crowd, players, effects, HUD). It also says which canvas is in use: CPU or GPU.
- Every goal is shown again in a replay (the finish in slow motion) before the kick-off. Any other key or button skips it, and the half-time and full-time scenes too.

The game runs at 80% of real time (`SPEED` in `game.js`).

## Difficulty
One man under your control is up against a CPU team that thinks as one, so the lower levels help you out as well as holding the CPU back:

| | Easy | Normal | Hard |
|---|---|---|---|
| CPU | slower, presses and slides less, passes and shoots wide more often, shoots less, weaker keeper | as is | a little quicker and sharper |
| Steering at the ball takes the smart line (goal-side of the carrier, or where a loose ball is going) | yes | yes | no |
| Leave the stick alone (no ball) and your man defends for himself | yes | no | no |
| Your passes favour a team-mate with a clear lane | strongly | a little | no |
| Also | your man is a touch quicker, a missed tackle costs less, cleaner first touches, fewer cards, a team-mate presses with you | | |

The knobs are `DIFFICULTY` in `sim.js`.

## Teams
Edit `teams.js`. The format is documented at the top of the file. Each player is `["Name", "GK|DF|MF|FW", rating]`, or an object that also sets any of the individual stats (pace, shooting, passing, dribbling, tackling, heading, strength, stamina, decisions, keeping). Stats you don't set are generated from the rating, the position, an archetype picked for each player and the team's style.

## Styles of play
Each team has a `style` in `teams.js`, and the AI plays it for both CPU teams and the human team's off-ball players:

| Style | Plays like | Weak to |
|---|---|---|
| `positional` | Short passes, wingers on the touchline, swarms the ball for 5 s after losing it, high line. | Balls over the top |
| `gegenpress` | Everyone near the ball charges it the moment it's lost, then straight forward and shoot fast. Narrow and high. | Fades as each half goes on |
| `lowblock` | Two deep, narrow lines and two forwards kept up. Presses only near its box, then counter-attacks: straight forward, long to a forward. | Concedes possession and long shots |
| `direct` | Long balls to the forwards, team-mates crowd the knock-down, shoots from anywhere, centre-backs go up for corners. | Gives the ball away constantly |
| `manmark` | Everyone follows his man anywhere, defenders bomb on, lots of tackles. | Beat your man and there's no cover |
| `flair` | Crowds the ball, dribbles and skill moves, sudden switches to the one man left wide. | The empty far side |

Every style is the same set of knobs (line height, pressing zone and counter-press, pass preferences, width, tempo, risk, transitions) with different values: see `STYLES` in `sim.js`. A possession clock forces a risky ball when a team goes nowhere for too long. A style only changes what the team chooses to do: nobody runs faster, shoots harder or wins tricks more often because of it. How well they do it is down to the players' stats, and each style's squad leans toward the kind of players it needs.

## Files
- `sim.js`: match simulation (physics, rules, AI). No DOM code, so it runs headless.
- `sprites.js`: player sprites (16x22 pixel art drawn at 2x, see `SCALE`), the crowd and the ball, all in the style of the sprite sheet. Standing and running use the hand-drawn grids from the sprite sheet (8 directions, 7 hairstyles, moustache/beard). Every other animation comes from the pose rig: a small 3D skeleton posed by joint angles, drawn in the same style with the hand-drawn head stamped on. Add an animation by adding a case to `poseParams`.
- `venues.js`: the other grounds: each one's surface, lines, fences and surroundings, baked once a match on the sprites' art grid; where the spectators stand and what they wear; the animals.
- `render.js`: stadium, crowd behaviour, officials, particles, the pixel-font HUD and banners. 640×400, 2 screen pixels per world unit.
- `game.js`: input, synthesised sound and jingles, menus, the demo match, the main loop.

Canvases: Firefox draws everything on CPU canvases. Its GPU canvas is slow with this many small blits and can't do the bad-weather `multiply` tint on the GPU, while its CPU canvas draws a frame in about a millisecond. Other browsers use the GPU. Add `?canvas=cpu` or `?canvas=gpu` to the URL to force one or the other (`CANVAS_MODE` in `sprites.js`). The world is drawn on a canvas a pixel bigger all round than the view and slid by fractions of a pixel with a CSS transform, so slow camera pans glide. The HUD has its own canvas on top.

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

## Grounds

This is third-division football, so the municipal stadium is only one of the places you'll play. Pick a ground in the menu or leave it on Random. Each one changes how the ball runs:

| Ground | What it is | How it plays |
|---|---|---|
| Estadio municipal | The stadium: terraces, ad boards, the full crowd | As it always was |
| Plaza | The dirt plaza in front of the church, a kerb round it and the street beyond. A few kids, the old men on the church benches, a stray dog, hens. Torn nets, no corner flags | Bare earth: the ball runs on and bobbles off line, dust flies off every boot, and a dust devil spins across now and then. In the rain it's a mud bath |
| Barrio | A neighbourhood ground gone to seed: chain-link fence with the local sponsors' banners, a little concrete stand for the families, everybody's car parked on the street | Long grass holds the ball up; bald patches |
| Playa | A beach town: the sea beyond one end, palms, people on the sand with their coolers, a thatched soda. Green fishing nets in the goals | Thin grass over sand: the ball dies quickly and bounces low |
| Cafetal | A hillside in the coffee: wooden boards, a grass bank under the poró trees, pickups on the dirt road, cloud drifting over | The pitch slopes, so a rolling ball drifts downhill; lumpy |
| Liceo | The school field: a painted wall, concrete bleachers full of kids in uniform, the basketball court and the flag | Dry, hard ground with big bare patches |
| Potrero | A cow pasture: barbed wire, Brahman cows grazing over the fence, people stood in the back of their pickups. Wooden goals | Tussocks: the ball bobbles all over the place |

The crowd is as loud as it is big. A goal at the smaller grounds gets car horns from the street, the dog barks when the ball goes out near it, the cows moo, and you hear the surf at the beach. How each ground plays is `VENUES` in `sim.js` (rolling friction, bounce, bobble, slope, how soon it turns to mud). How each one looks, and who's watching, is in `venues.js`.

## Goalkeepers
A keeper has two stats: **keeping** (reactions, spring, hands) and **consistency** (how often he has a bad moment, and how much his form varies from match to match). Every shot is a race: he reacts, dives as fast as he can, and has to get a hand to it. Pace, a full stretch and the top corner make a save harder. Drilled into the corner from close range, it's usually a goal; straight at him, it's usually saved. A good keeper holds it or pushes it away from danger (round the post, over the bar, out wide); a poorer one palms it back into the box. Every keeper now and then reacts late, dives the wrong way, fumbles a catch, or lets a soft one squirm under him: the less consistent he is, the more often. Team sheets show both stats (GK, CON).

## Rules
- **Fouls:** a slide that takes the man before the ball, or a standing tackle through the back of him. From behind or late is worse.
- **Advantage:** in their attacking half the ref waits a moment; if the fouled side keeps the ball, play on ("ADVANTAGE"). If they lose it within a couple of seconds, he brings it back for the free kick.
- **Free kicks:** defenders retreat ten yards. In shooting range they put up a wall of 2-5 men (they jump for a chipped one) and the attackers line up in the box, onside. Tap fire to pass, hold to shoot, aftertouch to bend it round the wall.
- **Penalties:** for fouls in the box. Everyone waits outside the box and the D; the keeper guesses a side. A penalty is always taken, even if time is up.
- **Cards:** yellow for a reckless foul, red for a second yellow, a nasty one, or the last man stopping a clear run on goal. Cards are shown at the next stoppage; a sent-off player walks to the bench and his side plays a man down (red cards show under the score). If the keeper goes, the defender nearest goal takes the gloves. A card still owed when the half ends goes in the book.
- **Offside:** judged when a team-mate plays the ball (not from throw-ins, corners or goal kicks); flagged when the offside player gets involved, for an indirect free kick (someone else has to touch it before it can go in). A moment after the flag goes up, play pauses on the instant the ball was played: a cyan line across the grass at the second-last defender, a red one at the attacker, the gap shaded and how far off he was. Any key skips it. Level is onside, and so is anyone in his own half when it's played. A heavy first touch counts as a touch, so offside is judged again from there. A keeper's save doesn't reset it (that's the law). CPU strikers hold the line, and CPU passers (keepers included) rarely pick out an offside man; you have to time it yourself.

## Not yet implemented
Substitutions, career mode.
