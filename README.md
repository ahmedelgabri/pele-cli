# pele-cli

Validate Mermaid diagrams and render them to themeable SVG with [Pele](https://pele.run), without a browser.

## Install

```sh
npm install -g @ahmedelgabri/pele-cli              # Node 22.4 or later
nix profile install github:ahmedelgabri/pele-cli   # or Nix
nix run github:ahmedelgabri/pele-cli -- --help     # or run it without installing
```

The command is `pele`. In a flake, add the input `github:ahmedelgabri/pele-cli` and use `packages.${system}.default`. Don't make its `nixpkgs` follow yours: the dependency hash depends on this repository's pnpm version.

## Contents

- [Usage](#usage)
- [Errors and CI](#errors-and-ci)
- [Themes](#themes)
- [Math and icons](#math-and-icons)
- [Markdown with images](#markdown-with-images)
- [Options](#options)
- [Development](#development)
- [Releasing](#releasing)

## Usage

```sh
pele check docs/*.md              # validate every diagram, exit 1 on errors
pele render diagram.mmd           # writes diagram.svg
pele render api.mmd --monospace members,attributes
pele render README.md -o assets   # writes assets/README-1.svg, README-2.svg, ...
cat flow.mmd | pele render > flow.svg
pele types                        # diagram types Pele supports
```

Inputs are `.mmd` and `.mermaid` files, ` ```mermaid ` blocks in `.md` and `.markdown` files, or stdin. Markdown fences can be indented up to three spaces or nested in blockquotes. Pele supports every diagram type built into Mermaid 12.1.0, but not plugins such as ZenUML.

## Errors and CI

Errors point at the line and column in the input file, including inside Markdown:

```
docs/guide.md:42:11: syntax error in sequence diagram
  Parse error on line 3:
  ...
1 invalid diagram of 4
```

Exit codes: `0` valid, `1` invalid diagrams, `2` usage or file errors. `render` still writes the valid diagrams.

`--format github` prints [workflow annotations](https://docs.github.com/actions/reference/workflow-commands-for-github-actions), so errors show on the pull request lines. It's the default when `GITHUB_ACTIONS=true`, so in a workflow this is enough:

```yaml
- run: npx -y @ahmedelgabri/pele-cli check README.md docs/*.md
```

`--format json` prints the diagram count, every error, and the files written, on stdout. Each error includes Pele's `type` and Mermaid's `mermaidType`, such as `flowchart` and `flowchart-v2`. Both are `null` if detection fails.

## Themes

Pele's SVG takes its colors from the page around it. To make a file that keeps its colors anywhere, embed a theme:

- `--theme light|dark|auto`: pele.run's palettes, with a background. `auto` follows the viewer's color scheme.
- `--css <file>`: your own [`--pele-*` variables](https://pele.run/theming), applied after the theme.

Pass Mermaid settings directly as a JSON object with `--config theme.json`. For example, to set two pie chart colors:

```json
{"themeVariables": {"pie1": "#205ea6", "pie2": "#bc5215"}}
```

Use `--monospace` to select class `members`, ER `attributes`, TreeView `files`, or sequence `messages`. Set the font with `--font-family-mono`.

For inline SVGs, use a unique `--id-prefix` per command (ASCII letters, digits, underscores and hyphens). With multiple diagrams, `--id-prefix chart` produces `chart-1`, `chart-2`, ... in input order.

## Math and icons

Try the [π](examples/math.mjs) and [circle](examples/icons.mjs) resolvers from the repository root:

```sh
printf '%s\n' 'flowchart LR' '  A["$$\pi$$"] --> B["fa:fa-circle"]' |
  pele render --math-resolver ./examples/math.mjs --icon-resolver ./examples/icons.mjs > diagram.svg
```

Both `check` and `render` accept either flag or both. Pass a local `.mjs`, `.js` or `.cjs` file by absolute path or relative to the working directory. Import any npm packages inside that file.

**Use only trusted modules.** They run with your Node permissions, and Pele inserts their markup directly into the SVG. Never insert untrusted input into markup. Only CLI flags can load modules, not diagrams or `--config`.

Default-export a synchronous function. For asynchronous setup, use top-level `await` in an ES module.

- `--math-resolver`: `(tex, size)` receives the text inside `$$...$$` and the font size in pixels. Return `{svg, width, height}` or `{html, width, height}` with positive dimensions in pixels. Prefer SVG for standalone files.
- `--icon-resolver`: `(name)` receives an icon name such as `fa:fa-circle`. Return an SVG fragment for a 24 × 24 view box.

Return `null` or `undefined` to use Pele's default for that expression or icon. Without a math resolver, the TeX stays visible. See [Pele's math API](https://pele.run/api#math) for typesetting details.

## Markdown with images

For places that can't render Mermaid, such as a static site or a package README:

```sh
pele render docs/guide.md -o assets --markdown-out site/guide.md
```

`site/guide.md` is a copy of the guide with each diagram replaced by `![<type> diagram](../assets/guide-1.svg)`. Each diagram's source is saved next to its SVG as `.mmd`. Diagrams Pele rejects stay as code. The copy keeps the original indentation and blockquote markers. If two outputs share a path, or an output would overwrite an input (including configuration, CSS and resolver files), the command exits with code `2` before writing anything.

## Options

| Option                                              | Commands      | Description                                                            |
| --------------------------------------------------- | ------------- | ---------------------------------------------------------------------- |
| `-o, --out-dir <dir>`                               | render        | Write SVGs here instead of next to each input                          |
| `--theme light\|dark\|auto`                         | render        | Embed a color theme ([Themes](#themes))                                |
| `--css <file>`                                      | render        | Embed your own CSS after the theme                                     |
| `--markdown-out <file>`                             | render        | Write a Markdown copy with images ([details](#markdown-with-images))   |
| `--format text\|json\|github`                       | check, render | How errors are reported ([Errors and CI](#errors-and-ci))              |
| `--config <file>`                                   | check, render | Mermaid configuration as JSON ([example](#themes))                     |
| `--math-resolver <file>`                            | check, render | Typeset math with trusted [JavaScript](#math-and-icons)                |
| `--icon-resolver <file>`                            | check, render | Draw icons with trusted [JavaScript](#math-and-icons)                  |
| `--id-prefix <prefix>`                              | check, render | Prefix SVG IDs and enable Sankey gradients                             |
| `--monospace <list>`                                | check, render | Comma-separated `members`, `attributes`, `files`, `messages`           |
| `--max-width <px>`                                  | check, render | Available width; narrow widths rearrange the layout                    |
| `--no-auto-direction`                               | check, render | Keep the source direction (needs `--max-width`)                        |
| `--direction-breakpoint <px>`                       | check, render | Width below which layouts may turn vertical (640; needs `--max-width`) |
| `--no-responsive`                                   | check, render | Fixed pixel size instead of shrinking to fit                           |
| `--font-family <font>`, `--font-family-mono <font>` | check, render | Label fonts (`sans-serif`, `monospace`)                                |
| `--font-size <px>`                                  | check, render | Base font size (16)                                                    |
| `--padding <px>`                                    | check, render | Space around the diagram                                               |
| `--now <date>`                                      | check, render | Reference time, for reproducible Gantt charts                          |
| `--limit <chars>`, `--output-limit <chars>`         | check, render | Max source and SVG length (50000, 4000000)                             |
| `--max-edges <n>`                                   | check, render | Max flowchart and agentflow edges (5000)                               |
| `--no-links`, `--no-images`                         | check, render | Drop links or images                                                   |
| `--link-schemes <list>`, `--image-schemes <list>`   | check, render | Allowed URL schemes, comma-separated                                   |
| `--link-rel <value>`                                | check, render | `rel` attribute of links (`noopener`)                                  |
| `-h, --help`, `-v, --version`                       |               | Help, or the pele-cli and Pele versions                                |

Defaults are in parentheses. The rows from `--config` down map to Pele's [`RenderOptions`](https://pele.run/api#renderoptions). A flag that would have no effect, such as `--theme` with `check` or `--link-rel` with `--no-links`, is an error.

Without a browser, Pele estimates label widths, so labels in an unusually wide or narrow font may not fit their shapes exactly.

## Development

The Nix dev shell (`nix develop`, or direnv) provides Node and pnpm. The tests need Node 24 or later.

```sh
pnpm install
pnpm run check      # Oxlint with type checking, Oxfmt, unit and e2e tests
pnpm run typecheck  # standalone tsc, also used for the build
pnpm run test:e2e   # packs and installs the tarball, then tests the installed `pele`
nix build           # the Nix package, in ./result
```

- `check` uses Oxlint with tsrs for lint and type diagnostics in one pass. If you change lint ignores or TypeScript includes, compare `pnpm exec oxlint --debug=files` with `pnpm exec tsc --listFilesOnly` to keep every project TypeScript file covered.
- The e2e theme tests check colors in a headless Chromium-based browser. Set `PELE_E2E_BROWSER` to choose one; without a browser they are skipped.
- Each `e2e/fixtures/cases/<case>/` has input files and an `expected.json` with the expected errors and outputs. `e2e/fixtures/types/` has one diagram per Pele type.
- After a lockfile change, verify the production dependency hash with `nix build --no-link .#default.pnpmDeps` and repeat with `--rebuild` to check a cached result. On a mismatch, update `pnpmDeps.hash` in `flake.nix` with the `got:` hash. Dev-only changes can leave it unchanged.

## Releasing

1. Bump `version` in `package.json`, commit and push to `main`. Wait for CI to pass. This does not publish the package.
2. Tag that commit `v<version>` and push the tag. The [Publish workflow](.github/workflows/publish.yml) checks the version, builds and tests the package, publishes to npm, then creates the GitHub release from the commit subjects since the previous tag.

The npm [trusted publisher](https://docs.npmjs.com/trusted-publishers) must match `ahmedelgabri/pele-cli`, workflow `publish.yml`, environment `pele-cli-publishing`.
