// Minimal repro of the @cloudflare/think@0.8.0 Workers deploy failure.
//
// `@cloudflare/think`'s workspace tools statically import `just-bash`, whose
// `html-to-markdown` builtin imports `turndown`. turndown's ESM build picks its
// HTML parser at MODULE LOAD: `window.DOMParser` in a browser, else
// `require("@mixmark-io/domino")`. A Cloudflare Worker is neither (no `window`),
// so it takes the `require` branch. In a bundled ESM Worker `require` isn't a
// runtime global, and the @cloudflare/vite-plugin build leaves it un-shimmed, so
// `wrangler deploy` fails validation at module init with:
//
//   Uncaught ReferenceError: require is not defined
//     at ... in createHTMLParser
//
// Every Think agent imports this exact module: `Think` calls
// `createWorkspaceTools(this.workspace, { bash: this.workspaceBash })` to build
// the default read/write/edit/find/grep/bash file tools. So any Think-based
// Worker built with the vite plugin hits this, even if it never uses the bash
// tool. Neither Think's core nor @cloudflare/codemode actually call turndown.
import { createWorkspaceTools } from "@cloudflare/think/tools/workspace";

export default {
  fetch(): Response {
    return new Response(`workspace tools loaded: ${typeof createWorkspaceTools}`);
  },
};
