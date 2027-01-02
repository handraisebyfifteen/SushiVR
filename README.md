# Sushi VR

A sushi-restaurant simulator for WebXR, built for the Meta VR Start Developer
Competition 2026. It runs in the browser of a VR headset such as Meta Quest with
no installation: open the URL and start making sushi.

> A seated sushi counter where you make and serve one nigiri at a time using
> hand tracking only. Built and tested in the desktop emulator; not yet tested
> on a headset.

## The game

**Nigiri stages** (`src/stage.ts`): you sit down, wash your hands, and the
first customer is already seated. The case is full and the shari is in the
ohitsu. The world's number is the number of customers (worlds 1 to 3), and
each world has four stages whose menu grows: basic neta, more neta, then cured
fish, shellfish and gunkan, then the whole menu. When the last customer has
left, the grades of the pieces are averaged (Excellent 100, Good 75, Poor 40,
Bad 0). 65 points or more clears the stage and opens the next. The board by
the phone shows the points.

To go on after a stage, point at the phone and pinch: the card's first line is
"Next stage", "Try again" or, after the last stage, "Play it again". The
phone's Settings choose the stage (among those open so far; "Start" loads the
page again, and in a headset you enter VR once more), the hands (left- or
right-handed), the guide card's language and what is displayed (names, the
neta zoom, the master's steps and words, the hint rings).

**Pause.** While the headset's menu is over the game, or the headset is off,
no game time passes (`src/pause.ts`): customers do not lose patience, nothing
counts on, a "Paused" sign shows, and what the hands held is still held when
you come back.

**The bar fits you**, sitting or standing: a moment after you enter VR the
view blinks, and the stool is under you, the bar in front of you and your eyes
at the seated chef's height (`src/place-system.ts`). It is fitted again after
the headset's own recentre, and by the "Fit the bar to me" line on the small
tag beside the board (an empty hand pinches it; look ahead for the two seconds
after). The tag's second line starts the same stage again, and its third
(VRを終わる, Leave VR) ends the VR session, each once you have said yes.

Read this in Japanese: [README.ja.md](README.ja.md)

## Getting started

Node.js 22.12 or newer is required (see [`.nvmrc`](.nvmrc)).

```sh
npm install
npm run dev
```

This starts the managed development browser. You do not need a headset to try
it: the built-in emulator (IWER) lets you simulate a VR session, controllers,
and hand tracking from your desktop. Use the Runtime / Editor toggle in the
browser window to switch between the running app and the scene editor.

Other useful commands:

```sh
npm run typecheck   # TypeScript type check
npm run build       # production build into dist/
npm run preview     # serve the production build locally
npm run layout      # move scene nodes after changing src/layout.ts
```

## How to play (hand tracking)

You are the chef at a small sushi bar, seated, using only your hands. The
right hand is the rice hand and the left hand is the neta (fish) hand; the
phone's Settings swap them for a left-handed chef (before the bar opens, with
nothing in the hands; `src/handedness.ts`), and the counter is mirrored.

**Around you** (a Showa-era sushi bar): the kitchen floor is one step above
the customer side. You sit in the middle of a 1 m chef's aisle. In front of
you is the 1 m cutting board (36 cm deep) on a stainless cold table, with the wasabi dish and tezu bowl
(vinegar water) side by side at its right-back corner (hold a pinch for 0.6 s to move either;
the spot is remembered; the wasabi's dish is kept turned over except while
the bar is open), the nori tin (red, its lid opening as your hand comes
near while the order uses nori: a gunkan or a roll) at its left-back corner,
a trash bin at your left foot, the bamboo
mat (makisu) rolled up at its left edge (it lies open in front of you while
a roll is ordered), and the wet cloth on the right. The knife (a yanagiba)
stands in a rack at your waist, on the counter's edge on the knife hand's
side; let go over the board, it lies in its box beside the board. Beyond the board the
raised tsukedai (30 cm) carries the 1.5 m glass neta case (see below) and,
in front of the case, the serving stand (geta); the lower
customer counter (40 cm) lies beyond it. Over the tsukedai a light tiled
eave on timber posts, left over from the sushi-stall days, carries a short
plain noren and four paper lanterns. The rice tub (ohitsu) sits on a low
stand at your right, between knee and waist, under the counter where the
customers do not see it (high enough for the headset to see your hand go
in); its lid slides aside as your hand reaches in
and closes once you have the rice. Behind you are the sink with its faucet, the soap and a hand
towel hanging on a bar at the sink's front edge; on the sink's right
stand a stainless work table and a four-burner gas range with an oven, and
on the sink's left a glass-door dish cabinet against the back wall (the
table, the range and the cabinet are scenery: nothing is worked there).
High on the back wall over the sink and the range hangs the menu board, a
row of wooden plaques with each item's name in Japanese. The office corner, out of
the customers' way, is on the aisle's right end wall: an open food shelf
(soy sauce, mirin, sake, rice vinegar, salt, sugar, each labelled), and
between it and the dish cabinet a black dial telephone on
a small shelf under the board of the stage's results. Beside it, at the bar's right end, the
passage to the customer room hangs a long indigo noren, so the office shows
only a little from the seats. The shop's entrance, a lattice door with its
noren, is beyond the customer's seat. The kitchen doorway, with its long
indigo noren and the brighter kitchen showing through it, is at the left end of the aisle. Fluorescent work lights
hang over the board and the sink.

**The neta case** holds 32 items, left to right: tamago, abalone, octopus,
squid, squid legs (geso), flounder and its fin (engawa), striped jack, young
yellowtail, bonito back and belly, lean / medium fatty
/ fatty tuna, gizzard shad (kohada), horse mackerel, cured mackerel, prawn,
sweet shrimp, scallop, ark shell, egg cockle, sea eel, hamaguri (煮はま) and the inari pouches,
then, at the right end, sea urchin, salmon roe and the roll fillings (cucumber,
gourd strips, pickled radish, plum paste, shiso; the tekka roll's tuna is cut
from the lean tuna saku to order). Either
hand takes anything from it, whichever is nearer; the right-end items are the
gunkan toppings and the roll fillings (the
uni, its lobes laid in overlapping rows on a white-wood ori with a small
wooden spatula, and the salmon roe in a small rustic stoneware bowl with a spoon,
and the fillings). Five sliding doors open by themselves
for either hand. As a hand reaches in, the item nearest the fingers glows
with its name, and the items behind the
open door float twice life size above the case, each named, so the close
neighbours are easy to tell apart. Twenty-four of them make nigiri:
fourteen are cut from a block (the tuna, bonito back and belly, white fish
and the flounder's engawa, cured mackerel, squid, octopus, abalone, tamago)
and get a slice shorter with every cut; nine are ready-cut and taken one
piece at a time (sweet shrimp two at a time); the kuruma-ebi is kept live
and worked to order, boiled or raw (below). When
one is used up it is sold out: its place is empty and nobody orders it for
the rest of the stage. Counts and order are in `src/menu.ts`.

**Turn around**: the whole room is there all around you, so just turn round
on the stool to face the sink behind you. The game takes the facing from
where your head looks: more
than about 120 degrees off the bar is the back, back within 60 degrees
the bar again, and a look to the side (the office corner)
changes nothing (`FACING_BACK_DEG` and `FACING_FRONT_DEG` in
`src/tuning.ts`).

**Far away**: the telephone is out of reach. It is pointed at
with the hand held out and the other fingers curled, then a pinch. A
hand held out like that passes over the neta case without opening its
doors or taking from it.

**The start of a stage**: turn to the sink, hold your left hand under the soap's nozzle and
press the pump down with your right (no pinch: the way down counts), open the
tap (pinch or grip the lever over the spout with your right hand, the left if you
play left-handed: it lifts and the water runs; it stays shut while there is
nothing to wash), hold both hands
side by side under the faucet for about three seconds (no rubbing), then
pinch or grip the towel at the sink's front edge with either hand for a
second. With the hands dry the bar is open: the noren goes out by itself
and the first customer orders.
The lever again shuts the tap; the water runs till you do, and the master
reminds you if you turn away from it. Nothing is washed at the sink (hands,
cloth) without running
water. Soap is for the start of the work: while working, wash with water
only (soap would make the food smell of it).

**One order** (the card above the customer shows a picture of the item, its
name and whether wasabi is wanted):

1. Either hand, the nearer one: reach to the case; the glass door in front of the item under
   your fingers slides open by itself. Pinch the ordered block and set it
   on the board; the door closes once you have taken it. A wrong one glows
   amber; pinch it back into the case (the door opens for it again). A
   ready-cut piece (kohada, shellfish, eel...) comes straight onto
   your fingers instead: go on at step 4; a wrong one is not taken. A hand
   that needs washing cannot touch the fish. While a door is open the order
   ticket shows on the machine housing at the left end.
2. Right hand: take the knife by its handle: pinch it (or close the hand on
   it) and hold it in your fist. The blade comes out by the thumb and turns
   with your wrist (`src/knife-hold.ts`). How much of the thumb you
   see tells its direction: the back of the hand up = upright, thumb up until
   its nail shows = slanted, palm up until the whole thumb shows = flat. A cut
   only works with the blade turned its way, and then its line lights green:
   fish for nigiri slanted, the tamago upright (a roll's cuts
   do not ask). With the left palm resting on the block, draw the blade toward you along the
   guide line at its cut end: one slice, and the block, a slice
   shorter, goes back to the case. The line runs slantwise (45°; the tamago's
   straight across): cut straight across, a slice of a saku is too small for a
   topping. It runs from the far side at the cut end in to the near side, so the
   cut face looks at you. Near the line the blade settles onto it, the line
   turns green, and only the draw toward your chest counts, not the hand's
   tremble. The edge wears a little with every cut (a stage starts with a
   fresh one); a worn edge catches in the flesh now and then, and you draw
   the blade again.
   Wipe the blade on the wet cloth before opening your hand to put it down.
3. Pinch the slice; it rests on your fingers. The nigiri is made with the neta
   on the left hand and the rice in the right: a slice (or a ready-cut piece)
   taken with the right hand goes over to the left as you bring the hands
   together.
4. Right hand: dip the index and middle fingertips in the tezu bowl (beat 1), reach
   down to the rice tub on your right and hook the index, middle and ring
   fingers into the rice, or scoop with the whole hand like a digger's bucket
   (beat 2, judged): it is in your hand at once. Without tezu no rice comes.
   It is a loose lump; a fist rounds it. To put it back, bring the hand over
   the tub again and open it (the hand must empty before it can take the knife).
5. If wasabi is ordered: on the way up from the tub, keep the rice in your
   other fingers and bring the right index finger down to the wasabi dish,
   then touch the slice. Wasabi can only be taken while holding the rice.
6. Bring the palms together: the rice settles on the neta. A ring now
   shrinks to a target ring on every beat.
7. Touch 1: close the right hand on the piece on the beat, as a fist or a
   pinch. One press is one touch: loosen the hand before the next.
8. Tilt the right hand on the piece: it rolls over with it, neta on top (or
   push the left hand gently forward while curling its fingers).
9. Touch 2: close the hand on the beat again.
10. With the right hand on the piece, turn it clockwise (a left-handed chef
    anticlockwise): the piece turns along, half round. No pinch is needed,
    though turning it between pinched fingers works too. Short swings add up,
    and the piece never turns back.
    A press too light for the headset to read holds nothing up: a wide swing
    of the hand rolls the piece over (or, with the neta on top, turns it round)
    and stands for the press before it, with nothing marked down.
11. Touch 3: close the hand on the beat. The piece is done.

   The shari is shaped through the work, the way the shop's owner shapes it:
   a funagata (舟形: a flat bottom, a gently domed top, ends rounding off),
   about 19 g (5.6 x 2.5 x 2.1 cm). Touch 1 presses the top (its future bottom)
   flat, touch 2 sets the form and lays the neta over it, touch 3 evens it
   into the finished piece. The neta (7.5 x 3 cm, 6 mm thick for a saku
   slice) lies along the shari and drapes over it; stiff toppings (tamago,
   abalone, scallop) bend less. The shapes are in
   `src/scene-assets/lib/nigiri-form.ts`; the `nigiri-stages` asset lays them
   out side by side for inspection.
12. Pinch it, carry it over the case and let go on the geta: it turns to the
    customer by itself. Letting go nearer to the geta than to your left hand
    is enough. The geta is a little beyond a seated
    chef's straight arm, so letting go above the case's far half (coming in
    from above, over the glass) counts: the piece lands on the geta
    (`GETA_ZONE_*` in `src/layout.ts`; `npm run layout` prints the reach).
    That serves it, at once. Only a piece still wanting its tsume
    waits there (see **Tsume** below).
    A piece put there before anything was ordered waits for the order that
    fits it.

**The master** is a voice and a pair of see-through hands (he has no body):
he helps with the basic process, without text walls. If you stop making
progress on a step, he says what comes next in two or three words above the
place to act, with a wooden clack. If you stay stuck, see-through blue hands
show the motion in a loop until you start it yourself. The cut of a saku and
the shaping (the three touches, the roll-over, the half turn) he shows at once,
word and hands together. A mistake gets a word
right away (for example "Not that fish"). After a serve he says "Good." for
an excellent piece or "Again." for a bad one. Once you
have done a step three times he stays quiet about it. The timings are in
`src/tuning.ts` (`MASTER_*`).

**The guide card** (stage 1-1 only; `src/guide-card-system.ts`,
`src/guide-words.ts`): a card beside the customer says what is done now, how
the hands do it, and what comes next, from the soap to the geta. It is in
Japanese first; the phone's Settings change it to English.

**A gunkan** (sea urchin or salmon roe) is made on the cutting board, not in
the palm:

1. Right hand: tezu and rice as for a nigiri (steps 4), then make a fist
   once to shape it.
2. Lower the right hand onto the near half of the cutting board (your side):
   the shaped shari is set down there (loose rice is not; squeeze it
   first, and not on the far half).
3. The nori, two-point wrapped (二点留め). Left hand: pinch a nori strip
   (6切り: a sheet cut in six, 3.5 x 19 cm) from the nori tin and bring it
   down to the shari, which lies lengthwise (its long side pointing away
   from you): the strip's end goes to its near end (下部). Put the right
   index finger on that end to hold it. Take the left hand once round the
   shari: the strip curls round the far tip (頂点, a soft click) and comes
   back on over its start. Lift the finger only when
   it is most of the way round (sooner, the strip springs off). At the
   end, pull the last end a little outward (taut, ping), then let go. Let
   go loose, the band sags round the rice and the piece scores lower.
4. If wasabi is ordered: the right index finger to the wasabi dish, then onto
   the rice.
5. Right hand: reach to the case's right end and pinch the tool (the
   wooden spatula on the uni's ori, the spoon in the roe bowl); let go over
   the gunkan and the topping is on (three uni lobes laid lengthwise, or a
   spoonful of roe). A wrong topping is not taken.
6. Pinch it, carry it to the geta and let go: served, as a nigiri is. The
   nori softens, so freshness runs from the wrap; a gunkan has no head end,
   so any heading is fine.

**An inari** (Kanto style, a plump tawara with its mouth folded under):

1. Right hand: tezu and rice as for a nigiri.
2. Pinch a seasoned pouch from the case (they sit in a stainless
   pan with their broth); it lies open on
   your fingers. Taken with the right hand, before the rice, it goes over to
   the left as you bring the hands together.
3. Bring the palms together: the rice goes into the pouch.
4. Make a fist with the left hand on the beat: the mouth folds shut.
5. Onto the geta and let go: served. No wasabi.

**A roll** (hosomaki: gourd strips, cucumber, pickled radish, plum and
shiso, plum and cucumber; and the tekka, a medium-thick roll):

1. Left hand: pinch a half sheet of nori from the nori tin and let go over
   the mat.
2. Right hand: tezu and rice as for a nigiri, then sweep the open hand side
   to side over the nori (twice across) to spread the rice.
3. If wasabi is ordered: the index finger from the dish onto the rice.
4. Right hand: lay the filling from the case's right end along the middle
   (plum and shiso: shiso, then plum; plum and cucumber: plum, then
   cucumber). The tekka roll is a 中太 (medium-thick): its half sheet lies
   縦, long side away from you, and its core is not a case item: left hand,
   take the lean tuna saku to the board, cut one slice (it stands for the
   slice and the trimmings), wipe and put the knife down, then lay the slice
   along the middle of the rice with the left hand.
5. Both hands at the near edge of the mat push it away: rolled. Both fists
   together on the beat: squeezed firm.
6. The roll is not cut on the mat: pinch it, lift it off and let go over the
   bare board beside the mat (let go anywhere else, it goes back onto the
   mat). Grip the knife and, with the left hand steadying the roll, draw the blade
   along the white line three times. The first stroke halves the roll and
   the halves lie side by side. The gourd roll is cut into six (cut both
   halves into thirds); the others into eight (halve, lay the four side by
   side, halve again); the tekka into four (halve, lay the halves side by
   side, halve again). Wipe and put the knife down.
7. Pinch the pieces (they stand cut face up) onto the geta and let go: served.

**Serving etiquette**: the first piece for a new customer goes straight
across the geta; the customer reaches for it and shows which hand they use.
From then on pieces lie diagonally, head end (the thick end of the slice)
toward the customer, sloping from the customer's upper left to lower right
for a right-handed guest and mirrored for a left-handed one. The piece turns
that way by itself as you let go, and costs no points. A slice with a
skin edge (bonito, striped jack, cured mackerel) shows it on the customer's
right when cut at the guide line.

**Grades**: every piece served (a roll is one order) is graded Excellent /
Good / Poor / Bad from the four timed beats, wasabi, the tsume (see below),
freshness since the cut, and hygiene (unwashed
hands, a dirty board, soap during service, an unwiped knife, the wet
cloth taken up with the piece's neta or rice in hand); the grade
and small icons for what to improve appear above the customer. The grade
decides how much more they order: a customer comes in with three orders in
mind, an Excellent piece brings one more (up to six), a Poor one one fewer,
and after a Bad one they order no more. A piece that is not what was
ordered is sent back ("Not my order") and made again. A bonito order with
no part named is two pieces, back and belly, one after the other.

**Tsume** (the shop's way): the anago and the hamaguri nigiri get a
little tsume, no wasabi. With the piece finished (on the fingers or on
the geta), pinch the brush by its handle from the tsume pot on the
counter right of the board, give the piece one short stroke, and let go
(the brush goes back into its pot); the neta takes a dark gloss. Let go on
the geta without it, the piece waits there for the brush and is served once
it is on; a fist held over the geta for a second sends it as it is. Served
without it (or with tsume on anything else) the piece loses 10 points and
shows the tsume mark. In practice mode, Tab does it.

**Kuruma-ebi** (the shop's way): the case holds them live, and each order
says boiled or raw. Take one from the case with either hand and let go
over the board. Boiled: a bamboo skewer lies in line behind its tail;
pinch the skewer's flat end and push it away along the belly (it keeps
the prawn straight). Take it by the skewer and let go over the pot of
water kept on the boil on the counter left of the board; after about ten
seconds a Ready sign comes up over the pot: take it out by the skewer and
let go over the bowl of ice water beside the pot (nearer the board) to
firm it; after a few seconds (a soft chime) take it out onto the board and
draw the skewer back out toward you. Raw: no skewer, no pot.
Then, either way, peel it: the left hand pinches the body, the right hand
pinches the head and pulls it away with the shell (the tail fan stays
on). A pinch with the left hand takes it onto your fingers, and the nigiri
goes on as usual. Boiled well short of ten seconds (raw in the middle) or
well past it (tough), the piece loses 5 or 15 points and shows the pot
mark. In practice mode, Tab does each step; 7 on the prawn orders it
boiled and raw by turns.

**No money**: this is a simulator, not a management game. There are no
prices or bills, and the check (お勘定) is done by a cashier,
off-screen: when the customer has had the last piece they say "Thank you!"
and walk out by the entrance, and the next customer comes in there. Each
one slides the entrance's lattice door open, steps through and shuts it
behind them, with its rattle.

**The end of a stage**: when the last customer has left, the noren comes in
by itself and the results on the board over the telephone are final (a word
over the counter says so, with the points): the pieces served, how many of
each grade, and the points. Point at the phone and pinch to go on: the next
stage after a clear, the same one again otherwise.

**Hygiene**: every piece leaves rice and fish oil on your hands; after five
they need washing. Moving a dish also makes that hand need washing. Wipe the
board with the wet cloth after serving, then wash the cloth at the sink,
which washes your hands too. The shop's order is neta in hand, tezu, rice,
shaping, serving, and only then the cloth: taking the cloth up while the
piece's neta or rice is in hand costs that piece 5 hygiene points, and the
master says "Not with neta in hand: wipe after serving". Everything a hand can act on is marked with a
soft ring; mistakes flash amber.

Debug overlay: add `?debug=1` to the URL to show station names and a status
panel (hands, hygiene, order, piece). During `npm run dev` the D key toggles
it and the O key opens the bar with clean hands. Neither key exists in
production builds, and nothing shows without the flag.

The game is worked with the hands alone (hand tracking). With controllers in
hand and no hands seen, a word in front of you says so. The desktop emulator
comes up standing (eyes at 1.6 m, hands at chest height) with controllers, so
in `npm run dev` it is set up at the start for this bar: hands, eyes at the
seated height looking down at the board, both hands resting over it (its
input mode button, the hand icon, still switches back and forth).

Practice mode (desktop emulator, `npm run dev` only): press P in the running
app to play from the keyboard. Dragging the mouse looks around, T turns
around (the view blinks and the bar turns half round, standing in for
turning round on the stool), and each number or letter key performs one
step of the work, from the opening wash through the saku, the knife and the
nigiri to serving; the keys are listed on a small panel in view. At the
sink: 1 soap, 2 wash, 3 towel; C takes the cloth, V wipes the board, B
rinses the cloth. For the
case: 4 takes what was ordered, 5 takes the selected neta, 6 (Shift+6 back)
steps through the neta, 7 makes the customer order the selected one, 8
restocks the whole case, and R puts a wrong saku back. K takes the knife, X
cuts along the line, W wipes the blade and E puts the knife back into its
rack; N takes the slice, J is the tezu, Y the wasabi, H brings the hands
together, F rolls the piece over and G turns it half round. Shift+K changes
hands (left- or right-handed; before the bar opens), and Tab does
whatever the master is asking for. For a gunkan, Space squeezes the rice, H sets it on the board, Z wraps a nori strip round it (the right index finger holding its end), and 4
on a sea urchin or salmon roe order puts the topping on. For an inari, 4
takes a pouch, H fills it and Space folds it shut on the beat. For a roll,
Z lays the nori on the mat, U spreads the rice, 4 lays the next filling, I
rolls, Space squeezes, Tab lifts the roll off the mat onto the board, and X
(knife in hand) makes the next cut. A key only
moves the emulated hands to a place and makes the gesture there; the game
judges it exactly as it judges real hands, so mistakes still count. The timed
gestures happen when you act: hold L to reach into the rice tub and let go on
the beat (Shift+L puts the rice back), and press Space on the beat for each of the three touches. M
carries the finished piece to the geta, and M again lets go: it is served. S sends a piece that waits on the
geta for its tsume without it. On the phone: Shift+7 chooses the card's
first line (go on), Shift+5 opens every stage and steps the stage in the
Settings, and Shift+0 starts it. Press P again to hand control back to the
emulator. The \` key turns on shaky hands (Shift+\` with another seed): the
hands wobble and now and then the headset loses one for a moment, more often
with the hands together, to try the game against hand tracking without a
headset. Shift+D wears the edge down to nearly nothing, to try a dull knife
(strokes catch at random; draw again).

**Hand tracking**: Meta's hand design guides set the tolerances. A hand the
headset loses for under 0.4 s keeps its pose and grip (`LOST_GRACE_MS` in
`src/hand-reader.ts`), so one hand briefly hiding the other while shaping a
piece does not drop it. The knife stays in hand for up to a second after the
hand is lost, and the saku counts as held for a second after the left hand
lifts or is hidden. The knife, and the piece lying in a hand, follow the hand
with its tremble taken out (`src/steady.ts`). With a saku or a roll waiting to be cut, the knife also points mostly the way of the cut, whichever way the wrist swings (`KNIFE_AIM`). With no vibration in the hands, every take, put
down, press and result has a short synthesized sound (`src/sfx.ts`).

**Eye tracking (Meta VR Glasses)**: on a device that tracks the eyes, what
is pointed at (the telephone) can also be chosen by looking at it and
pinching, with either empty hand.
It glows while looked at, as when pointed at. A
pinch that takes something up at hand (a neta)
is work, not a choice (`src/gaze.ts`). Quest 3 and 3S have no eye tracking:
there, only pointing. The glasses' view is narrower (37° to each side, 25°
up, 43° down): looking down at the board, the case's two ends, the knife,
the cloth and the rice tub are outside it, and the head turns to
them. To try the glasses in the emulator, set `dev.emulator.device` in
`iwsdk.config.json` to `metaVRGlasses` (it is `metaQuest3`).

## Project layout

| Path | Purpose |
| --- | --- |
| `iwsdk.config.json` | Project authority: active scene, asset/component modules, XR and world features |
| `src/index.ts` | App entry point: `World.create()` and system registration |
| `src/stage.ts` | The nigiri stages: worlds and steps, each stage's menu, the points and the clear line, which stages are open (kept in the browser) |
| `src/menu.ts` | The menu and the neta case: every item, how it is used, which hand takes it, how many pieces a block or tray gives, its look, and the case order |
| `src/place-system.ts` | Where the chef sits: the bar fitted to the player |
| `src/restart-tag-system.ts` | The small tag beside the board: fit the bar to me, start again, leave VR |
| `src/phone-system.ts`, `src/phone-book-system.ts` | The telephone and its card: the way on after a stage, and the settings (stage, hands, guide language, display) |
| `src/office-system.ts` | The office corner: pointing at the phone, and the stage's results on the board over it |
| `src/guide-card-system.ts`, `src/guide-words.ts` | The guide card of stage 1-1 and its words, in Japanese and English |
| `src/master-system.ts` | The master: his words for the next step and for a mistake, and the see-through hands |
| `src/handedness.ts` | Left- or right-handed: the counter mirrored for a left-handed chef |
| `src/knife-hold.ts` | How a knife is taken and held: through the fist, turning with the wrist, its blade laid to the cut near the line |
| `src/knife-rack.ts` | The knife rack at the waist |
| `src/cutting-system.ts` | The knife, the saku on the board and the slice cut from it |
| `src/piece-system.ts`, `src/assembly/` | A piece from the rice to the geta: nigiri, gunkan, inari and rolls |
| `src/steady.ts` | Takes the hand's tremble out of what it holds (the knife, the piece) |
| `src/tsume-system.ts` | The tsume pot and its brush on the counter right of the board |
| `src/prawn-system.ts` | The kuruma-ebi to order: on the board, the skewer, the pot on the boil, the ice water, peeling, onto the fingers |
| `src/hygiene-system.ts`, `src/soap-system.ts` | Washing the hands, the soap, the towel, the wet cloth and the board |
| `src/tap-system.ts` | The sink's tap: the lever over the spout opens and shuts it, the water and its sound; everything washed there asks `tap.wash()` (`src/game-state.ts`) |
| `src/customer-system.ts`, `src/scoring.ts` | The customers and their orders; how a served piece is graded |
| `src/tuning.ts` | Every gameplay number: timings and tolerances |
| `src/day-tally.ts` | The stage's results: the pieces served and how many of each grade (shown on the board by the telephone; there is no money) |
| `src/layout.ts` | Every bar dimension (counter depths, aisle width, heights, the reach model); run `npm run layout` after editing |
| `src/assets.ts` | Asset catalog shared by the runtime and the editor |
| `src/components.ts` | Component catalog shared by the runtime and the editor |
| `src/scene-assets/` | 3D models built in code (no external model files) |
| `public/scenes/` | Scene composition (JSON) |
| `public/ui/` | UI panels (`.uikitml`) |

## Design constraints

- All in-game text is English, except the menu board's plaques (Japanese,
  as in a real shop; the shop owner's choice), the guide card (Japanese or
  English) and the Leave VR line.
- No real company, brand, or product names.
- No external 3D models, images, audio, or fonts; geometry is built from
  primitives in code.
- Targets 60 fps or better on a Meta Quest headset.
- Every asset is tracked in [CREDITS.md](CREDITS.md).

## Built with

- [IWSDK (Immersive Web SDK)](https://iwsdk.dev), Meta's WebXR framework
- Three.js, Vite, TypeScript

## License

[MIT](LICENSE). Files generated from IWSDK templates include a copyright notice
from Meta Platforms, Inc.

---

by fifteen
