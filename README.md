# `@cloudflare/think@0.8.0` Workers deploy failure (turndown / just-bash)

Minimal repro: a Worker that imports `@cloudflare/think`'s workspace tools fails
to deploy because a transitive `turndown` dependency runs a top-level
`require("@mixmark-io/domino")` that the Workers ESM runtime rejects.

## Versions

- `@cloudflare/think` 0.8.0
- `just-bash` 3.0.1 (transitive, via think)
- `turndown` 7.2.4 (transitive, via just-bash)
- `@cloudflare/vite-plugin` 1.39.0, `vite` 7.3.3, `wrangler` 4.95.0
- `compatibility_flags: ["nodejs_compat"]`, `compatibility_date 2026-02-24`

## Reproduce

```sh
npm install
npm run build      # succeeds
npm run show-bug   # prints the un-shimmed require that's baked into the worker bundle
```

`show-bug` output (the bug, baked into the built worker):

```
dist/think_turndown_workers_repro/index.js:10460:    var domino = require("@mixmark-io/domino");
dist/think_turndown_workers_repro/index.js:10467:var HTMLParser = canParseHTMLNatively() ? root.DOMParser : createHTMLParser();
```

`npm run deploy` then fails at Cloudflare's version validation (it runs the
module's top level):

```
✘ [ERROR] ... failed.
  Uncaught ReferenceError: require is not defined
    at ... in createHTMLParser
   [code: 10021]
```

## Root cause

```
@cloudflare/think/tools/workspace.js   import { Bash } from "just-bash"   (static, top-level)
        -> just-bash "html-to-markdown" builtin   import IE from "turndown"
        -> turndown ESM module-init:
             var HTMLParser = canParseHTMLNatively() ? window.DOMParser : createHTMLParser();
             function createHTMLParser(){ require("@mixmark-io/domino") }
```

A Worker has no `window`, so `canParseHTMLNatively()` is false and turndown
takes the `require` branch. In a bundled ESM Worker `require` is not a runtime
global, and the vite-plugin build leaves this `require` un-shimmed, so it throws
at module load (deploy validation).

Notes:

- `nodejs_compat` is enabled and does not help: `require` is not a runtime
  global in a bundled ESM Worker, the bundler has to rewrite it.
- `@cloudflare/think@0.7.3` had no `just-bash` dependency, so it deployed fine.
- Neither Think's core nor `@cloudflare/codemode` use `turndown`. It is reached
  only by just-bash's `html-to-markdown` shell builtin, which this Worker never
  invokes. Every Think agent still bundles it because `Think` imports the
  workspace tools via `createWorkspaceTools(ws, { bash })`.

## Current workaround

Alias `turndown` to a no-op stub in the build so its module-init `require` never
ships:

```ts
// vite.config.ts -> resolve.alias
turndown: "/abs/path/to/turndown-stub.ts"
```

```ts
// turndown-stub.ts (Workers-safe, no top-level require)
export default class TurndownService {
  constructor(_options?: object) {}
  turndown(input: string): string { return input; }
  addRule(): this { return this; }
  use(): this { return this; }
  escape(text: string): string { return text; }
}
```
