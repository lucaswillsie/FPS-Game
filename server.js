const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(__dirname));

let rooms = {};
const TICK_RATE = 30; // 30 Hz
const DELTA = 1 / TICK_RATE;
const PLAYER_SPEED = 400.0;
const SPRINT_SPEED = 800.0;
const MAP_BOUNDS = 145;

const spawnPoints = [{x: 80, z: 80}, {x: -80, z: -80}, {x: -80, z: 80}, {x: 80, z: -80}];

io.on('connection', (socket) => {

    socket.on('joinRoom', (data) => {
        const roomCode = data.roomCode;
        if (!roomCode) return;
        
        socket.join(roomCode);
        socket.roomCode = roomCode;

        if (!rooms[roomCode]) {
            rooms[roomCode] = { players: {} };
        }
        
        const rPlayers = rooms[roomCode].players;
        const spawn = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];

        rPlayers[socket.id] = { 
            id: socket.id,
            username: data.username || 'Player', 
            x: spawn.x, 
            y: 15, 
            z: spawn.z, 
            rotY: 0, 
            health: 100, 
            isDead: false,
            inputs: { forward: false, backward: false, left: false, right: false, sprint: false, jump: false },
            velocity: { x: 0, y: 0, z: 0 },
            modelID: Math.floor(Math.random() * 3)
        };
        
        socket.emit('init', { id: socket.id, players: rPlayers });
        socket.to(roomCode).emit('playerJoin', { id: socket.id, player: rPlayers[socket.id] });
        console.log(`Player ${rPlayers[socket.id].username} joined room ${roomCode}`);
    });

    socket.on('input', (data) => {
        const room = socket.roomCode;
        if (room && rooms[room] && rooms[room].players[socket.id] && !rooms[room].players[socket.id].isDead) {
            rooms[room].players[socket.id].inputs = data;
            rooms[room].players[socket.id].rotY = data.rotY;
        }
    });

    socket.on('shoot', (data) => {
        const roomCode = socket.roomCode;
        if (!roomCode || !rooms[roomCode]) return;
        
        const rPlayers = rooms[roomCode].players;
        if (!rPlayers[socket.id] || rPlayers[socket.id].isDead) return;

        socket.to(roomCode).emit('shootEffect', { id: socket.id }); 
        
        if (data.hitId && rPlayers[data.hitId] && !rPlayers[data.hitId].isDead) {
            rPlayers[data.hitId].health -= 60;
            if (rPlayers[data.hitId].health <= 0) {
                rPlayers[data.hitId].health = 0;
                rPlayers[data.hitId].isDead = true;
                io.to(roomCode).emit('playerDied', { id: data.hitId, killedBy: socket.id });
                
                setTimeout(() => {
                    if(rooms[roomCode] && rPlayers[data.hitId]) {
                        rPlayers[data.hitId].health = 100;
                        rPlayers[data.hitId].isDead = false;
                        
                        const spawn = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
                        rPlayers[data.hitId].x = spawn.x;
                        rPlayers[data.hitId].y = 15;
                        rPlayers[data.hitId].z = spawn.z;
                        rPlayers[data.hitId].velocity = { x: 0, y: 0, z: 0 };
                        
                        io.to(roomCode).emit('playerRespawn', { id: data.hitId, x: spawn.x, y: 15, z: spawn.z }); 
                    }
                }, 3000);
            }
            io.to(roomCode).emit('healthUpdate', { id: data.hitId, health: rPlayers[data.hitId].health });
        }
    });

    socket.on('disconnect', () => {
        const roomCode = socket.roomCode;
        if (roomCode && rooms[roomCode]) {
            delete rooms[roomCode].players[socket.id];
            socket.to(roomCode).emit('playerLeave', socket.id);
            // Cleanup empty rooms
            if(Object.keys(rooms[roomCode].players).length === 0) {
                delete rooms[roomCode];
            }
        }
    });
});

// Server loop
setInterval(() => {
    for (let roomCode in rooms) {
        let rPlayers = rooms[roomCode].players;

        for (let id in rPlayers) {
            let p = rPlayers[id];
            if (p.isDead) continue;

            p.velocity.x -= p.velocity.x * 10 * DELTA;
            p.velocity.z -= p.velocity.z * 10 * DELTA;
            p.velocity.y -= 9.8 * 80 * DELTA;

            let curSpeed = p.inputs.sprint ? SPRINT_SPEED : PLAYER_SPEED;

            let dx = 0; let dz = 0;
            if (p.inputs.forward) dz -= 1;
            if (p.inputs.backward) dz += 1;
            if (p.inputs.left) dx -= 1;
            if (p.inputs.right) dx += 1;

            const len = Math.sqrt(dx*dx + dz*dz);
            if (len > 0) { dx /= len; dz /= len; }

            const sx = Math.sin(p.rotY);
            const cz = Math.cos(p.rotY);
            let worldX = dx * cz + dz * sx;
            let worldZ = -dx * sx + dz * cz;

            if (p.inputs.forward || p.inputs.backward || p.inputs.left || p.inputs.right) {
                p.velocity.x -= worldX * curSpeed * DELTA;
                p.velocity.z -= worldZ * curSpeed * DELTA;
            }

            p.x += -p.velocity.x * DELTA;
            p.y += p.velocity.y * DELTA;
            p.z += -p.velocity.z * DELTA;

            if (p.y < 15) {
                p.y = 15; p.velocity.y = 0;
                if (p.inputs.jump) p.velocity.y += 180;
            }

            if (p.x > MAP_BOUNDS) { p.x = MAP_BOUNDS; p.velocity.x = 0; }
            if (p.x < -MAP_BOUNDS) { p.x = -MAP_BOUNDS; p.velocity.x = 0; }
            if (p.z > MAP_BOUNDS) { p.z = MAP_BOUNDS; p.velocity.z = 0; }
            if (p.z < -MAP_BOUNDS) { p.z = -MAP_BOUNDS; p.velocity.z = 0; }
        }

        io.to(roomCode).emit('stateUpdate', rPlayers);
    }
}, 1000 / TICK_RATE);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Multiplayer server listening on port ${PORT}`);
});
