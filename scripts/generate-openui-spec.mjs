// Regenerates src/lib/openui-library-spec.json from the actual corridor
// OpenUI library (single source of truth) so the prompt spec can never
// drift from the components the Renderer has registered.
// Run with: npm run openui:spec
import { writeFileSync } from "node:fs"
import { corridorOpenUILibrary } from "../src/lib/openui-corridor.tsx"

const spec = corridorOpenUILibrary.toSpec()
const out = new URL("../src/lib/openui-library-spec.json", import.meta.url)
writeFileSync(out, JSON.stringify(spec, null, 2) + "\n")
console.log(
	`Wrote src/lib/openui-library-spec.json (${Object.keys(spec.components ?? {}).length} components, root=${spec.root})`,
)
