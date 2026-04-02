/**
 * Encapsulates the local player's mutable state and intent.
 * Used by GameLoop to query what to render, and by NetworkManager to determine what to send.
 */
export default class PlayerState {
    constructor(username) {
        this.username = username;
        this.id = null;
        
        // Stats
        this.health = 100;
        this.maxHealth = 100;
        this.maxClip = 30;
        this.maxReserve = 60;
        this.clipAmmo = this.maxClip;
        this.reserveAmmo = this.maxReserve;
        this.isDead = false;
        
        // Active Inputs to be sent to Server tick
        this.inputs = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            sprint: false,
            jump: false
        };
        
        // Gun mechanics states
        this.isShooting = false;
        this.isReloading = false;
        this.lastFireTime = 0;
        this.fireRateMs = 100; 
        
        // UI tracking
        this.lastDamageTime = 0;
        
        // Keybinds Dictionary defaults
        this.keybinds = {
            forward: 'KeyW',
            backward: 'KeyS',
            left: 'KeyA',
            right: 'KeyD',
            jump: 'Space',
            sprint: 'ShiftLeft',
            reload: 'KeyR',
            scoreboard: 'Tab'
        };
        
        this.loadKeybinds();
    }

    loadKeybinds() {
        const saved = localStorage.getItem('fps_keybinds');
        if (saved) {
            try {
                this.keybinds = { ...this.keybinds, ...JSON.parse(saved) };
            } catch (e) {
                console.warn('Failed to load keybinds');
            }
        }
    }

    saveKeybinds() {
        localStorage.setItem('fps_keybinds', JSON.stringify(this.keybinds));
    }

    resetForRespawn() {
        this.isDead = false;
        this.health = this.maxHealth;
        this.clipAmmo = this.maxClip;
        this.reserveAmmo = this.maxReserve;
        this.isReloading = false;
        this.isShooting = false;
    }

    handleDamage(newHealth) {
        this.health = newHealth;
        this.lastDamageTime = performance.now();
        if (this.health <= 0) {
            this.isDead = true;
            this.health = 0;
        }
    }

    tryShoot() {
        if (this.clipAmmo <= 0 || this.isReloading || this.isDead) return false;
        
        const time = performance.now();
        if (time - this.lastFireTime > this.fireRateMs) {
            this.clipAmmo--;
            this.lastFireTime = time;
            if (this.clipAmmo === 0) {
                this.isShooting = false;
            }
            return true; // Shot successful
        }
        return false; // Still cooling down
    }

    beginReload() {
        if (this.isReloading || this.clipAmmo === this.maxClip || this.reserveAmmo <= 0 || this.isDead) {
            return false;
        }
        this.isReloading = true;
        this.isShooting = false;
        return true;
    }

    finishReload() {
        let needed = this.maxClip - this.clipAmmo;
        let take = Math.min(needed, this.reserveAmmo);
        this.clipAmmo += take;
        this.reserveAmmo -= take;
        this.isReloading = false;
    }
}
