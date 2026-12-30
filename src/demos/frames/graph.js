/** One column per frame: how long until the next one, and the share of processor and card. */
const [HIGH, TOP] = [84, 50];
const INK = { gap: "#ffffff38", cpu: "#ffb454", gpu: "#5ad1e0", line: "#ffffff80" };

export function graph(canvas) {
  const sheet = document.createElement("canvas");
  sheet.setAttribute("aria-hidden", "true");
  Object.assign(sheet.style, { position: "absolute", inset: "0 0 auto 0", width: "100%", height: `${HIGH}px`, pointerEvents: "none", background: "#0009" });
  canvas.after(sheet);
  const ink = sheet.getContext("2d");
  return (frames) => {
    const ratio = Math.min(2, devicePixelRatio);
    const wide = sheet.clientWidth;
    if (sheet.width !== Math.round(wide * ratio)) [sheet.width, sheet.height] = [Math.round(wide * ratio), Math.round(HIGH * ratio)];
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink.clearRect(0, 0, wide, HIGH);
    const step = wide / 240;
    const y = (ms) => HIGH - (HIGH * Math.min(TOP, ms)) / TOP;
    frames.forEach(({ gap, cpu, gpu }, i) => {
      const x = wide - (frames.length - i) * step;
      const bar = (ms, color, from, share) => {
        ink.fillStyle = color;
        ink.fillRect(x + from * step, y(ms), share * step, HIGH - y(ms));
      };
      bar(gap ?? 0, INK.gap, 0, 0.94);
      bar(cpu, INK.cpu, 0, 0.47);
      bar(gpu ?? 0, INK.gpu, 0.47, 0.47);
    });
    ink.font = "11px system-ui, sans-serif";
    for (const ms of [16.7, 33.3]) {
      ink.fillStyle = INK.line;
      ink.fillRect(0, Math.round(y(ms)), wide, 1);
      ink.fillText(`${Math.round(1000 / ms)} fps`, 6, y(ms) - 4);
    }
    let x = wide - 8;
    for (const [name, color] of [["whole frame", "#ffffffb0"], ["graphics card", INK.gpu], ["processor", INK.cpu]]) {
      x -= ink.measureText(name).width;
      ink.fillStyle = color;
      ink.fillText(name, x, 14);
      x -= 14;
    }
  };
}
