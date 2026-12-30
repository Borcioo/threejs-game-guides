/** Which version of a thing is drawn, and how one goes over into the next. */

/** A thing leaves its version only when it is so much past the border. Without this it would flip back and forth when the camera sways. */
const SLACK = 0.08;
/** Seconds of a change. */
export const TURNS = 0.35;

/** How many pixels a thing of this height takes up. Distance alone is not enough: half the resolution or a longer lens change what one can see. */
export const pixelsOf = (height, away, fov, lines) => (height * lines) / (2 * Math.max(away, 0.01) * Math.tan((fov * Math.PI) / 360));

/** `borders`: from so many pixels on version 0, version 1 and so on; below the last one the coarsest. `now` is what is drawn so far. */
export function versionFor(pixels, borders, now, isCalm) {
  let version = borders.findIndex((border) => pixels >= border);
  if (version < 0) version = borders.length;
  if (now === null || !isCalm || version === now) return version;
  const border = borders[Math.min(version, now)];
  return Math.abs(pixels / border - 1) < SLACK ? now : version;
}

/** Keeps the version of each thing, and who is changing. */
export class Versions {
  constructor(count) {
    this.of = Array.from({ length: count }, () => ({ version: null, from: null, since: 0 }));
  }

  /** `isSeen`: whether it was in the last picture. What nobody saw changes at once. Returns whether anything but the share of a change is new. */
  put(i, version, now, isSoft, isSeen) {
    const own = this.of[i];
    let isNew = false;
    if (own.from !== null && now - own.since >= TURNS) {
      own.from = null;
      isNew = true;
    }
    if (version !== own.version && own.from === null) {
      if (isSoft && isSeen && own.version !== null) Object.assign(own, { from: own.version, since: now });
      own.version = version;
      isNew = true;
    }
    return isNew;
  }

  shareOf(i, now) {
    const { from, since } = this.of[i];
    return from === null ? 1 : Math.min(1, Math.max(0, (now - since) / TURNS));
  }
}
