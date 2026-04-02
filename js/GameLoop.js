import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import AssetLoader from './AssetLoader.js';
import NetworkManager from './NetworkManager.js';
import PlayerState from './PlayerState.js';

export default class GameLoop {
    constructor() {
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        this.controls = null;
        this.raycaster = new THREE.Raycaster();
        
        this.objects = [];        // Used for raycasting (shooting)
        this.otherPlayers = {};   // Track remote players

        this.assetLoader = new AssetLoader();
        
        // Sounds
        this.fireSound = null;
        this.reloadSound = null;

        // Gun Recoil visuals
        this.recoilZ = 0; this.recoilY = 0; this.recoilRot = 0;

        // Modular components will be initialized in init() after username given
        this.networkManager = null;
        this.playerState = null;
        this.isOffline = false;
        
        this.prevTime = performance.now();
    }

    async init(username, gameMode, roomCode) {
        this.playerState = new PlayerState(username);
        this.isOffline = (gameMode === 'local');
        
        if (!this.isOffline) {
            this.networkManager = new NetworkManager(this, this.playerState);
            this.networkManager.connect(gameMode, roomCode);
        }

        this.setupRenderer();
        
        // Render one frame immediately so screen isn't black while loading
        this.renderer.render(this.scene, this.camera);

        await this.loadAssets();
        this.createEnvironment();
        this.setupInputEvents();
        this.setupUIBindings();

        if (this.isOffline) {
            // Setup default spawn for local play
            this.playerState.x = 0; this.playerState.y = 15; this.playerState.z = 0;
            this.controls.getObject().position.set(0, 15, 0);
        }
        
        // Show the in-game menu so user can click to Resume and lock controls!
        document.getElementById('in-game-menu').style.display = 'flex';
        
        // Fix delta time spike after loading wait
        this.prevTime = performance.now();
        
        // Start Render Loop
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);
    }

    setupRenderer() {
        this.scene.background = new THREE.Color(0x87ceeb);
        this.scene.fog = new THREE.Fog(0x87ceeb, 0, 750);

        const light = new THREE.HemisphereLight(0xeeeeff, 0x777788, 0.75);
        light.position.set(0.5, 1, 0.75);
        this.scene.add(light);

        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        document.body.insertBefore(this.renderer.domElement, document.body.firstChild);

        this.controls = new PointerLockControls(this.camera, document.body);
        this.scene.add(this.controls.getObject());

        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });
    }

    async loadAssets() {
        // Load Audio
        const listener = new THREE.AudioListener();
        this.camera.add(listener);
        this.fireSound = new THREE.Audio(listener);
        this.reloadSound = new THREE.Audio(listener);

        try {
            const fireBuffer = await this.assetLoader.loadAudio('Assets/FullAuto SE/freesound_community-silenced-submachine-gun-85329.mp3');
            this.fireSound.setBuffer(fireBuffer);
            this.fireSound.setLoop(true);
            this.fireSound.setVolume(0.4);

            const reloadBuffer = await this.assetLoader.loadAudio('Assets/Reload SE/dragon-studio-gun-reload-2-511308.mp3');
            this.reloadSound.setBuffer(reloadBuffer);
            this.reloadSound.setVolume(0.6);
        } catch (e) {
            console.warn("Failed to load audio assets, game will be silent.", e);
        }

        // Load Local Gun
        const gunObj = await this.assetLoader.loadGunModel();
        const gunWrap = new THREE.Group();
        gunWrap.name = 'gun';
        gunWrap.add(gunObj);
        this.camera.add(gunWrap);
    }

    createEnvironment() {
        const MAP_SIZE = 300;
        
        // Floor
        const floorMat = new THREE.MeshPhongMaterial({ color: 0x444555, depthWrite: false });
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE), floorMat);
        floor.rotation.x = -Math.PI / 2;
        this.scene.add(floor);
        this.objects.push(floor);

        const gridHelper = new THREE.GridHelper(MAP_SIZE, 150, 0x000000, 0x000000);
        gridHelper.material.opacity = 0.15; gridHelper.material.transparent = true;
        this.scene.add(gridHelper);

        // Walls
        const wallMat = new THREE.MeshPhongMaterial({ color: 0x8899aa });
        const wallGeo = new THREE.PlaneGeometry(MAP_SIZE, 100);
        const wallPositions = [
            { pos: [0, 50, -MAP_SIZE/2], rot: [0, 0, 0] },
            { pos: [0, 50, MAP_SIZE/2], rot: [0, Math.PI, 0] },
            { pos: [-MAP_SIZE/2, 50, 0], rot: [0, Math.PI/2, 0] },
            { pos: [MAP_SIZE/2, 50, 0], rot: [0, -Math.PI/2, 0] }
        ];

        wallPositions.forEach(cfg => {
            const wall = new THREE.Mesh(wallGeo, wallMat);
            wall.position.set(...cfg.pos);
            wall.rotation.set(...cfg.rot);
            this.scene.add(wall);
            this.objects.push(wall);
        });

        // Competitive Map Pieces (Center Tower + Corners)
        const boxMat = new THREE.MeshPhongMaterial({ color: 0x334455 });
        const rampMat = new THREE.MeshPhongMaterial({ color: 0x554433 });

        const centerTower = new THREE.Mesh(new THREE.BoxGeometry(40, 20, 40), boxMat);
        centerTower.position.set(0, 10, 0);
        this.scene.add(centerTower);
        this.objects.push(centerTower);

        const spawnX = [80, -80];
        const spawnZ = [80, -80];
        for(let i=0; i<spawnX.length; i++) {
            for(let j=0; j<spawnZ.length; j++) {
                const block1 = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 10), boxMat);
                block1.position.set(spawnX[i], 6, spawnZ[j]);
                this.scene.add(block1);
                this.objects.push(block1);
                
                const block2 = new THREE.Mesh(new THREE.BoxGeometry(10, 12, 20), boxMat);
                block2.position.set(spawnX[i] + (i===0?-10:10), 6, spawnZ[j] + (j===0?-15:15));
                this.scene.add(block2);
                this.objects.push(block2);
            }
        }
    }

    setupInputEvents() {
        document.addEventListener('keydown', (event) => {
            if (this.playerState.isDead) return;
            const key = event.code;
            const bindings = this.playerState.keybinds;
            
            if (key === bindings.forward) this.playerState.inputs.forward = true;
            if (key === bindings.backward) this.playerState.inputs.backward = true;
            if (key === bindings.left) this.playerState.inputs.left = true;
            if (key === bindings.right) this.playerState.inputs.right = true;
            if (key === bindings.jump) this.playerState.inputs.jump = true;
            if (key === bindings.sprint) this.playerState.inputs.sprint = true;
            if (key === bindings.reload) this.triggerReload();
            if (key === bindings.scoreboard) { event.preventDefault(); document.getElementById('scoreboard').style.display = 'block'; }
        });

        document.addEventListener('keyup', (event) => {
            if (this.playerState.isDead) return;
            const key = event.code;
            const bindings = this.playerState.keybinds;
            
            if (key === bindings.forward) this.playerState.inputs.forward = false;
            if (key === bindings.backward) this.playerState.inputs.backward = false;
            if (key === bindings.left) this.playerState.inputs.left = false;
            if (key === bindings.right) this.playerState.inputs.right = false;
            if (key === bindings.jump) this.playerState.inputs.jump = false;
            if (key === bindings.sprint) this.playerState.inputs.sprint = false;
            if (key === bindings.scoreboard) { event.preventDefault(); document.getElementById('scoreboard').style.display = 'none'; }
        });

        this.renderer.domElement.addEventListener('mousedown', (e) => {
            if(this.controls.isLocked && e.button === 0 && !this.playerState.isReloading && !this.playerState.isDead) {
                if (this.playerState.clipAmmo > 0) {
                    this.playerState.isShooting = true;
                    if(this.fireSound && !this.fireSound.isPlaying) this.fireSound.play();
                    // First shot force
                    if (this.playerState.tryShoot()) {
                        this.executeShootRaycast();
                        this.updateUI();
                    }
                } else {
                    this.triggerReload();
                }
            }
        });

        this.renderer.domElement.addEventListener('mouseup', (e) => {
            if(e.button === 0) {
                this.playerState.isShooting = false;
                if(this.fireSound && this.fireSound.isPlaying) this.fireSound.stop();
            }
        });
    }

    setupUIBindings() {
        const ins = document.getElementById('in-game-menu');
        const overlay = document.getElementById('ui-overlay');
        
        // Show menus when game loaded
        ins.style.display = 'flex';
        overlay.style.display = 'flex';

        if (this.roomCode) {
            document.getElementById('room-header').innerText = `Room Code: ${this.roomCode}`;
            document.getElementById('room-display-menu').innerText = `Your Room Code is: ${this.roomCode}`;
        } else {
            document.getElementById('room-header').innerText = ``;
            document.getElementById('room-display-menu').innerText = ``;
        }

        document.getElementById('btn-resume').addEventListener('click', () => {
            this.controls.lock();
        });

        this.controls.addEventListener('lock', () => {
            ins.style.display = 'none';
            if(!this.playerState.isDead) document.getElementById('crosshair').style.display = 'block';
        });
        
        this.controls.addEventListener('unlock', () => {
            if(!this.playerState.isDead) ins.style.display = 'flex';
            document.getElementById('crosshair').style.display = 'none';
            this.playerState.isShooting = false;
            if(this.fireSound && this.fireSound.isPlaying) this.fireSound.stop();
        });

        this.updateUI();
    }

    updateUI() {
        if (this.playerState.isDead) return;
        document.getElementById('ammoDisplay').innerText = `Ammo: ${this.playerState.clipAmmo} | ${this.playerState.reserveAmmo}`;
        document.getElementById('healthDisplay').innerText = `HP: ${Math.floor(this.playerState.health)}`;
        
        document.getElementById('ammoDisplay').style.color = this.playerState.clipAmmo <= 10 ? '#ff4444' : 'white';
        document.getElementById('healthDisplay').style.color = this.playerState.health <= 30 ? '#ff4444' : 'white';

        // Update Scoreboard List
        const list = document.getElementById('scoreboard-list');
        list.innerHTML = `<li style="color:#00ff00;"><span>${this.playerState.username} (You)</span><span>HP: ${Math.floor(this.playerState.health)}</span></li>`;
        for(let id in this.otherPlayers) {
            let hpColor = this.otherPlayers[id].health <= 0 ? '#ff4444' : 'white';
            list.innerHTML += `<li style="color:${hpColor};"><span>${this.otherPlayers[id].username}</span><span>HP: ${Math.floor(this.otherPlayers[id].health)}</span></li>`;
        }
    }

    triggerReload() {
        if(this.playerState.beginReload()) {
            if(this.fireSound && this.fireSound.isPlaying) this.fireSound.stop();
            if(this.reloadSound && this.reloadSound.isPlaying) this.reloadSound.stop();
            if(this.reloadSound) this.reloadSound.play();
            
            document.getElementById('ammoDisplay').innerText = `Reloading...`;
            
            const gunWrap = this.camera.getObjectByName('gun');
            if(gunWrap) {
                gunWrap.position.y -= 1;
                gunWrap.rotation.x -= 0.5;
                setTimeout(() => {
                    this.playerState.finishReload();
                    this.updateUI();
                    gunWrap.position.y += 1;
                    gunWrap.rotation.x += 0.5;
                }, 1500); 
            }
        }
    }

    executeShootRaycast() {
        this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
        const intersects = this.raycaster.intersectObjects(this.objects, false);

        let hitId = null;

        if (intersects.length > 0) {
            const intersect = intersects[0];

            if (intersect.object.userData.isPlayer) {
                hitId = intersect.object.userData.id;
                // Visual feedback ping
                intersect.object.material.color.setHex(0xffffff);
                setTimeout(() => {
                    if(intersect.object) intersect.object.material.color.setHex(0xff0000); // Or distinct color
                }, 50);
            } else if (!intersect.object.isSprite) {
                // Bullet Hole Decal
                const holeMat = new THREE.MeshBasicMaterial({ 
                    map: this.assetLoader.getBulletHoleTexture(), 
                    transparent: true, depthWrite: false, 
                    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
                });
                const holeMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), holeMat);
                holeMesh.position.copy(intersect.point);
                if(intersect.face) {
                    holeMesh.lookAt(intersect.point.clone().add(intersect.face.normal));
                } else {
                    holeMesh.lookAt(this.camera.position);
                }
                this.scene.add(holeMesh);
            }
        }

        // Send network shot packet if online
        if (!this.isOffline) {
            this.networkManager.sendShootPacket(hitId);
        }

        // Add recoil
        this.recoilZ = 0.2;
        this.recoilY = 0.05;
        this.recoilRot = 0.05;
    }

    // ============== NETWORK CALLBACKS ==============

    initialServerState(players) {
        for(let pid in players) {
            if(pid !== this.playerState.id && !players[pid].isDead) {
                this.addOtherPlayer(pid, players[pid]);
            }
        }
    }

    addOtherPlayer(id, data) {
        if(this.otherPlayers[id] || data.isDead) return;
        
        // distinct player models!
        const mesh = this.assetLoader.getDistinctPlayerModel(data.modelID || 0);
        mesh.userData = { id: id, isPlayer: true };
        this.scene.add(mesh);
        this.objects.push(mesh);

        this.otherPlayers[id] = {
            mesh: mesh,
            username: data.username,
            health: data.health,
            targetX: data.x,
            targetY: data.y,
            targetZ: data.z
        };
        this.updateUI();
    }

    removeOtherPlayer(id) {
        if(this.otherPlayers[id]) {
            this.scene.remove(this.otherPlayers[id].mesh);
            const objIndex = this.objects.indexOf(this.otherPlayers[id].mesh);
            if(objIndex > -1) this.objects.splice(objIndex, 1);
            delete this.otherPlayers[id];
            this.updateUI();
        }
    }

    snapPlayerPosition(x, y, z) {
        // Since physics is on the server now, we just snap the controls to what server dictates.
        this.controls.getObject().position.set(x, y + 10, z); // Offsetting Y for Camera height
    }

    updateOtherPlayerTarget(id, data) {
        if(this.otherPlayers[id]) {
            this.otherPlayers[id].targetX = data.x;
            this.otherPlayers[id].targetY = data.y;
            this.otherPlayers[id].targetZ = data.z;
        }
    }

    handleLocalDamage() {
        this.updateUI();
        // Screen blood flash
        this.scene.fog.color.setHex(0xff0000);
        setTimeout(() => this.scene.fog.color.setHex(0x87ceeb), 200);
    }

    updateOtherPlayerHealth(id, health) {
        if(this.otherPlayers[id]) {
            this.otherPlayers[id].health = health;
            this.otherPlayers[id].mesh.material.color.setHex(0xffffff);
            setTimeout(() => {
                if(this.otherPlayers[id]) {
                    // Re-fetch base color via generic switch or just keep it active.
                    // For now, simpler visual feedback.
                    this.otherPlayers[id].mesh.material.color.setHex(0xff0000); 
                }
            }, 50);
            this.updateUI();
        }
    }

    handleLocalDeath() {
        this.updateUI();
        const ins = document.getElementById('in-game-menu');
        ins.style.display = 'flex';
        ins.innerHTML = `<h1>YOU DIED</h1><p>Respawning momentarily...</p>`;
        document.getElementById('crosshair').style.display = 'none';
        this.controls.unlock();
        this.playerState.isShooting = false;
        if(this.fireSound && this.fireSound.isPlaying) this.fireSound.stop();
    }

    handleRemoteDeath(id) {
        if(this.otherPlayers[id]) {
            this.otherPlayers[id].mesh.visible = false; // Hide body
            this.updateUI();
        }
    }

    handleLocalRespawn(x, y, z) {
        this.updateUI();
        this.controls.getObject().position.set(x, y + 10, z);
        
        const ins = document.getElementById('in-game-menu');
        let codeText = this.roomCode ? `<p id="room-display-menu" style="color: yellow; font-size: 20px;">Your Room Code is: ${this.roomCode}</p>` : ``;
        ins.innerHTML = `
            <h1>FPS Match</h1>
            ${codeText}
            <p>Press "Resume" to play</p>
            <button id="btn-resume">Resume</button>
        `;
        document.getElementById('btn-resume').addEventListener('click', () => {
            this.controls.lock();
        });
    }

    handleRemoteRespawn(id, x, y, z) {
        if(this.otherPlayers[id]) {
            this.otherPlayers[id].health = 100;
            this.otherPlayers[id].mesh.visible = true;
            this.otherPlayers[id].targetX = x;
            this.otherPlayers[id].targetY = y;
            this.otherPlayers[id].targetZ = z;
            this.updateUI();
        }
    }

    playRemoteShootEffect(id) {
        // Muzzle flashes integration point could go here.
        // For now, just logging or a small visual pop.
    }

    // ============== RENDER LOOP ==============

    animate() {
        requestAnimationFrame(this.animate);
        const time = performance.now();
        const rawDelta = (time - this.prevTime) / 1000;
        const delta = Math.min(rawDelta, 0.1); // Clamp to prevent NaN explosion!

        // Auto Fire
        if (this.controls.isLocked && this.playerState.isShooting && !this.playerState.isReloading && this.playerState.clipAmmo > 0) {
            if (this.playerState.tryShoot()) {
                this.executeShootRaycast();
                this.updateUI();
            }
        }

        // Send input dictates to server to process and respond
        if (!this.isOffline && this.controls.isLocked && !this.playerState.isDead) {
            this.networkManager.sendInputPacket(this.controls.getObject().rotation.y);
        }

        // LOCAL PHYSICS IF OFFLINE
        if (this.isOffline && this.controls.isLocked && !this.playerState.isDead) {
            if(!this.localVelocity) this.localVelocity = new THREE.Vector3();
            let p = this.playerState;
            this.localVelocity.x -= this.localVelocity.x * 10 * delta;
            this.localVelocity.z -= this.localVelocity.z * 10 * delta;
            this.localVelocity.y -= 9.8 * 80 * delta;
            
            let curSpeed = p.inputs.sprint ? 800 : 400;
            let dir = new THREE.Vector3();
            dir.z = Number(p.inputs.forward) - Number(p.inputs.backward);
            dir.x = Number(p.inputs.right) - Number(p.inputs.left);
            dir.normalize();

            if (p.inputs.forward || p.inputs.backward) this.localVelocity.z -= dir.z * curSpeed * delta;
            if (p.inputs.left || p.inputs.right) this.localVelocity.x -= dir.x * curSpeed * delta;

            this.controls.moveRight(-this.localVelocity.x * delta);
            this.controls.moveForward(-this.localVelocity.z * delta);
            
            this.controls.getObject().position.y += (this.localVelocity.y * delta);
            if (this.controls.getObject().position.y < 15) {
                this.controls.getObject().position.y = 15;
                this.localVelocity.y = 0;
                if(p.inputs.jump) this.localVelocity.y = 180;
            }
        }

        // Interpolate Remote Players
        for (let id in this.otherPlayers) {
            let rp = this.otherPlayers[id];
            // Smoothly move towards where the server says they are
            rp.mesh.position.lerp(new THREE.Vector3(rp.targetX, rp.targetY, rp.targetZ), 15 * delta);
        }

        // Gun Bobbing & Recoil Logic
        this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, 15 * delta);
        this.recoilY = THREE.MathUtils.lerp(this.recoilY, 0, 15 * delta);
        this.recoilRot = THREE.MathUtils.lerp(this.recoilRot, 0, 15 * delta);

        const gunWrap = this.camera.getObjectByName('gun');
        if (gunWrap && !this.playerState.isReloading) {
            let isMoving = (this.playerState.inputs.forward || this.playerState.inputs.backward || this.playerState.inputs.left || this.playerState.inputs.right);
            let targetX = 0; let targetY = this.recoilY; let targetZ = this.recoilZ; let targetRotX = this.recoilRot;
            
            if (this.playerState.inputs.sprint && isMoving && this.controls.isLocked) {
                targetX = 1.0; targetY = -0.5 + this.recoilY; targetZ = -2.0 + this.recoilZ; targetRotX = -0.6 + this.recoilRot;
                this.playerState.isShooting = false;
                if(this.fireSound && this.fireSound.isPlaying) this.fireSound.stop();
            } else if (isMoving && this.controls.isLocked) {
                targetY = this.recoilY + Math.sin(time / 150) * 0.03;
                targetX = Math.cos(time / 150) * 0.03;
            }

            gunWrap.position.lerp(new THREE.Vector3(targetX, targetY, targetZ), 15 * delta);
            gunWrap.rotation.x = THREE.MathUtils.lerp(gunWrap.rotation.x, targetRotX, 15 * delta);
        }

        this.prevTime = time;
        this.renderer.render(this.scene, this.camera);
    }
}
