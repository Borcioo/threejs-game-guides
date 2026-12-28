/**
 * What the wind makes of the sea. `character` goes into the bake, everything else is a uniform.
 * So a change of wind costs one new texture and no new shader.
 */
export const WINDS = {
  /** The rest of a wind far away: long, low, smooth waves. */
  calm: {
    character: { falls: 2.45, aligned: 5, sharp: 0.55 },
    layers: [[210, 0.017], [43, 0.021], [9.3, 0.026]], // side of the square in meters, how steep its waves are
    surf: { height: 0.38, runUp: 0.2, reach: 0.8, more: 0 },
    caps: { from: 1, full: 2, gusts: 1, share: 0 }, // white crests out at sea
  },
  breeze: {
    character: { falls: 2, aligned: 1, sharp: 1 },
    layers: [[173, 0.048], [39, 0.1], [8.7, 0.13]],
    surf: { height: 0.62, runUp: 0.3, reach: 1, more: 0 },
    caps: { from: 0.36, full: 0.8, gusts: 0.5, share: 0.75 },
  },
  /** Short crests that run across each other and break everywhere. */
  storm: {
    character: { falls: 2.15, aligned: 0.8, sharp: 1.2 },
    layers: [[270, 0.082], [52, 0.125], [10.1, 0.16]],
    surf: { height: 1.5, runUp: 0.5, reach: 1.9, more: 0.25 },
    caps: { from: 0.07, full: 0.32, gusts: 0.1, share: 0.95 },
  },
};
