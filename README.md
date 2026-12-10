## Simularium repositories

This repository is part of the Simularium project ([simularium.allencell.org](https://simularium.allencell.org)), which includes repositories:

-   [simulariumIO](https://github.com/simularium/simulariumio) - Python package that converts simulation outputs to the format consumed by the Simularium viewer website
-   [simularium-engine](https://github.com/simularium/simularium-engine) - C++ backend application that interfaces with biological simulation engines and serves simulation data to the front end website
-   [simularium-viewer](https://github.com/simularium/simularium-viewer) - NPM package to view Simularium trajectories in 3D
-   [simularium-website](https://github.com/simularium/simularium-website) - Front end website for the Simularium project, includes the Simularium viewer

---

![Node.js CI](https://github.com/simularium/simularium-viewer/actions/workflows/ci.yml/badge.svg)

# Simularium Viewer

simularium-viewer is an NPM package to view simularium trajectories in 3D
https://www.npmjs.com/package/@aics/simularium-viewer

To use the viewer in your own project, see the [package README](packages/viewer/README.md).

---

## Repository layout

This repository is a [pnpm workspace](https://pnpm.io/workspaces).

| path              | contents                                                                         |
| ----------------- | -------------------------------------------------------------------------------- |
| `packages/viewer` | `@aics/simularium-viewer`, the package published to npm                           |
| `apps/testbed`    | An example app for trying the viewer out locally. It is not published.            |
| `/` (root)        | Workspace scripts and tooling shared by both (ESLint, Prettier, the release script) |

---

## Run the example app locally

You need Node (the version in `.nvmrc`) and [pnpm](https://pnpm.io/installation). The pnpm version is pinned by the `packageManager` field in `package.json`.

1. Run `pnpm install` to install the dependencies for the whole workspace.
2. Run `pnpm start`
3. Navigate to `http://localhost:8080`

This will run the example in `apps/testbed/src/`, demonstrating the viewer's functionality.

---

## Quick Start

Run these from the repository root with `pnpm <script>`.

| script            | comments                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| start             | runs the example app from `apps/testbed` at `localhost:8080`. It uses the viewer source directly, so changes to the viewer show up without a build. Uses the staging octopus server as backend |
| start:localserver | the same as `start`, with the example app pointed at a backend running locally                                                       |
| build             | build the viewer with Vite into `packages/viewer/es`, with type declarations from `tsc` in `packages/viewer/type-declarations`        |
| lint              | run eslint on the viewer and the example app                                                                                         |
| format            | format the TypeScript in the viewer and the example app with Prettier. `format:check` reports without writing                        |
| test              | run `vitest` on the viewer                                                                                                           |
| coverage          | run `vitest` with a coverage report                                                                                                  |
| typeCheck         | run `tsc` in type-check only mode on the viewer and the Vite config files                                                            |
| all-checks        | run lint, format:check, test and typeCheck                                                                                           |
| gh-build          | build the example app into `apps/testbed/dist`, for the GitHub Pages deploy                                                          |
| release           | bump the viewer version, update `CHANGELOG.md`, commit and tag. See [CONTRIBUTING.md](CONTRIBUTING.md#publishing)                    |

---

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for information related to developing the code.
