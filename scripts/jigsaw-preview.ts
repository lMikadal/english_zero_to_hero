// `pnpm jigsaw:preview [outDir]` (inside the container; default outDir: jigsaw-preview/, git-ignored).
// Writes week-NN.svg (the picture) and week-NN-pieces.svg (the picture with the nine piece outlines) for every valid file
// in content/jigsaw/, coloured with the DARK theme values read from src/app/globals.css. For judging pictures by eye only:
// the app draws them with the CSS variables. Rules: src/lib/jigsaw/preview.ts. Invalid files are reported, not drawn.
import fs from "node:fs";
import path from "node:path";
import { formatProblem, readContent } from "../src/lib/content/loader";
import { darkThemeColors, piecesSvg, pictureSvg } from "../src/lib/jigsaw/preview";

const outDir = path.resolve(process.cwd(), process.argv[2] ?? "jigsaw-preview");
const colors = darkThemeColors(fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8"));
const { pictures = [], problems } = readContent(path.join(process.cwd(), "content"));
for (const p of problems.filter((p) => p.file.includes("/jigsaw/"))) console.error(`ERROR ${formatProblem(p)}`);
fs.mkdirSync(outDir, { recursive: true });
for (const { picture } of pictures) {
  const name = `week-${String(picture.week).padStart(2, "0")}`;
  fs.writeFileSync(path.join(outDir, `${name}.svg`), pictureSvg(picture, colors));
  fs.writeFileSync(path.join(outDir, `${name}-pieces.svg`), piecesSvg(picture, colors));
  console.log(`${path.join(outDir, name)}.svg and -pieces.svg: ${picture.title.en} / ${picture.title.th}, ${picture.shapes.length} shapes`);
}
if (pictures.length === 0) console.log("no valid picture in content/jigsaw/");
