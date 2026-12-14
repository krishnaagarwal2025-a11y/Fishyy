import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

const htmlFiles = [
  "index.html",
  "discover.html",
  "tracker.html",
  "insights.html",
  "sources.html",
  "profile.html",
];
const files = [
  ...htmlFiles,
  "style.css",
  "app.mjs",
  "shell.mjs",
  "preview.mjs",
  "theme.mjs",
  "sources.mjs",
  "matching.mjs",
];
const icons = new Set([
  "radar",
  "sliders-horizontal",
  "compass",
  "bookmark",
  "chart-no-axes-column",
  "layers",
  "search",
  "pencil",
  "scan-search",
  "loader",
  "list-checks",
  "shield-check",
  "mail",
  "bell",
  "plus",
  "download",
]);
await mkdir(".fishyy-assets/icons", { recursive: true });
for (const file of files) {
  if (file.endsWith(".html")) {
    const html = await readFile(file, "utf8");
    await writeFile(
      ".fishyy-assets/" + file,
      html.replaceAll("InternRadar", "Fishyy"),
    );
    continue;
  }
  await copyFile(file, ".fishyy-assets/" + file);
}
for (const file of [...htmlFiles, "app.mjs", "shell.mjs", "preview.mjs"]) {
  const source = await readFile(file, "utf8");
  for (const [, icon] of source.matchAll(/\/icons\/([a-z-]+)\.svg/g))
    icons.add(icon);
}
for (const name of icons)
  await copyFile(
    "node_modules/lucide-static/icons/" + name + ".svg",
    ".fishyy-assets/icons/" + name + ".svg",
  );
