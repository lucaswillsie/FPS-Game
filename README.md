# Modular FPS Web Prototype

A robust, production-ready backend / frontend combination for a multiplayer First-Person Shooter, using Node.js, Socket.io, and Three.js.

## Architecture 

The application architecture follows a Strict Server-Authoritative Networking convention.

- `server.js`: Validates all player movement logic and shoots. Client input intents (`W`,`A`,`S`,`D`, etc.) are processed locally at a 30Hz simulation loop to calculate exact world-space coordinates, preventing clients from speed hacking or noclip hacking.
- `main.js`: Acts purely as an entry-point to initiate the application.
- `js/GameLoop.js`: The monolithic Three.js engine wrap encapsulating camera setups, UI, event listeners, and interpolating state.
- `js/NetworkManager.js`: Intercepts events from `Socket.io` and updates the GameLoop renderer or `PlayerState`.
- `js/PlayerState.js`: Represents the intent and raw client-side state machine (e.g. ammo counts, cooldowns for weapons).

## How to Deploy (Render / Railway)
Simply deploy this folder pointing to `server.js` as the `start` command. Port configuration dynamically handles itself via `process.env.PORT`.

## Asset Pipeline Guide

The system uses `AssetLoader.js` which robustly manages potential network disconnects or missing `.obj` files by creating Primitive fallbacks safely.

### How to Add New Player Models
1. Upload your `.obj`, `.gltf`, or format of choice inside of a `./Assets` directory.
2. Open `js/AssetLoader.js`.
3. Locate the `getDistinctPlayerModel(modelId)` function.
4. Replace the generic `THREE.CapsuleGeometry` instances with your loader calls.
Example using OBJ:
```js
  // Inside getDistinctPlayerModel switch case:
  case 3:
     const objLoader = new OBJLoader();
     objLoader.load('Assets/MyCoolSkin.obj', (obj) => { /* logic */ });
     // Ensure you return synchronous primitives unless you rewrite the core loop to await this call or cache it early.
     break;
```
It is highly recommended you preload character mesh caches identically to how `loadGunModel()` caches the network response before game initialization.
