import GameLoop from './js/GameLoop.js';

let activeGame = null;

// Settings logic
const keybindButtons = document.querySelectorAll('.keybind-btn');
let waitingButton = null;

keybindButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        if (waitingButton) waitingButton.classList.remove('waiting');
        btn.classList.add('waiting');
        btn.innerText = 'Press Any Key...';
        waitingButton = btn;
    });
});

document.addEventListener('keydown', (e) => {
    if (waitingButton) {
        waitingButton.innerText = e.code;
        waitingButton.dataset.code = e.code;
        waitingButton.classList.remove('waiting');
        waitingButton = null;
    }
});

function syncSettingsToUI(dummyState) {
    keybindButtons.forEach(btn => {
        const action = btn.dataset.action;
        btn.innerText = dummyState.keybinds[action];
        btn.dataset.code = dummyState.keybinds[action];
    });
}

document.getElementById('btn-settings').addEventListener('click', async () => {
    const { default: PlayerState } = await import('./js/PlayerState.js');
    const dummy = new PlayerState('Player');
    syncSettingsToUI(dummy);
    document.getElementById('settings-modal').style.display = 'flex';
});

document.getElementById('btn-close-settings').addEventListener('click', async () => {
    document.getElementById('settings-modal').style.display = 'none';
    const { default: PlayerState } = await import('./js/PlayerState.js');
    const dummy = new PlayerState('Player');
    keybindButtons.forEach(btn => {
        const action = btn.dataset.action;
        dummy.keybinds[action] = btn.dataset.code || dummy.keybinds[action];
    });
    dummy.saveKeybinds();
});

// Game Launchers
async function startGame(mode, roomCode = null) {
    const userInput = document.getElementById('username-input').value;
    let username = userInput.trim() !== '' ? userInput.trim() : "Player";

    document.getElementById('main-menu').style.display = 'none';
    
    activeGame = new GameLoop();
    await activeGame.init(username, mode, roomCode);
}

document.getElementById('btn-play-local').addEventListener('click', () => {
    startGame('local');
});

document.getElementById('btn-create-game').addEventListener('click', () => {
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    startGame('host', code);
});

document.getElementById('btn-join-game').addEventListener('click', () => {
    let code = document.getElementById('room-code-input').value.trim().toUpperCase();
    if (code.length > 0) {
        startGame('client', code);
    } else {
        document.getElementById('room-status-text').innerText = "Please enter a Room Code!";
    }
});
