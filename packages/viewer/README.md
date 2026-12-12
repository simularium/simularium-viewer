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

---

## Description

This viewer can visualize trajectories that are in Simularium format (see the file format documentation [here](https://github.com/simularium/simulariumio/blob/main/file_format.md)). The viewer can operate in the following modes:

**drag-and-drop**  
Drag a Simularium file into the window (WebGL) area of the viewer.

**remote-streaming**  
Connect to a [simularium-engine](https://github.com/simularium/simularium-engine) instance, and stream data through a web-socket connection.

---

## Installation in your project

1. `npm i @aics/simularium-viewer`
2. In Viewer.jsx/tsx

```javascript
import SimulariumViewer, { SimulariumController } from "@aics/simularium-viewer";
import "@aics/simularium-viewer/style/style.css";

const netConnectionSettings = {
    serverIp: "staging-node1-agentviz-backend.cellexplore.net",
    serverPort: 9002,
};

const simulariumController = new SimulariumController({
    trajectoryPlaybackFile: "ATPsynthase_9.h5",
    netConnectionSettings: netConnectionSettings,
});
class Viewer extends React.Component {

    public constructor(props) {
        super(props);
        this.viewerRef = React.createRef();

        this.state = {
                highlightId: -1,
                particleTypeIds: [],
                currentFrame: 0,
                currentTime: 0,
                hideAllAgents: false,
                showPaths: true,
                timeStep: 1,
                totalDuration: 100,
                }
    }

    handleTimeChange = (timeData) => {
        console.log(timeData)
    }

    handleJsonMeshData = (jsonData) => {
        console.log(jsonData)
    }
    onTrajectoryFileInfoChanged = (trajData) => {
        console.log(trajData)
    }

    render () {

        return (<SimulariumViewer
                    ref={this.viewerRef}
                    height={500}
                    width={500}
                    onTimeChange={this.handleTimeChange}
                    simulariumController={simulariumController}
                    onJsonDataArrived={this.handleJsonMeshData}
                    onTrajectoryFileInfoChanged={this.handleTrajectoryInfo}
                    highlightedParticleType={this.state.highlightId}
                    loadInitialData={true}
                    hideAllAgents={this.state.hideAllAgents}
                    showPaths={this.state.showPaths}
                />)
    }
```

## Features and colormaps

An agent can carry a list of numeric features, such as a volume or an intensity, and an agent type can be colored by those features instead of by one solid color.

### What a trajectory provides

- **Feature values.** Each agent record has a counted block of features after its subpoints. This is trajectory info version 4 with spatial data version 2. Older files have no features and load as before.
- **Feature descriptions.** A type lists the features its agents carry in `typeMapping[id].geometry.features`, in record order:

```ts
features: [
    { key: "volume", name: "Volume", unit: "µm³", min: 0, max: 800 },
    { key: "height", name: "Height", unit: "µm" },
];
```

`key` identifies the feature. Use the same key on every type that carries the same quantity. `type` and `categories` are carried through but nothing renders them yet.

- **A starting colormap, optionally.** A type can declare `geometry.colormap`, and the viewer applies it when the trajectory loads.

A feature value of `NaN` means "not applicable". JSON files write it as `null`.

### Color by one feature

A `ColormapSpec` looks one feature up in a color ramp:

```ts
simulariumController.setColormapForType(agentTypeId, {
    featureKey: "volume",
    name: "viridis", // or plasma, magma, inferno, turbo, gray
    min: 0,
    max: 800,
    nanColor: "#808080",
});
```

- `min` and `max` are the values at the two ends of the ramp. If they are left out, the viewer uses the feature's own `min` and `max`, and if those are missing too, 0 and 1. Values outside the range take the color at the nearest end.
- `stops` takes a list of `[r, g, b]` colors (each from 0 to 1) to use in place of a named ramp.
- An agent whose value is `NaN` gets `nanColor`. Without `nanColor` it keeps the type's solid color.

### Color by three features (RGB composite)

An `RgbCompositeSpec` writes three features directly into the red, green and blue channels:

```ts
simulariumController.setColormapForType(agentTypeId, {
    mode: "rgb",
    red: { featureKey: "volume", min: 0, max: 800 },
    green: { featureKey: "height" },
    blue: { featureKey: "intensity" },
});
```

Each channel is scaled on its own range, with the same fallbacks as above. A `NaN` value adds nothing to its channel. Each channel has 127 steps.

Read the result the way you would read a three-channel fluorescence image. It shows which features are high together, but a single value cannot be read back from the color, and no single legend bar describes it.

### Back to a solid color

```ts
simulariumController.clearColormapForType(agentTypeId);
```

The types (`FeatureSpec`, `ColormapSpec`, `RgbCompositeSpec`, `FeatureColorSpec`, `ColormapName`) are exported from the package. The example app in `apps/testbed` has a working panel for all of this under "Point Simulation w/ Colormap".

## Development

This package is developed in the [simularium-viewer](https://github.com/simularium/simularium-viewer) repository, alongside a test bed app for trying it out locally. See the [repository README](https://github.com/simularium/simularium-viewer#readme) for setup and the [contributing guide](https://github.com/simularium/simularium-viewer/blob/main/CONTRIBUTING.md) for how to contribute.
