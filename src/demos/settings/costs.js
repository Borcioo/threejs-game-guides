/** What a level costs on this very computer. */

/** How long one turn of a level is, in frames, how many of them don't count, and how often all levels take their turn. */
const [FRAMES, WARM, ROUNDS] = [30, 12, 3];
const middle = (values) => values.sort((a, b) => a - b)[values.length >> 1] ?? null;

/**
 * `use(name)` switches to a level, `frame()` draws one picture and gives the milliseconds that the card took, or null.
 * The levels take turns: whatever else the computer is doing hits all of them, not only the last one.
 */
export async function measure(names, use, frame, tell) {
  const times = Object.fromEntries(names.map((name) => [name, []]));
  for (let round = 0; round < ROUNDS; round++) for (const [i, name] of names.entries()) {
    tell((round * names.length + i) / (ROUNDS * names.length));
    use(name);
    for (let n = 0; n < FRAMES; n++) {
      const time = await frame();
      if (n >= WARM && time !== null) times[name].push(time);
    }
  }
  return Object.fromEntries(names.map((name) => [name, middle(times[name])]));
}
