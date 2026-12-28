---
name: threejs-rivers-and-roads
description: Generate rivers with natural bends and roads with limited slope and bend radius from a few points on a heightmap terrain, with dug beds, cut and fill, bridges and fords, for three.js games.
---

# Rivers and roads from a few points

A generator in plain JavaScript that changes a grid of heights, and a three.js scene that shows it. Written and tested with three.js r188.

`reference/` holds a complete working version. Read the file for the part you are working on before you write code; adapt it, don't retype it from memory. Guide with pictures and a live demo: https://borcioo.github.io/threejs-game-guides/guides/rivers-and-roads/

| File | Part |
|---|---|
| `reference/land.js` | demo terrain, reading heights, tools for lines, a heap for the searches |
| `reference/river.js` | valley, water level, bends, bed |
| `reference/road.js` | way, heights, crossings, earth |
| `reference/generate.js` | the order, plants and stones; `generate.worker.js` runs it in a worker |
| `reference/scene.js` | terrain, water, road and bridge meshes, pins to drag |

## Before you start

1. Find out how the project stores its terrain: grid or function, cell size, chunks, physics collider. Everything that reads heights has to get the changed ones, the collider too.
2. Ask for or choose width, depth, steepest slope and tightest bend. Take them from the vehicles or people that use the road.
3. Decide whether it runs once offline (save the heights) or while the game loads (in a worker).
4. List what must stay untouched, such as buildings and existing roads, and give those cells an infinite or high cost.

## Order of work

Look at a picture and at the numbers after each step.

1. Valley line, drawn on the bare land.
2. Bends, water level, bed, water mesh.
3. Way of the road, drawn on the bare land.
4. Heights and earth, shown as dug and heaped in two colors.
5. Bridges or fords, then plants and stones.

## Rules

- River first, then road. After any change of a river, lay the roads again.
- Seed every random choice. The same input has to give the same map.
- Valley: shortest path in which going up is dear (30 m along for 1 m up) and hollows are cheap.
- Bends grow by the rule of Howard and Knutson. All lengths in river widths, points half a width apart.
- What holds a point back (tightness, room, winding) is spread over its neighbors, or the line shakes.
- Bends fade on slopes from 2.5% and are gone at 7%.
- Water level: running minimum of the lowest ground from bank to bank, on the finished line.
- Bed: weighted mean of river points, never the nearest one alone. Deep outside a bend, a flat bar inside.
- Water mesh: the terrain's own squares at water level, with depth as an attribute. No ribbon.
- Road search: the state is cell and heading. Count every cell of a step, not only its end.
- Over water, the search sees the height that the road will have there.
- Arriving at a middle point with the wrong heading costs extra, or the road loops.
- Heights: middle between the two curves that keep the slope limit. Lifting to a cone keeps the limit too.
- Earth: clamp the ground between a falling bank (0.55) and a rising cut (0.9).
- No earth below a bridge or into the river, except for a ford.

## Falling water (not in the reference code)

- Pattern by the moment the water left the lip: `time - since`, with `since` as a vertex attribute. Never scroll a texture down.
- Clear water in the river's color plus thin white threads. A white texture with holes looks like paint.
- Three sheets of different speed, a few strips across for the view from the side, a dark wet sheet on the rock.
- Look at it in sun, shade and at night, from 3 m and from the side.

## Check before you finish

- Each water level is at most the one before it.
- The bed lies below the water at every point of the river. A road through it must not be a dam.
- Steepest slope and tightest bend of the finished road, against the limits.
- The ground under the middle of the road is at the height of the road, except on bridges.
- Highest bank and deepest cut. Above about 12 m, move a point or allow a steeper road.
- Several seeds, and points in awkward places: in the sea, on a peak, on both sides of a bend.
- The physics collider matches the picture: drive over bridge and ford.
