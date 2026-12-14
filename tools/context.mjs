// Fullerenes 0.1.4 omits Node ES modules from its JavaScript extension list.
// Register them in this process before loading the CLI and its file walker.
import { DEFAULT_EXTENSIONS, EXTENSION_MAP } from "../node_modules/fullerenes-core/dist/types.js";

EXTENSION_MAP[".mjs"] ??= "javascript";
if (!DEFAULT_EXTENSIONS.includes(".mjs")) DEFAULT_EXTENSIONS.push(".mjs");
if (process.argv[2] === "index") {
  // Keep the agent prompt small instead of regenerating three instruction files.
  const { indexProject } = await import("fullerenes-core");
  const result = await indexProject(".", {
    incremental: !process.argv.includes("--full"),
    concurrency: 2,
  });
  console.log(result);
} else {
  await import("../node_modules/fullerenes/dist/cli.js");
}
