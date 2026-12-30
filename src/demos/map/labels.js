/** Names as real text over the picture: sharp at any size, and they can be clicked and read aloud. */
export function makeLabels(canvas, places, onPick) {
  const layer = document.createElement("div");
  Object.assign(layer.style, { position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" });
  canvas.after(layer);
  const labels = places.map((place) => {
    const label = document.createElement("button");
    label.type = "button";
    label.textContent = place.name;
    Object.assign(label.style, { position: "absolute", left: 0, top: 0, margin: 0, padding: "2px 7px", border: 0, borderRadius: "3px", background: "#14100ccc", color: "#fff", font: "600 12px/1.4 system-ui, sans-serif", whiteSpace: "nowrap", cursor: "pointer", pointerEvents: "auto", transition: "opacity 0.15s" });
    label.addEventListener("click", () => onPick(place.id));
    const pin = document.createElement("span");
    Object.assign(pin.style, { position: "absolute", left: 0, top: 0, width: "1px", height: "22px", background: "#fff" });
    layer.append(pin, label);
    return { place, label, pin };
  });
  /** `spotOf(place)` gives `{ u, v, isHidden }`, shares of the picture from the left upper corner. */
  return (spotOf) => {
    const { clientWidth: wide, clientHeight: high } = layer;
    const taken = [];
    // The nearest first: they have the first choice.
    const spots = labels.map((each) => ({ ...each, ...spotOf(each.place) })).sort((a, b) => b.v - a.v);
    for (const { label, pin, u, v, isHidden } of spots) {
      const [w, h] = [label.offsetWidth, label.offsetHeight];
      const [x, y] = [u * wide, v * high];
      const box = [x - w / 2, y - 22 - h, x + w / 2, y - 22];
      const isOut = u < 0 || u > 1 || v < 0 || v > 1;
      const isTaken = taken.some((other) => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3]);
      if (!isOut && !isTaken) taken.push(box);
      label.style.transform = `translate(${Math.round(box[0])}px, ${Math.round(box[1])}px)`;
      pin.style.transform = `translate(${Math.round(x)}px, ${Math.round(y - 22)}px)`;
      for (const { style } of [label, pin]) {
        style.visibility = isOut || isTaken ? "hidden" : "visible";
        style.opacity = isHidden ? 0.45 : 1;
      }
    }
  };
}
