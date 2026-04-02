import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';

/**
 * Manages loading of 3D Models, Textures, and Audio files.
 * Provides fallback primitives if a network or missing file error occurs.
 */
export default class AssetLoader {
    constructor() {
        this.cache = new Map();
        this.audioLoader = new THREE.AudioLoader();
        this.textureLoader = new THREE.TextureLoader();
        this.mtlLoader = new MTLLoader();
        this.objLoader = new OBJLoader();
    }

    /**
     * Loads a primary gun model or returns a fallback block.
     * @returns {Promise<THREE.Group>} The loaded object.
     */
    async loadGunModel() {
        return new Promise((resolve) => {
            this.mtlLoader.load('Assets/MP5K/MP5K.mtl', (materials) => {
                materials.preload();
                this.objLoader.setMaterials(materials);
                this.objLoader.load('Assets/MP5K/MP5K.obj', (object) => {
                    object.scale.set(0.05, 0.05, 0.05);
                    object.position.set(1.5, -2, -3);
                    object.rotation.y = Math.PI;
                    const box = new THREE.Box3().setFromObject(object);
                    const center = box.getCenter(new THREE.Vector3());
                    object.position.sub(center);
                    object.position.add(new THREE.Vector3(1.5, -2, -3));
                    resolve(object);
                }, undefined, () => resolve(this._createFallbackGun()));
            }, undefined, () => resolve(this._createFallbackGun()));
        });
    }

    _createFallbackGun() {
        console.warn("Generating fallback primitive gun...");
        return new THREE.Mesh(
            new THREE.BoxGeometry(0.5, 0.5, 2.5), 
            new THREE.MeshPhongMaterial({color: 0x222222})
        );
    }

    /**
     * Given an integer, generates a distinct primitive model. 
     * Useful for distiguishing players gracefully without complex 3D assets.
     * @param {number} modelId
     * @returns {THREE.Mesh}
     */
    getDistinctPlayerModel(modelId) {
        let geo;
        let color;
        
        switch(modelId % 3) {
            case 0:
                geo = new THREE.CapsuleGeometry(2, 6, 4, 8);
                color = 0xff3333; // Red
                break;
            case 1:
                geo = new THREE.BoxGeometry(4, 10, 4);
                color = 0x3333ff; // Blue
                break;
            case 2:
                geo = new THREE.CylinderGeometry(2, 2, 10, 16);
                color = 0x33ff33; // Green
                break;
            default:
                geo = new THREE.CapsuleGeometry(2, 6, 4, 8);
                color = 0xffaa00; // Orange fallback
        }

        const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: color }));
        // Align bottom to y=0 offset slightly
        mesh.position.y = 5; 
        return mesh;
    }

    /**
     * Loads audio buffers caching them so they only load once.
     * @param {string} path 
     * @returns {Promise<AudioBuffer>}
     */
    async loadAudio(path) {
        if (this.cache.has(path)) return this.cache.get(path);
        
        return new Promise((resolve, reject) => {
            this.audioLoader.load(path, (buffer) => {
                this.cache.set(path, buffer);
                resolve(buffer);
            }, undefined, reject);
        });
    }

    /**
     * Creates bullet hole texture for raycasting visually onto walls
     */
    getBulletHoleTexture() {
        if (!this.cache.has('bullethole')) {
            const canvas = document.createElement('canvas');
            canvas.width = 64; canvas.height = 64;
            const context = canvas.getContext('2d');
            context.arc(32, 32, 20, 0, 2 * Math.PI, false); 
            context.fillStyle = 'black'; 
            context.fill();
            this.cache.set('bullethole', new THREE.CanvasTexture(canvas));
        }
        return this.cache.get('bullethole');
    }
}
