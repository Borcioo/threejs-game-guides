/** A table with bars, as HTML. The page uses it for our numbers, the demo for those of the reader's computer. */
const COLUMNS = [
  { key: "time", title: "Graphics card", unit: " ms", digits: 2 },
  { key: "error", title: "Error", unit: "", digits: 1 },
  { key: "flicker", title: "Flicker", unit: "", digits: 1 },
];

/** `rows`: `{ name, time, error, flicker }`; what is null was not measured. */
export function chart(rows, caption) {
  const most = Object.fromEntries(COLUMNS.map(({ key }) => [key, Math.max(...rows.map((row) => row[key] ?? 0), 1e-6)]));
  const cell = (row, { key, unit, digits }) => {
    if (row[key] === null) return "<td>not told</td>";
    const text = row[key].toFixed(digits) + unit;
    return `<td><span class="bar" style="--part:${(row[key] / most[key]).toFixed(3)}"></span><span class="number">${text}</span></td>`;
  };
  return `<table class="bars"><caption>${caption}</caption><thead><tr><th scope="col">Method</th>${COLUMNS.map(({ title }) => `<th scope="col">${title}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr><th scope="row">${row.name}</th>${COLUMNS.map((column) => cell(row, column)).join("")}</tr>`).join("")}</tbody></table>`;
}
