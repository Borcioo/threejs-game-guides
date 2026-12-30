/** Packs each folder of `skills/` with the demo code it refers to into `public/skills/<name>.zip`. Runs before every build. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { crc32 } from "node:zlib";

/** Skill, and the demo whose files it carries as `reference/`. Of several demos each keeps its folder, as they use files of each other. */
const REFERENCES = {
  "threejs-antialiasing": ["src/demos/edges", "src/demos/settings"],
  "threejs-clouds-and-haze": "src/demos/clouds",
  "threejs-draw-order": "src/demos/order",
  "threejs-far-terrain": "src/demos/farland",
  "threejs-frame-time": "src/demos/frames",
  "threejs-graphics-settings": ["src/demos/settings", "src/demos/effects"],
  "threejs-grass": "src/demos/grass",
  "threejs-level-of-detail": "src/demos/detail",
  "threejs-many-lamps": "src/demos/lamps",
  "threejs-miniature-map": "src/demos/map",
  "threejs-rivers-and-roads": "src/demos/laying",
  "threejs-realistic-sea": "src/demos/sea",
  "threejs-texture-depth": "src/demos/depth",
};

/** A zip without compression: a header and the bytes for each file, then a list of them all. */
function zip(files) {
  const [parts, list] = [[], []];
  let offset = 0;
  for (const { name, data } of files) {
    const title = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // version needed
    common.writeUInt16LE(0x0800, 2); // names are UTF-8
    common.writeUInt16LE(0x21, 8); // 1 January 1980, so that equal content gives equal files
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(title.length, 22);
    parts.push(Buffer.from("PK\x03\x04", "latin1"), common, title, data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    list.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, tail, title);
    offset += 30 + title.length + data.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

mkdirSync("public/skills", { recursive: true });
for (const skill of readdirSync("skills")) {
  const files = [{ name: `${skill}/SKILL.md`, data: readFileSync(`skills/${skill}/SKILL.md`) }];
  const demo = REFERENCES[skill];
  for (const folder of demo ? [demo].flat() : []) for (const name of readdirSync(folder).sort()) {
    const place = Array.isArray(demo) ? `${folder.split("/").at(-1)}/${name}` : name;
    files.push({ name: `${skill}/reference/${place}`, data: readFileSync(`${folder}/${name}`) });
  }
  files.push({ name: `${skill}/LICENSE`, data: readFileSync("LICENSE") });
  writeFileSync(`public/skills/${skill}.zip`, zip(files));
  console.log(`${skill}.zip: ${files.length} files`);
}
