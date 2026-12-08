const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const PLAYERS_FILE = path.join(DATA_DIR, 'players.json');
const VIP_USER = 'vanshsaini001';
const MAX_VIP_NUM = 999999999;

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const MOBS = {
  slime: { id: 'slime', name: 'Slime', hp: 80, atk: 10, reward: 150 },
  wolf: { id: 'wolf', name: 'Dire Wolf', hp: 180, atk: 22, reward: 400 },
  golem: { id: 'golem', name: 'Ancient Golem', hp: 420, atk: 38, reward: 1100 },
  dragon_boss: { id: 'dragon_boss', name: 'Abyssal Dragon', hp: 1200, atk: 75, reward: 3500 }
};

function pickFightMob(requestedMobId) {
  if (requestedMobId && requestedMobId !== 'auto' && MOBS[requestedMobId]) {
    return MOBS[requestedMobId];
  }
  const keys = Object.keys(MOBS);
  const randKey = keys[Math.floor(Math.random() * keys.length)];
  return MOBS[randKey];
}
function handleGift(sender, recipient, giftType, value) {
  if (!sender || !recipient) {
    return { ok: false, message: 'Player nahi mila.' };
  }
  if (sender.username === recipient.username) {
    return { ok: false, message: 'Khud ko gift nahi bhej sakte.' };
  }

  if (giftType === 'currency') {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, message: 'Sahi amount daalein.' };
    }
    sender.cowoncy = (sender.cowoncy || 0) - amount;
    recipient.cowoncy = (recipient.cowoncy || 0) + amount;
    return { ok: true, message: `${amount} currency bhej di gayi.` };
  }

  if (giftType === 'luck') {
    const luckAmount = Number(value);
    if (!Number.isFinite(luckAmount) || luckAmount <= 0) {
      return { ok: false, message: 'Sahi luck value daalein.' };
    }
    sender.luck = (sender.luck || 0) - luckAmount;
    recipient.luck = (recipient.luck || 0) + luckAmount;
    return { ok: true, message: `${luckAmount} luck bhej diya gaya.` };
  }

  if (giftType === 'essence') {
    const essenceAmount = Number(value);
    if (!Number.isFinite(essenceAmount) || essenceAmount <= 0) {
      return { ok: false, message: 'Sahi essence value daalein.' };
    }
    sender.essence = (sender.essence || 0) - essenceAmount;
    recipient.essence = (recipient.essence || 0) + essenceAmount;
    return { ok: true, message: `${essenceAmount} essence bhej diya gaya.` };
  }

  if (giftType === 'bod') {
    const bodId = String(value || '').trim();
    if (!bodId) {
      return { ok: false, message: 'Bod ID daalein.' };
    }
    sender.bods = Array.isArray(sender.bods) ? sender.bods : [];
    recipient.bods = Array.isArray(recipient.bods) ? recipient.bods : [];
    const idx = sender.bods.indexOf(bodId);
    if (idx === -1) {
      return { ok: false, message: 'Aapke paas ye bod nahi hai.' };
    }
    sender.bods.splice(idx, 1);
    recipient.bods.push(bodId);
    return { ok: true, message: `Bod (${bodId}) bhej diya gaya.` };
  }

  return { ok: false, message: 'Galat gift type.' };
}

function defaultPlayerRecord(username) {
  return {
    username,
    lvl: 1,
    xp: 0,
    cowoncy: 500,
    essence: 10,
    hunts: 0,
    wins: 0,
    streak: 0,
    lastDaily: 0,
    prayLeft: 0,
    friends: [],
    zoo: {
      mouse: { count: 1, lvl: 1, xp: 0 },
      fox: { count: 1, lvl: 1, xp: 0 }
    },
    team: ['fox', 'mouse', null],
    teamWeapons: ['stick', null, null],
    ownedWeapons: ['stick'],
    upgrades: { luck: 0, trap: 0, greed: 0, core: 0 },
    claimedQuests: [],
    updatedAt: Date.now()
  };
}

function isVipName(name) {
  return typeof name === 'string' && name.trim().toLowerCase() === VIP_USER;
}

function sanitizePlayer(raw, fallbackName) {
  const uname = cleanName(raw && raw.username ? raw.username : fallbackName);
  const base = defaultPlayerRecord(uname);
  const rec = Object.assign({}, base, raw || {});
  rec.username = uname;
  rec.lvl = Math.max(1, parseInt(rec.lvl, 10) || 1);
  rec.xp = Math.max(0, parseInt(rec.xp, 10) || 0);
  rec.cowoncy = Number.isFinite(Number(rec.cowoncy)) ? Math.max(0, Number(rec.cowoncy)) : 500;
  rec.essence = Number.isFinite(Number(rec.essence)) ? Math.max(0, Number(rec.essence)) : 10;
  rec.hunts = Math.max(0, parseInt(rec.hunts, 10) || 0);
  rec.wins = Math.max(0, parseInt(rec.wins, 10) || 0);
  rec.streak = Math.max(0, parseInt(rec.streak, 10) || 0);
  rec.lastDaily = Number(rec.lastDaily) || 0;
  rec.prayLeft = Math.max(0, parseInt(rec.prayLeft, 10) || 0);
  rec.friends = Array.isArray(rec.friends)
    ? [...new Set(rec.friends.map(f => cleanName(f).toLowerCase()).filter(Boolean))]
    : [];
  rec.zoo = rec.zoo && typeof rec.zoo === 'object' ? rec.zoo : base.zoo;
  rec.team = Array.isArray(rec.team) ? rec.team.slice(0, 3) : base.team;
  while (rec.team.length < 3) rec.team.push(null);
  rec.teamWeapons = Array.isArray(rec.teamWeapons) ? rec.teamWeapons.slice(0, 3) : base.teamWeapons;
  while (rec.teamWeapons.length < 3) rec.teamWeapons.push(null);
  rec.ownedWeapons = Array.isArray(rec.ownedWeapons) && rec.ownedWeapons.length ? rec.ownedWeapons : ['stick'];
  rec.upgrades = Object.assign({ luck: 0, trap: 0, greed: 0, core: 0 }, rec.upgrades || {});
  rec.claimedQuests = Array.isArray(rec.claimedQuests) ? rec.claimedQuests : [];
  rec.updatedAt = Date.now();

  if (isVipName(uname)) {
    rec.cowoncy = MAX_VIP_NUM;
    rec.essence = MAX_VIP_NUM;
    rec.ownedWeapons = ['stick', 'sword', 'wand', 'vampfang', 'dragonbow', 'celestorb'];
    const allIds = ['mouse','chick','frog','bunny','fox','boar','owl','penguin','wolf','eagle','octopus','tiger','gorilla','scorpion','unicorn','trex','shark','dragon','phoenix','mammoth','kitsune','leviathan','celestial','voidcat'];
    allIds.forEach(id => {
      const prev = rec.zoo[id];
      rec.zoo[id] = {
        count: Math.max(99, (prev && prev.count) || 99),
        lvl: Math.max(15, (prev && prev.lvl) || 15),
        xp: (prev && prev.xp) || 0
      };
    });
  }
  return rec;
}

let playersStore = {};
try {
  if (fs.existsSync(PLAYERS_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      playersStore = parsed;
    }
  }
} catch (err) {
  console.error('Failed to read players.json:', err.message);
}

function persistStore() {
  try {
    fs.writeFileSync(PLAYERS_FILE, JSON.stringify(playersStore, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write players.json:', err.message);
  }
}

const cleanName = s => String(s || '').replace(/[^A-Za-z0-9 _.-]/g, '').trim().slice(0, 20);
const send = (ws, type, data) => {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ type, data: data || {} }));
  }
};

function getPublicRoster(requesterKey = '') {
  const onlineKeys = new Set();
  wss.clients.forEach(c => {
    if (c.registered && c.playerKey) onlineKeys.add(c.playerKey);
  });

  return Object.entries(playersStore)
    .filter(([key, rec]) => {
      if (!rec || !rec.username) return false;
      if (isVipName(rec.username)) return false; // keep hidden VIP account out of public roster
      return true;
    })
    .map(([key, rec]) => {
      const teamSummary = (rec.team || []).filter(Boolean).map(petId => ({
        id: petId,
        lvl: (rec.zoo && rec.zoo[petId] && rec.zoo[petId].lvl) || 1
      }));
      return {
        username: rec.username,
        lvl: rec.lvl || 1,
        wins: rec.wins || 0,
        online: onlineKeys.has(key),
        isSelf: key === requesterKey,
        team: teamSummary.length ? teamSummary : [{ id: 'fox', lvl: 1 }]
      };
    });
}

function broadcastLobby() {
  wss.clients.forEach(client => {
    if (client.registered && client.playerKey) {
      const myRec = playersStore[client.playerKey] || {};
      send(client, 'lobby_update', {
        players: getPublicRoster(client.playerKey),
        friends: Array.isArray(myRec.friends) ? myRec.friends : []
      });
    }
  });
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, players: Object.keys(playersStore).length }));
  }
  const indexPath = path.join(__dirname, 'public', 'index.html');
  fs.readFile(indexPath, 'utf8', (err, html) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('index.html missing in public/');
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 131072 });

wss.on('connection', ws => {
  ws.registered = false;
  ws.playerKey = '';

  ws.on('message', raw => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
    const d = (msg && msg.data) || {};

    if (msg.type === 'login') {
      const uname = cleanName(d.username);
      if (!uname) {
        return send(ws, 'error', { msg: 'Please enter a valid username.' });
      }
      const key = uname.toLowerCase();
      const existing = playersStore[key];
      const record = sanitizePlayer(existing || { username: uname }, uname);
      playersStore[key] = record;
      persistStore();

      ws.registered = true;
      ws.playerKey = key;

      send(ws, 'login_ok', {
        username: record.username,
        isVip: isVipName(record.username),
        state: record,
        players: getPublicRoster(key)
      });
      broadcastLobby();
      return;
    }

    if (!ws.registered || !ws.playerKey) return;

    if (msg.type === 'sync_state') {
      const currentRec = playersStore[ws.playerKey] || defaultPlayerRecord(d.username || ws.playerKey);
      const merged = sanitizePlayer(Object.assign({}, currentRec, d.state || {}, {
        username: currentRec.username || d.username || ws.playerKey
      }), currentRec.username || ws.playerKey);
      playersStore[ws.playerKey] = merged;
      persistStore();
      send(ws, 'saved_ok', { updatedAt: merged.updatedAt });
      broadcastLobby();
      return;
    }
  if (msg.type === 'start_fight') {
    const mob = pickFightMob(d.mobId || msg.mobId);
    send(ws, 'fight_started', { mob });
    return;
  }

  if (msg.type === 'send_gift') {
    const sender = playersStore[ws.playerKey];
    const targetName = cleanName(d.toUser || msg.toUser || '');
    const targetKey = targetName.toLowerCase();
    const recipient = playersStore[targetKey];
    const gType = d.giftType || msg.giftType;
    const gVal = d.value !== undefined ? d.value : msg.value;

    const result = handleGift(sender, recipient, gType, gVal);
    if (!result.ok) {
      return send(ws, 'gift_result', { ok: false, msg: result.message });
    }

    playersStore[ws.playerKey] = sanitizePlayer(sender, sender.username || ws.playerKey);
    playersStore[targetKey] = sanitizePlayer(recipient, recipient.username || targetName);
    persistStore();
    broadcastLobby();

    send(ws, 'gift_result', {
      ok: true,
      msg: result.message,
      state: playersStore[ws.playerKey]
    });
    return;
  }

    if (msg.type === 'toggle_friend') {
      const targetName = cleanName(d.target);
      const targetKey = targetName.toLowerCase();
      if (!targetKey || targetKey === ws.playerKey || isVipName(targetName)) return;
      if (!playersStore[targetKey]) return send(ws, 'error', { msg: 'Player not found on server.' });

      const me = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const idx = me.friends.indexOf(targetKey);
      let nowFriend = false;
      if (idx >= 0) {
        me.friends.splice(idx, 1);
      } else {
        me.friends.push(targetKey);
        nowFriend = true;
      }
      playersStore[ws.playerKey] = me;
      persistStore();

      send(ws, 'friend_updated', {
        target: playersStore[targetKey].username,
        isFriend: nowFriend,
        friends: me.friends
      });
      broadcastLobby();
      return;
    }

    if (msg.type === 'fight_player') {
      const targetKey = cleanName(d.target).toLowerCase();
      const challenger = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const defender = playersStore[targetKey] ? sanitizePlayer(playersStore[targetKey], targetKey) : null;
      if (!defender) {
        return send(ws, 'error', { msg: 'Opponent profile not found on server.' });
      }

      const won = Boolean(d.won);
      const rewardCow = Math.max(100, (defender.lvl || 1) * 95);
      const rewardXp = Math.max(35, (defender.lvl || 1) * 20);

      if (won && !isVipName(challenger.username)) {
        challenger.cowoncy += rewardCow;
        challenger.wins += 1;
        challenger.streak += 1;
        challenger.xp += rewardXp;
        while (challenger.xp >= Math.floor(100 * Math.pow(1.25, challenger.lvl - 1))) {
          challenger.xp -= Math.floor(100 * Math.pow(1.25, challenger.lvl - 1));
          challenger.lvl += 1;
        }
      } else if (!won) {
        challenger.streak = 0;
      }

      playersStore[ws.playerKey] = sanitizePlayer(challenger, challenger.username);
      persistStore();

      send(ws, 'fight_settled', {
        won,
        opponent: defender.username,
        rewardCow: won ? rewardCow : 0,
        rewardXp: won ? rewardXp : 0,
        state: playersStore[ws.playerKey]
      });
      broadcastLobby();
      return;
    }

    if (msg.type === 'get_lobby') {
      const me = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      send(ws, 'lobby_update', {
        players: getPublicRoster(ws.playerKey),
        friends: me.friends
      });
    }
  });

  ws.on('close', () => {
    broadcastLobby();
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('OwO RPG & Zoo Multiplayer Server running on port ' + PORT);
});
