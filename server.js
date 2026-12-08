const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const PLAYERS_FILE = path.join(DATA_DIR, 'players.json');
const VIP_USER = 'vanshsaini001';
const MAX_VIP_NUM = 999999999;

const CUSTOM_MOBS = [
  { id: 'slime_king', name: 'Slime King', emoji: '🟢', rarity: 'Uncommon', hp: 140, str: 24, mag: 18, cow: 220, xp: 55 },
  { id: 'dire_wolf', name: 'Dire Wolf Alpha', emoji: '🐺', rarity: 'Rare', hp: 230, str: 42, mag: 26, cow: 460, xp: 105 },
  { id: 'ancient_golem', name: 'Ancient Golem', emoji: '🗿', rarity: 'Epic', hp: 420, str: 68, mag: 40, cow: 980, xp: 210 },
  { id: 'abyss_dragon', name: 'Abyssal Dragon', emoji: '🐉', rarity: 'Legendary', hp: 740, str: 118, mag: 112, cow: 2200, xp: 450 },
  { id: 'void_emperor', name: 'Void Sovereign', emoji: '👑', rarity: 'Hidden', hp: 1150, str: 165, mag: 170, cow: 4500, xp: 850 }
];

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const cleanName = s => String(s || '').replace(/[^A-Za-z0-9 _.-]/g, '').trim().slice(0, 20);
const cleanPass = s => String(s || '').trim().slice(0, 64);

function hashPassword(secret) {
  return crypto.createHash('sha256').update(String(secret || '')).digest('hex');
}

function isVipName(name) {
  return typeof name === 'string' && name.trim().toLowerCase() === VIP_USER;
}

function normalizeSlots(arr, fallback = [null, null, null]) {
  const list = Array.isArray(arr) ? arr.slice(0, 3) : fallback.slice(0, 3);
  while (list.length < 3) list.push(null);
  return list.map(v => (typeof v === 'string' && v.trim() ? v.trim() : null));
}

function defaultPlayerRecord(username, passwordHash = '') {
  return {
    username,
    passwordHash,
    lvl: 1,
    xp: 0,
    cowoncy: 500,
    essence: 10,
    bonusLuck: 0,
    hunts: 0,
    wins: 0,
    streak: 0,
    lastDaily: 0,
    prayLeft: 0,
    friends: [],
    friendRequestsIn: [],
    friendRequestsOut: [],
    zoo: {
      mouse: { count: 1, lvl: 1, xp: 0 },
      fox: { count: 1, lvl: 1, xp: 0 }
    },
    team: ['fox', 'mouse', null],
    teamWeapons: ['stick', null, null],
    ownedWeapons: ['stick'],
    upgrades: { luck: 0, trap: 0, greed: 0, core: 0 },
    claimedQuests: [],
    customMobId: 'slime_king',
    updatedAt: Date.now()
  };
}

function sanitizePlayer(raw, fallbackName) {
  const uname = cleanName(raw && raw.username ? raw.username : fallbackName) || 'Player';
  const base = defaultPlayerRecord(uname, raw && raw.passwordHash ? raw.passwordHash : '');
  const src = raw && typeof raw === 'object' ? raw : {};
  const rec = Object.assign({}, base, src);

  rec.username = uname;
  rec.passwordHash = typeof rec.passwordHash === 'string' ? rec.passwordHash : '';
  rec.lvl = Math.max(1, parseInt(rec.lvl, 10) || 1);
  rec.xp = Math.max(0, parseInt(rec.xp, 10) || 0);
  rec.cowoncy = Number.isFinite(Number(rec.cowoncy)) ? Math.max(0, Number(rec.cowoncy)) : 500;
  rec.essence = Number.isFinite(Number(rec.essence)) ? Math.max(0, Number(rec.essence)) : 10;
  rec.bonusLuck = Number.isFinite(Number(rec.bonusLuck)) ? Math.max(0, Number(rec.bonusLuck)) : 0;
  rec.hunts = Math.max(0, parseInt(rec.hunts, 10) || 0);
  rec.wins = Math.max(0, parseInt(rec.wins, 10) || 0);
  rec.streak = Math.max(0, parseInt(rec.streak, 10) || 0);
  rec.lastDaily = Number(rec.lastDaily) || 0;
  rec.prayLeft = Math.max(0, parseInt(rec.prayLeft, 10) || 0);

  rec.friends = Array.isArray(rec.friends)
    ? [...new Set(rec.friends.map(f => cleanName(f).toLowerCase()).filter(Boolean))]
    : [];
  rec.friendRequestsIn = Array.isArray(rec.friendRequestsIn)
    ? [...new Set(rec.friendRequestsIn.map(f => cleanName(f).toLowerCase()).filter(Boolean))]
    : [];
  rec.friendRequestsOut = Array.isArray(rec.friendRequestsOut)
    ? [...new Set(rec.friendRequestsOut.map(f => cleanName(f).toLowerCase()).filter(Boolean))]
    : [];

  rec.zoo = rec.zoo && typeof rec.zoo === 'object' && !Array.isArray(rec.zoo)
    ? Object.assign({}, rec.zoo)
    : Object.assign({}, base.zoo);

  rec.team = normalizeSlots(rec.team, base.team);
  rec.teamWeapons = normalizeSlots(rec.teamWeapons, base.teamWeapons);

  rec.ownedWeapons = Array.isArray(rec.ownedWeapons) && rec.ownedWeapons.length
    ? [...new Set(rec.ownedWeapons)]
    : ['stick'];

  rec.upgrades = Object.assign({ luck: 0, trap: 0, greed: 0, core: 0 }, rec.upgrades || {});
  rec.claimedQuests = Array.isArray(rec.claimedQuests) ? [...new Set(rec.claimedQuests)] : [];
  rec.customMobId = CUSTOM_MOBS.some(m => m.id === rec.customMobId) ? rec.customMobId : 'slime_king';
  rec.updatedAt = Date.now();

  if (isVipName(uname)) {
    rec.cowoncy = MAX_VIP_NUM;
    rec.essence = MAX_VIP_NUM;
    rec.bonusLuck = Math.max(rec.bonusLuck, 998.99);
    rec.ownedWeapons = ['stick', 'sword', 'wand', 'vampfang', 'dragonbow', 'celestorb'];
    const allIds = [
      'mouse','chick','frog','bunny','fox','boar','owl','penguin',
      'wolf','eagle','octopus','tiger','gorilla','scorpion','unicorn','trex',
      'shark','dragon','phoenix','mammoth','kitsune','leviathan','celestial','voidcat'
    ];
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

function toSafeClientState(rec) {
  const safe = Object.assign({}, rec);
  delete safe.passwordHash;
  return safe;
}

let playersStore = {};
try {
  if (fs.existsSync(PLAYERS_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        const cleanK = cleanName(k).toLowerCase();
        if (cleanK) {
          playersStore[cleanK] = sanitizePlayer(v, (v && v.username) || cleanK);
        }
      }
    }
  }
} catch (err) {
  console.error('Failed to read players.json:', err.message);
}

function persistStore() {
  try {
    const tmpFile = PLAYERS_FILE + '.tmp';
    fs.writeFileSync(tmpFile, JSON.stringify(playersStore, null, 2), 'utf8');
    fs.renameSync(tmpFile, PLAYERS_FILE);
  } catch (err) {
    console.error('Failed to write players.json:', err.message);
  }
}

const send = (ws, type, data) => {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ type, data: data || {} }));
  }
};

function sendToPlayerKey(playerKey, type, data) {
  const targetK = String(playerKey || '').toLowerCase();
  wss.clients.forEach(client => {
    if (client.registered && client.playerKey === targetK) {
      send(client, type, data);
    }
  });
}

function getPublicRoster(requesterKey = '') {
  const onlineKeys = new Set();
  wss.clients.forEach(c => {
    if (c.registered && c.playerKey) onlineKeys.add(c.playerKey);
  });

  return Object.entries(playersStore)
    .filter(([key, rec]) => rec && rec.username)
    .map(([key, rec]) => {
      const teamSummary = (rec.team || []).filter(Boolean).map(petId => ({
        id: petId,
        lvl: (rec.zoo && rec.zoo[petId] && rec.zoo[petId].lvl) || 1
      }));
      return {
        username: rec.username,
        isVip: isVipName(rec.username),
        lvl: rec.lvl || 1,
        wins: rec.wins || 0,
        cowoncy: rec.cowoncy || 0,
        online: onlineKeys.has(key),
        isSelf: key === requesterKey,
        team: teamSummary.length ? teamSummary : [{ id: 'fox', lvl: 1 }]
      };
    });
}

function pushLobbyToUser(playerKey) {
  const key = String(playerKey || '').toLowerCase();
  if (!key || !playersStore[key]) return;
  const rec = sanitizePlayer(playersStore[key], key);
  playersStore[key] = rec;
  sendToPlayerKey(key, 'lobby_update', {
    players: getPublicRoster(key),
    friends: rec.friends,
    friendRequestsIn: rec.friendRequestsIn,
    friendRequestsOut: rec.friendRequestsOut
  });
}

function broadcastLobby() {
  wss.clients.forEach(client => {
    if (client.registered && client.playerKey && playersStore[client.playerKey]) {
      pushLobbyToUser(client.playerKey);
    }
  });
}

function applyGift(senderRec, recipientRec, giftType, rawValue) {
  const senderVip = isVipName(senderRec.username);
  const recipientVip = isVipName(recipientRec.username);

  if (giftType === 'cowoncy') {
    const amount = Math.floor(Number(rawValue));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, msg: 'Sahi cowoncy amount daalein.' };
    }
    if (!senderVip && senderRec.cowoncy < amount) {
      return { ok: false, msg: 'Aapke paas itni cowoncy nahi hai.' };
    }
    if (!senderVip) senderRec.cowoncy -= amount;
    if (!recipientVip) recipientRec.cowoncy += amount;
    return { ok: true, msg: `${amount.toLocaleString()} 🪙 gift bhej diya gaya!` };
  }

  if (giftType === 'essence') {
    const amount = Math.floor(Number(rawValue));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, msg: 'Sahi essence amount daalein.' };
    }
    if (!senderVip && senderRec.essence < amount) {
      return { ok: false, msg: 'Aapke paas itna essence nahi hai.' };
    }
    if (!senderVip) senderRec.essence -= amount;
    if (!recipientVip) recipientRec.essence += amount;
    return { ok: true, msg: `${amount.toLocaleString()} 🔮 essence bhej diya gaya!` };
  }

  if (giftType === 'luck') {
    const luckVal = Number(rawValue);
    if (!Number.isFinite(luckVal) || luckVal <= 0 || luckVal > 50) {
      return { ok: false, msg: '0.05 se 50 ke beech luck value daalein.' };
    }
    const rounded = +luckVal.toFixed(2);
    if (!senderVip && (senderRec.bonusLuck || 0) < rounded) {
      return { ok: false, msg: 'Aapke paas itna bonus luck nahi hai.' };
    }
    if (!senderVip) senderRec.bonusLuck = +Math.max(0, (senderRec.bonusLuck || 0) - rounded).toFixed(2);
    recipientRec.bonusLuck = +((recipientRec.bonusLuck || 0) + rounded).toFixed(2);
    return { ok: true, msg: `+${rounded.toFixed(2)}x luck gift bhej diya gaya!` };
  }

  if (giftType === 'pet') {
    const petId = String(rawValue || '').trim().toLowerCase();
    if (!petId) {
      return { ok: false, msg: 'Pet chunein ya pet ID daalein.' };
    }
    const senderPet = senderRec.zoo && senderRec.zoo[petId];
    if (!senderVip && (!senderPet || (senderPet.count || 0) < 1)) {
      return { ok: false, msg: 'Aapke paas ye pet nahi hai.' };
    }

    const transferredLvl = senderPet ? Math.max(1, senderPet.lvl || 1) : 1;
    if (!senderVip) {
      senderPet.count -= 1;
      if (senderPet.count <= 0) {
        delete senderRec.zoo[petId];
        senderRec.team = senderRec.team.map(id => (id === petId ? null : id));
      }
    }

    if (!recipientRec.zoo[petId]) {
      recipientRec.zoo[petId] = { count: 1, lvl: transferredLvl, xp: 0 };
    } else {
      recipientRec.zoo[petId].count = (recipientRec.zoo[petId].count || 0) + 1;
      recipientRec.zoo[petId].lvl = Math.max(recipientRec.zoo[petId].lvl || 1, transferredLvl);
    }

    return { ok: true, msg: `Pet (${petId}) gift bhej diya gaya!` };
  }

  return { ok: false, msg: 'Galat gift type.' };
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

const wss = new WebSocketServer({ server, maxPayload: 262144 });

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
      const pass = cleanPass(d.password);
      if (!uname) {
        return send(ws, 'error', { msg: 'Please enter a valid username.' });
      }
      if (!pass || pass.length < 4) {
        return send(ws, 'error', { msg: 'Password / PIN kam se kam 4 characters ka hona chahiye.' });
      }

      const key = uname.toLowerCase();
      const existing = playersStore[key];
      const incomingHash = hashPassword(pass);

      let record;
      if (existing) {
        if (!existing.passwordHash) {
          existing.passwordHash = incomingHash;
        } else if (existing.passwordHash !== incomingHash) {
          return send(ws, 'error', { msg: 'Galat Password! Is account ka sahi password daalein.' });
        }
        record = sanitizePlayer(existing, uname);
      } else {
        record = sanitizePlayer(defaultPlayerRecord(uname, incomingHash), uname);
      }

      playersStore[key] = record;
      persistStore();

      ws.registered = true;
      ws.playerKey = key;

      send(ws, 'login_ok', {
        username: record.username,
        isVip: isVipName(record.username),
        state: toSafeClientState(record),
        players: getPublicRoster(key),
        customMobs: CUSTOM_MOBS
      });
      broadcastLobby();
      return;
    }

    if (!ws.registered || !ws.playerKey || !playersStore[ws.playerKey]) return;

    if (msg.type === 'sync_state') {
      if (!d.state || typeof d.state !== 'object') return;
      const currentRec = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const safeIncoming = Object.assign({}, d.state);
      delete safeIncoming.passwordHash;

      const merged = sanitizePlayer(
        Object.assign({}, currentRec, safeIncoming, {
          username: currentRec.username,
          passwordHash: currentRec.passwordHash,
          friends: currentRec.friends,
          friendRequestsIn: currentRec.friendRequestsIn,
          friendRequestsOut: currentRec.friendRequestsOut,
          team: normalizeSlots(safeIncoming.team, currentRec.team),
          teamWeapons: normalizeSlots(safeIncoming.teamWeapons, currentRec.teamWeapons)
        }),
        currentRec.username
      );
      playersStore[ws.playerKey] = merged;
      persistStore();
      send(ws, 'saved_ok', { updatedAt: merged.updatedAt, state: toSafeClientState(merged) });
      broadcastLobby();
      return;
    }

    if (msg.type === 'send_friend_request') {
      const targetName = cleanName(d.target);
      const targetKey = targetName.toLowerCase();
      if (!targetKey || targetKey === ws.playerKey) return;
      if (!playersStore[targetKey]) return send(ws, 'error', { msg: 'Player not found on server.' });

      const me = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const them = sanitizePlayer(playersStore[targetKey], targetKey);

      if (me.friends.includes(targetKey)) {
        return send(ws, 'error', { msg: `${them.username} pehle se aapke friend hain.` });
      }
      if (!me.friendRequestsOut.includes(targetKey)) me.friendRequestsOut.push(targetKey);
      if (!them.friendRequestsIn.includes(ws.playerKey)) them.friendRequestsIn.push(ws.playerKey);

      playersStore[ws.playerKey] = me;
      playersStore[targetKey] = them;
      persistStore();

      send(ws, 'friend_action_ok', { msg: `Friend request bhej di gayi: ${them.username}` }); sendToPlayerKey(targetKey, 'friend_request_received', { from: me.username, msg: `👋 ${me.username} ne aapko Friend Request bheji hai!`
      });
      broadcastLobby();
      return;
    }

    if (msg.type === 'respond_friend_request') {
      const targetName = cleanName(d.target);
      const targetKey = targetName.toLowerCase();
      const accept = Boolean(d.accept);
      if (!targetKey || !playersStore[targetKey]) return;

      const me = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const them = sanitizePlayer(playersStore[targetKey], targetKey);

      me.friendRequestsIn = me.friendRequestsIn.filter(x => x !== targetKey);
      them.friendRequestsOut = them.friendRequestsOut.filter(x => x !== ws.playerKey);

      if (accept) {
        if (!me.friends.includes(targetKey)) me.friends.push(targetKey);
        if (!them.friends.includes(ws.playerKey)) them.friends.push(ws.playerKey);
      }

      playersStore[ws.playerKey] = me;
      playersStore[targetKey] = them;
      persistStore();

      send(ws, 'friend_action_ok', {
        msg: accept ? `💚 ${them.username} ab aapke friend hain!` : `${them.username} ki request decline kar di gayi.`
      });
      sendToPlayerKey(targetKey, 'friend_action_ok', {
        msg: accept ? `💚 ${me.username} ne aapki friend request accept kar li!` : `${me.username} ne friend request decline kar di.`
      });
      broadcastLobby();
      return;
    }

    if (msg.type === 'remove_friend') {
      const targetName = cleanName(d.target);
      const targetKey = targetName.toLowerCase();
      if (!targetKey || !playersStore[targetKey]) return;

      const me = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const them = sanitizePlayer(playersStore[targetKey], targetKey);

      me.friends = me.friends.filter(x => x !== targetKey);
      them.friends = them.friends.filter(x => x !== ws.playerKey);

      playersStore[ws.playerKey] = me;
      playersStore[targetKey] = them;
      persistStore();

      send(ws, 'friend_action_ok', { msg: `${them.username} ko friends se hata diya gaya.` });
      broadcastLobby();
      return;
    }

    if (msg.type === 'send_chat') {
      const text = String(d.text || '').trim().slice(0, 240);
      if (!text) return;
      const toUser = cleanName(d.toUser);
      const sender = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);

      const payload = {
        from: sender.username,
        to: toUser || 'All',
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      if (toUser && toUser.toLowerCase() !== 'all') {
        const targetKey = toUser.toLowerCase();
        send(ws, 'chat_message', payload);
        sendToPlayerKey(targetKey, 'chat_message', payload);
      } else {
        wss.clients.forEach(client => {
          if (client.registered) send(client, 'chat_message', payload);
        });
      }
      return;
    }

    if (msg.type === 'voice_signal') {
      const targetKey = cleanName(d.target).toLowerCase();
      if (!targetKey || !d.signal) return;
      const sender = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      sendToPlayerKey(targetKey, 'voice_signal', {
        from: sender.username,
        signal: d.signal
      });
      return;
    }

    if (msg.type === 'fight_invite') {
      const targetKey = cleanName(d.target).toLowerCase();
      if (!targetKey || targetKey === ws.playerKey || !playersStore[targetKey]) {
        return send(ws, 'error', { msg: 'Opponent player not found.' });
      }
      const host = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const guest = sanitizePlayer(playersStore[targetKey], targetKey);
      const guestTeam = (guest.team || []).filter(Boolean).map(petId => ({
        id: petId,
        lvl: (guest.zoo && guest.zoo[petId] && guest.zoo[petId].lvl) || 1
      }));

      sendToPlayerKey(targetKey, 'fight_challenge_in', {
        host: host.username,
        guest: guest.username,
        guestTeam
      });
      send(ws, 'fight_lobby_update', {
        host: host.username,
        guest: guest.username,
        guestReady: false,
        guestTeam
      });
      return;
    }

    if (msg.type === 'fight_set_ready') {
      const hostKey = cleanName(d.host).toLowerCase();
      if (!hostKey || !playersStore[hostKey]) return;
      const guest = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const ready = Boolean(d.ready);
      const guestTeam = (guest.team || []).filter(Boolean).map(petId => ({
        id: petId,
        lvl: (guest.zoo && guest.zoo[petId] && guest.zoo[petId].lvl) || 1
      }));

      sendToPlayerKey(hostKey, 'fight_lobby_update', {
        host: playersStore[hostKey].username,
        guest: guest.username,
        guestReady: ready,
        guestTeam
      });
      send(ws, 'fight_lobby_update', {
        host: playersStore[hostKey].username,
        guest: guest.username,
        guestReady: ready,
        guestTeam
      });
      return;
    }

    if (msg.type === 'fight_host_start') {
      const guestKey = cleanName(d.guest).toLowerCase();
      if (!guestKey || !playersStore[guestKey]) return;
      const host = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const guest = sanitizePlayer(playersStore[guestKey], guestKey);
      const hostTeam = (host.team || []).filter(Boolean).map(petId => ({
        id: petId,
        lvl: (host.zoo && host.zoo[petId] && host.zoo[petId].lvl) || 1
      }));
      const guestTeam = (guest.team || []).filter(Boolean).map(petId => ({
        id: petId,
        lvl: (guest.zoo && guest.zoo[petId] && guest.zoo[petId].lvl) || 1
      }));

      const startPayload = {
        host: host.username,
        guest: guest.username,
        hostTeam,
        guestTeam
      };
      send(ws, 'fight_begin_sync', startPayload);
      sendToPlayerKey(guestKey, 'fight_begin_sync', startPayload);
      return;
    }

    if (msg.type === 'delete_player_account') {
      if (!isVipName(ws.playerKey)) {
        return send(ws, 'error', { msg: 'Sirf VIP admin accounts delete kar sakta hai.' });
      }
      const targetName = cleanName(d.target);
      const targetKey = targetName.toLowerCase();
      if (!targetKey) {
        return send(ws, 'error', { msg: 'Target username missing.' });
      }
      if (targetKey === ws.playerKey || isVipName(targetName)) {
        return send(ws, 'error', { msg: 'VIP admin account delete nahi ho sakta.' });
      }
      if (!playersStore[targetKey]) {
        return send(ws, 'error', { msg: 'Ye player server par nahi mila.' });
      }

      delete playersStore[targetKey];
      Object.values(playersStore).forEach(rec => {
        if (rec) {
          if (Array.isArray(rec.friends)) rec.friends = rec.friends.filter(f => f !== targetKey);
          if (Array.isArray(rec.friendRequestsIn)) rec.friendRequestsIn = rec.friendRequestsIn.filter(f => f !== targetKey);
          if (Array.isArray(rec.friendRequestsOut)) rec.friendRequestsOut = rec.friendRequestsOut.filter(f => f !== targetKey);
        }
      });
      persistStore();

      wss.clients.forEach(client => {
        if (client.registered && client.playerKey === targetKey) {
          client.registered = false;
          client.playerKey = '';
          send(client, 'account_deleted', { msg: 'Aapka account VIP admin dwara delete kar diya gaya hai.' });
        }
      });

      send(ws, 'admin_delete_ok', { target: targetName, msg: `${targetName} ka account delete kar diya gaya.` });
      broadcastLobby();
      return;
    }

    if (msg.type === 'send_gift') {
      const targetName = cleanName(d.toUser);
      const targetKey = targetName.toLowerCase();
      if (!targetKey) {
        return send(ws, 'gift_result', { ok: false, msg: 'Recipient username daalein.' });
      }
      if (targetKey === ws.playerKey) {
        return send(ws, 'gift_result', { ok: false, msg: 'Khud ko gift nahi bhej sakte.' });
      }
      if (!playersStore[targetKey]) {
        return send(ws, 'gift_result', { ok: false, msg: 'Ye player server par nahi mila.' });
      }

      const sender = sanitizePlayer(playersStore[ws.playerKey], ws.playerKey);
      const recipient = sanitizePlayer(playersStore[targetKey], targetKey);
      const giftType = String(d.giftType || '').trim();
      const resGift = applyGift(sender, recipient, giftType, d.value);

      if (!resGift.ok) {
        return send(ws, 'gift_result', { ok: false, msg: resGift.msg });
      }

      playersStore[ws.playerKey] = sanitizePlayer(sender, sender.username);
      playersStore[targetKey] = sanitizePlayer(recipient, recipient.username);
      persistStore();

      send(ws, 'gift_result', {
        ok: true,
        msg: resGift.msg,
        state: toSafeClientState(playersStore[ws.playerKey])
      });

      sendToPlayerKey(targetKey, 'gift_received', {
        from: sender.username,
        giftType,
        msg: `${sender.username} ne aapko gift bheja:${resGift.msg}`,
        state: toSafeClientState(playersStore[targetKey])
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

      const isFriendFight = defender.friends.includes(ws.playerKey) || challenger.friends.includes(targetKey);
      if (isFriendFight) {
        sendToPlayerKey(targetKey, 'friend_fight_alert', {
          challenger: challenger.username,
          defender: defender.username,
          challengerWon: won,
          msg: won
            ? `⚔️ Friend Alert: ${challenger.username} ne aapse battle jeet li!`
            : `⚔️ Friend Alert: ${challenger.username} ne aapse battle ki, aur aapne defend kar liya!`
        });
      }

      send(ws, 'fight_settled', {
        won,
        opponent: defender.username,
        rewardCow: won ? rewardCow : 0,
        rewardXp: won ? rewardXp : 0,
        state: toSafeClientState(playersStore[ws.playerKey])
      });
      broadcastLobby();
      return;
    }

    if (msg.type === 'get_lobby') {
      pushLobbyToUser(ws.playerKey);
    }
  });

  ws.on('close', () => {
    broadcastLobby();
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('OwO RPG & Zoo Multiplayer Server running on port ' + PORT);
});
