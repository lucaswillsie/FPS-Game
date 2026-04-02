/**
 * Manages socket.io connection, emitting inputs, and distributing server state to the client.
 */
export default class NetworkManager {
    constructor(gameLoopRef, playerStateRef) {
        this.game = gameLoopRef;
        this.playerState = playerStateRef;
        this.socket = null;
        this.socketUrl = undefined; // Will default to host natively
        
        if (window.location.port === '8080' || window.location.protocol === 'file:') {
            this.socketUrl = 'http://localhost:3000';
        }
    }

    connect(gameMode, roomCode) {
        this.socket = window.io(this.socketUrl, {
            auth: { username: this.playerState.username },
            reconnection: true,
            reconnectionAttempts: Infinity,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000
        });

        this.socket.on('connect', () => {
            console.log("Connected to server! Requesting to join room:", roomCode);
            this.socket.emit('joinRoom', { username: this.playerState.username, roomCode: roomCode });
            
            // UI text
            const statusText = document.getElementById('room-status-text');
            if (statusText) statusText.innerText = `Joined Room: ${roomCode}`;
        });

        this._setupListeners();
    }

    sendInputPacket(rotY) {
        if (!this.socket || !this.socket.connected || this.playerState.isDead) return;
        
        // Only send what the server needs to compute physics
        this.socket.emit('input', {
            ...this.playerState.inputs,
            rotY: rotY
        });
    }

    sendShootPacket(hitId) {
        if (!this.socket || !this.socket.connected) return;
        this.socket.emit('shoot', { hitId: hitId });
    }

    _setupListeners() {

        this.socket.on('disconnect', (reason) => {
            console.warn("Disconnected from server: ", reason);
        });

        this.socket.on('init', (data) => {
            this.playerState.id = data.id;
            this.game.initialServerState(data.players);
        });

        this.socket.on('playerJoin', (data) => {
            this.game.addOtherPlayer(data.id, data.player);
        });

        // 30Hz Authoritative State Update
        this.socket.on('stateUpdate', (serverStatePlayers) => {
            if (!this.playerState.id) return;
            
            // Reconcile our own position (Server Authoritative)
            const myServerState = serverStatePlayers[this.playerState.id];
            if (myServerState && !this.playerState.isDead) {
                // Here we snap the camera to the backend position physically
                // (In a AAA game we would interpolate/predict, but this strict syncs)
                this.game.snapPlayerPosition(myServerState.x, myServerState.y, myServerState.z);
            }

            // Interpolate other players
            for (let pid in serverStatePlayers) {
                if (pid === this.playerState.id) continue;
                this.game.updateOtherPlayerTarget(pid, serverStatePlayers[pid]);
            }
        });

        this.socket.on('playerLeave', (id) => {
            this.game.removeOtherPlayer(id);
        });
        
        this.socket.on('shootEffect', (data) => {
            if (data.id !== this.playerState.id) {
                this.game.playRemoteShootEffect(data.id);
            }
        });

        this.socket.on('healthUpdate', (data) => {
            if(data.id === this.playerState.id) {
                this.playerState.handleDamage(data.health);
                this.game.handleLocalDamage();
            } else {
                this.game.updateOtherPlayerHealth(data.id, data.health);
            }
        });

        this.socket.on('playerDied', (data) => {
            if(data.id === this.playerState.id) {
                this.playerState.handleDamage(0); // Trigger death
                this.game.handleLocalDeath();
            } else {
                this.game.handleRemoteDeath(data.id);
            }
        });

        this.socket.on('playerRespawn', (data) => {
            if(data.id === this.playerState.id) {
                this.playerState.resetForRespawn();
                this.game.handleLocalRespawn(data.x, data.y, data.z);
            } else {
                this.game.handleRemoteRespawn(data.id, data.x, data.y, data.z);
            }
        });
    }
}
