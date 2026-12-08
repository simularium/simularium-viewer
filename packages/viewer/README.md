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

## Development

This package is developed in the [simularium-viewer](https://github.com/simularium/simularium-viewer) repository, alongside a test bed app for trying it out locally. See the [repository README](https://github.com/simularium/simularium-viewer#readme) for setup and the [contributing guide](https://github.com/simularium/simularium-viewer/blob/main/CONTRIBUTING.md) for how to contribute.
