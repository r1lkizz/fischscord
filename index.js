require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

process.on('unhandledRejection', (err) => {
  console.error('[UnhandledRejection]', err);
});
process.on('uncaughtException', (err) => {
  console.error('[UncaughtException]', err);
});

// ─── Данные ─────────────────────────────────────────────────────────────────
let data = { users: {}, guilds: {}, tournaments: {} };
let privateData = {};

const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');

const s3 = new S3Client({
  endpoint: process.env.B2_ENDPOINT,
  region: process.env.B2_REGION,
  credentials: {
    accessKeyId: process.env.B2_KEY_ID,
    secretAccessKey: process.env.B2_APP_KEY,
  },
});

const BUCKET = process.env.B2_BUCKET;

async function loadDataFromB2() {
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: 'data.json' }));
    const str = await res.Body.transformToString();
    data = JSON.parse(str);
    console.log('[B2] data.json loaded');
  } catch (e) {
    console.log('[B2] No remote data.json yet, starting fresh');
  }
}

async function loadPrivateFromB2() {
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: 'private.json' }));
    const str = await res.Body.transformToString();
    privateData = JSON.parse(str);
    console.log('[B2] private.json loaded');
  } catch (e) {
    console.log('[B2] No remote private.json yet, starting fresh');
  }
}

let saveTimer = null;
function saveData() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await s3.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: 'data.json',
        Body: JSON.stringify(data), // compact JSON to reduce storage
        ContentType: 'application/json',
      }));
    } catch (e) {
      console.error('[B2] Upload failed:', e);
    }
  }, 60000); // 60s debounce to reduce B2 version spam
}

let privateSaveTimer = null;
function savePrivate() {
  clearTimeout(privateSaveTimer);
  privateSaveTimer = setTimeout(async () => {
    try {
      await s3.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: 'private.json',
        Body: JSON.stringify(privateData, null, 2),
        ContentType: 'application/json',
      }));
    } catch (e) {
      console.error('[B2] private.json upload failed:', e);
    }
  }, 2000);
}

function getUser(userId) {
  if (!data.users[userId]) {
    data.users[userId] = {
      money: 0, xp: 0, level: 1,
      inventory: [], rods: ['Basic Rod'], equippedRod: 'Basic Rod',
      items: [], quests: {}, stats: {
        caught: 0, sold: 0, totalEarned: 0, itemsFound: 0, questsDone: 0,
        mutations: 0, tournamentsWon: 0, enchantRelics: 0, islandsVisited: [],
      },
      lastDaily: 0, lastCast: 0, lastFindItem: 0,
      fishbook: {}, guild: null, autocast: null,
      activeEffects: {}, lastAutocastStats: null, rodEnchants: {},
      currentIsland: 'Moosewood',
      ownedBoats: ['Rowboat'], equippedBoat: 'Rowboat',
      travelUntil: 0, travelTarget: null,
      unlockedIslands: ['Moosewood', 'Ocean', 'Fischmas Village'],
      autofind: null,
      lastAutofindStats: null,
      pendingConfirm: null,
      lastWeatherSeen: null,
      eventQuests: {}, lastAdvent: 0,
      peppermints: 0,
      lang: 'en',
      achievements: { claimed: {} },
      bait: {},
      equippedBait: null,
      firstSeen: Date.now(),
      playTimeMs: 0,
      lastSeen: Date.now(),
      rodMastery: {},
      contracts: { dateKey: '', list: [], claimedDateKey: '' },
      tipsEnabled: true,
    };
    saveData();
  }

  const u = data.users[userId];
  if (!u.quests) u.quests = {};
  if (!u.items) u.items = [];
  if (!u.rods) u.rods = ['Basic Rod'];
  if (!u.equippedRod) u.equippedRod = u.rods[0] || 'Basic Rod';
  if (typeof u.xp !== 'number') u.xp = 0;
  if (typeof u.level !== 'number') u.level = 1;
  if (!u.stats) u.stats = { caught: 0, sold: 0, totalEarned: 0, itemsFound: 0, questsDone: 0 };
  if (typeof u.stats.mutations !== 'number') u.stats.mutations = 0;
  if (typeof u.stats.tournamentsWon !== 'number') u.stats.tournamentsWon = 0;
  if (typeof u.stats.enchantRelics !== 'number') u.stats.enchantRelics = 0;
  if (!Array.isArray(u.stats.islandsVisited)) u.stats.islandsVisited = [];
  if (typeof u.lastDaily !== 'number') u.lastDaily = 0;
  if (typeof u.lastCast !== 'number') u.lastCast = 0;
  if (typeof u.lastFindItem !== 'number') u.lastFindItem = 0;
  if (!u.fishbook) u.fishbook = {};
  if (!u.guild) u.guild = null;
  if (u.autocast === undefined) u.autocast = null;
  if (!u.activeEffects) u.activeEffects = {};
  if (u.lastAutocastStats === undefined) u.lastAutocastStats = null;
  if (!u.rodEnchants) u.rodEnchants = {};
  if (!u.currentIsland) u.currentIsland = 'Moosewood';
  if (!Array.isArray(u.unlockedIslands)) u.unlockedIslands = ['Moosewood'];
  if (!u.unlockedIslands.includes('Ocean')) u.unlockedIslands.push('Ocean');
  if (!u.unlockedIslands.includes('Fischmas Village')) u.unlockedIslands.push('Fischmas Village'); // event island is free for everyone
  if (u.autofind === undefined) u.autofind = null;
  if (u.lastAutofindStats === undefined) u.lastAutofindStats = null;
  if (!u.ownedBoats) u.ownedBoats = ['Rowboat'];
  if (!u.equippedBoat) u.equippedBoat = 'Rowboat';
  if (typeof u.travelUntil !== 'number') u.travelUntil = 0;
  if (!u.travelTarget) u.travelTarget = null;
  if (u.pendingConfirm === undefined) u.pendingConfirm = null;
  if (!u.eventQuests) u.eventQuests = {};
  if (typeof u.lastAdvent !== 'number') u.lastAdvent = 0;
  if (typeof u.peppermints !== 'number' || !isFinite(u.peppermints)) u.peppermints = 0;
  if (!SUPPORTED_LANGS.includes(u.lang)) u.lang = 'en';
  if (!u.achievements || typeof u.achievements !== 'object') u.achievements = { claimed: {} };
  if (!u.achievements.claimed) u.achievements.claimed = {};
  if (!u.bait) u.bait = {}; // baitName -> count
  if (u.equippedBait === undefined) u.equippedBait = null;
  if (typeof u.firstSeen !== 'number') u.firstSeen = Date.now();
  if (typeof u.playTimeMs !== 'number') u.playTimeMs = 0;
  if (typeof u.lastSeen !== 'number') u.lastSeen = Date.now();
  if (!u.rodMastery || typeof u.rodMastery !== 'object') u.rodMastery = {};
  if (!u.contracts || typeof u.contracts !== 'object') u.contracts = { dateKey: '', list: [], claimedDateKey: '' };
  if (typeof u.tipsEnabled !== 'boolean') u.tipsEnabled = true;

  // Compact stored fish to reduce data.json size (image/island/xp can be derived from FISH)
  if (Array.isArray(u.inventory)) {
    for (const f of u.inventory) {
      if (!f || typeof f !== 'object') continue;
      if ('image' in f) delete f.image;
      if ('island' in f) delete f.island;
      if ('xp' in f) delete f.xp;
      if ('enchanted' in f && !f.enchanted) delete f.enchanted;
      if (f.mutation == null) delete f.mutation;
      if (f.mutationMult === 1) delete f.mutationMult;
    }
  }

  return u;
}

function xpForLevel(level) {
  return 100 + (level - 1) * 50;
}

function addXP(user, amount) {
  user.xp += amount;
  let leveled = false;
  while (user.xp >= xpForLevel(user.level)) {
    user.xp -= xpForLevel(user.level);
    user.level += 1;
    leveled = true;
  }
  saveData();
  return leveled;
}

// ─── Приватные каналы ───────────────────────────────────────────────────────
const pendingDeletes = new Map();
const PRIVATE_CATEGORY_NAME = 'FISCH PRIVATE';

// ─── Картинки ───────────────────────────────────────────────────────────────
function wiki(name) {
  return `https://wsrv.nl/?url=static.wikia.nocookie.net/fisch/images/${name}&w=128&h=128&output=png`;
}

const ISLAND_IMAGES = {
  Moosewood: 'https://static.wikitide.net/fischwiki/f/fd/Moosewood.png',
  Ocean: 'https://static.wikitide.net/fischwiki/thumb/8/85/Desolate_Deep.png/275px-Desolate_Deep.png',
  'Ancient Isle': 'https://static.wikitide.net/fischwiki/c/c2/AncientIslesFar.png',
  'Roslit Bay': 'https://wsrv.nl/?url=static.wikitide.net/fischwiki/5/5f/RoslitFar.png&w=256&h=128&output=png',
  'Mushgrove Swamp': 'https://static.wikitide.net/fischwiki/thumb/3/32/RoslitFar.png/275px-RoslitFar.png',
  'Snowcap Island': 'https://static.wikitide.net/fischwiki/thumb/9/9b/Snowcap_Island.png/275px-Snowcap_Island.png',
  'Forsaken Shores': null,
  'Terrapin Island': null,
  'The Depths': null,
  'Desolate Deep': null,
  'Keepers Altar': null,
  'Sunstone Island': 'https://wsrv.nl/?url=static.wikia.nocookie.net/fisch/images/5/57/Sunstone.png&w=512&h=256&output=png',
  Atlantis: 'https://wsrv.nl/?url=static.wikia.nocookie.net/fisch/images/e/ee/Atlantis.png&w=512&h=256&output=png',
  Nevermoor: 'https://wsrv.nl/?url=static.wikia.nocookie.net/fisch/images/3/3e/Northern_Expedition_entrance_portal.png&w=512&h=256&output=png',
  'Grand Reef': 'https://static.wikitide.net/fischwiki/thumb/8/85/Desolate_Deep.png/275px-Desolate_Deep.png',
  'Volcanic Vents': 'https://static.wikitide.net/fischwiki/thumb/4/41/Roslit_Volcano.png/275px-Roslit_Volcano.png',
  'Verdant Shoals': 'https://static.wikitide.net/fischwiki/thumb/3/32/RoslitFar.png/275px-RoslitFar.png',
  'The Archives': 'https://static.wikitide.net/fischwiki/thumb/2/2f/Keepers_Altar.png/275px-Keepers_Altar.png',
  'Fischmas Village': 'https://static.wikitide.net/fischwiki/6/66/Fischmas_3.png',
};

const IMG = {
  Minnow: 'https://static.wikitide.net/fischwiki/thumb/8/8e/Minnow.png/200px-Minnow.png',
  Bluegill: 'https://static.wikitide.net/fischwiki/thumb/a/a2/Bluegill.png/250px-Bluegill.png',
  Carp: 'https://static.wikitide.net/fischwiki/thumb/a/a8/Carp.png/250px-Carp.png',
  Sardine: 'https://static.wikitide.net/fischwiki/thumb/0/04/Sardine.png/250px-Sardine.png',
  Anchovy: 'https://static.wikitide.net/fischwiki/thumb/7/79/Anchovy.png/250px-Anchovy.png',
  Salmon: 'https://static.wikitide.net/fischwiki/thumb/e/e0/Salmon.png/250px-Salmon.png',
  Trout: 'https://static.wikitide.net/fischwiki/thumb/6/66/Trout.png/250px-Trout.png',
  Catfish: 'https://static.wikitide.net/fischwiki/thumb/9/99/Catfish.png/250px-Catfish.png',
  Pike: 'https://static.wikitide.net/fischwiki/thumb/3/31/Pike.png/250px-Pike.png',
  Angelfish: 'https://static.wikitide.net/fischwiki/thumb/5/5c/Angelfish.png/250px-Angelfish.png',
  Kraken: 'https://static.wikitide.net/fischwiki/thumb/e/eb/The_Kraken.png/250px-The_Kraken.png',
  LeviathanBass: 'https://static.wikitide.net/fischwiki/thumb/5/51/Leviathan_Bass.png/250px-Leviathan_Bass.png',
  AbyssalDevourer: 'https://static.wikitide.net/fischwiki/thumb/4/47/Abyssal_Devourer.png/250px-Abyssal_Devourer.png',
  CelestialKoi: 'https://static.wikitide.net/fischwiki/thumb/b/bb/Celestial_Koi.png/250px-Celestial_Koi.png',
  AncientKraken: 'https://static.wikitide.net/fischwiki/thumb/2/24/Ancient_Kraken.png/250px-Ancient_Kraken.png',
  Moonfish: 'https://static.wikitide.net/fischwiki/thumb/3/39/Moonfish.png/250px-Moonfish.png',
  Starfish: 'https://static.wikitide.net/fischwiki/thumb/5/52/Starfish.png/250px-Starfish.png',
  Mackerel: 'https://static.wikitide.net/fischwiki/thumb/7/7e/Mackerel.png/250px-Mackerel.png',
  RedSnapper: 'https://static.wikitide.net/fischwiki/thumb/d/d3/Red_Snapper.png/250px-Red_Snapper.png',
  SockeyeSalmon: 'https://static.wikitide.net/fischwiki/thumb/f/f8/Sockeye_Salmon.png/200px-Sockeye_Salmon.png',
  Barracuda: 'https://static.wikitide.net/fischwiki/thumb/6/62/Barracuda.png/200px-Barracuda.png',
  Eel: 'https://static.wikitide.net/fischwiki/thumb/9/91/Eel.png/200px-Eel.png',
  Flounder: 'https://static.wikitide.net/fischwiki/thumb/8/85/Flounder.png/200px-Flounder.png',
  Snook: 'https://static.wikitide.net/fischwiki/thumb/5/55/Snook.png/200px-Snook.png',
  BullShark: 'https://static.wikitide.net/fischwiki/thumb/9/90/Bull_Shark.png/200px-Bull_Shark.png',
  WhiskerBill: 'https://static.wikitide.net/fischwiki/thumb/d/da/Whisker_Bill.png/200px-Whisker_Bill.png',
  Chub: 'https://static.wikitide.net/fischwiki/thumb/b/bd/Chub.png/200px-Chub.png',
  Perch: 'https://static.wikitide.net/fischwiki/thumb/4/43/Perch.png/200px-Perch.png',
  SeaBass: 'https://static.wikitide.net/fischwiki/thumb/3/35/Sea_Bass.png/200px-Sea_Bass.png',
  BlueTang: 'https://static.wikitide.net/fischwiki/thumb/5/58/Blue_Tang.png/200px-Blue_Tang.png',
  Butterflyfish: 'https://static.wikitide.net/fischwiki/thumb/1/16/Butterflyfish.png/200px-Butterflyfish.png',
  Clownfish: 'https://static.wikitide.net/fischwiki/thumb/c/ca/Clownfish.png/200px-Clownfish.png',
  Pufferfish: 'https://static.wikitide.net/fischwiki/thumb/b/ba/Pufferfish.png/250px-Pufferfish.png',
  RibbonEel: 'https://static.wikitide.net/fischwiki/thumb/e/ed/Ribbon_Eel.png/200px-Ribbon_Eel.png',
  DumboOctopus: 'https://static.wikitide.net/fischwiki/thumb/1/1b/Dumbo_Octopus.png/200px-Dumbo_Octopus.png',
  MantaRay: 'https://static.wikitide.net/fischwiki/thumb/e/e6/Manta_Ray.png/200px-Manta_Ray.png',
  SwampBass: 'https://static.wikitide.net/fischwiki/thumb/e/ee/Swamp_Bass.png/200px-Swamp_Bass.png',
  WhitePerch: 'https://static.wikitide.net/fischwiki/thumb/0/0b/White_Perch.png/200px-White_Perch.png',
  Bowfin: 'https://static.wikitide.net/fischwiki/thumb/3/34/Bowfin.png/200px-Bowfin.png',
  GreyCarp: 'https://static.wikitide.net/fischwiki/thumb/6/63/Grey_Carp.png/200px-Grey_Carp.png',
  MarshGar: 'https://static.wikitide.net/fischwiki/thumb/e/e0/Marsh_Gar.png/200px-Marsh_Gar.png',
  Alligator: 'https://static.wikitide.net/fischwiki/thumb/a/a4/Alligator.png/200px-Alligator.png',
  Handfish: 'https://static.wikitide.net/fischwiki/thumb/f/fb/Handfish.png/200px-Handfish.png',
  Herring: 'https://static.wikitide.net/fischwiki/thumb/f/f1/Herring.png/200px-Herring.png',
  Pollock: 'https://static.wikitide.net/fischwiki/thumb/2/25/Pollock.png/200px-Pollock.png',
  RedDrum: 'https://static.wikitide.net/fischwiki/thumb/0/05/Red_Drum.png/200px-Red_Drum.png',
  Burbot: 'https://static.wikitide.net/fischwiki/thumb/6/62/Burbot.png/200px-Burbot.png',
  ArcticChar: 'https://static.wikitide.net/fischwiki/thumb/e/ed/Arctic_Char.png/200px-Arctic_Char.png',
  Lingcod: 'https://static.wikitide.net/fischwiki/thumb/8/87/Lingcod.png/200px-Lingcod.png',
  Sturgeon: 'https://static.wikitide.net/fischwiki/thumb/4/42/Sturgeon.png/200px-Sturgeon.png',
  GlacierPike: 'https://static.wikitide.net/fischwiki/thumb/b/b7/Glacier_Pike.png/200px-Glacier_Pike.png',
  PondEmperor: 'https://static.wikitide.net/fischwiki/thumb/1/1b/Pond_Emperor.png/200px-Pond_Emperor.png',
  Glacierfish: 'https://static.wikitide.net/fischwiki/thumb/f/fd/Glacierfish.png/200px-Glacierfish.png',
  Ringle: 'https://static.wikitide.net/fischwiki/thumb/8/8c/Ringle.png/200px-Ringle.png',
  Cladoselache: 'https://static.wikitide.net/fischwiki/thumb/3/38/Cladoselache.png/200px-Cladoselache.png',
  Piranha: 'https://static.wikitide.net/fischwiki/thumb/4/43/Piranha.png/200px-Piranha.png',
  Anomalocaris: 'https://static.wikitide.net/fischwiki/thumb/5/54/Anomalocaris.png/200px-Anomalocaris.png',
  Onychodus: 'https://static.wikitide.net/fischwiki/thumb/f/ff/Onychodus.png/200px-Onychodus.png',
  Acanthodii: 'https://static.wikitide.net/fischwiki/thumb/2/29/Acanthodii.png/200px-Acanthodii.png',
  Xiphactinus: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Xiphactinus.png/200px-Xiphactinus.png',
  Cobia: 'https://static.wikitide.net/fischwiki/thumb/3/37/Cobia.png/200px-Cobia.png',
  Dunkleosteus: 'https://static.wikitide.net/fischwiki/thumb/e/e5/Dunkleosteus.png/200px-Dunkleosteus.png',
  GinsuShark: 'https://static.wikitide.net/fischwiki/thumb/1/1b/Ginsu_Shark.png/200px-Ginsu_Shark.png',
  Helicoprion: 'https://static.wikitide.net/fischwiki/thumb/3/30/Helicoprion.png/200px-Helicoprion.png',
  Mosasaurus: 'https://static.wikitide.net/fischwiki/thumb/b/b0/Mosasaurus.png/200px-Mosasaurus.png',
  Megalodon: 'https://static.wikitide.net/fischwiki/thumb/3/36/Megalodon.png/200px-Megalodon.png',
  AncientMegalodon: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Ancient_Megalodon.png/200px-Ancient_Megalodon.png',
  CursedEel: 'https://static.wikitide.net/fischwiki/thumb/4/4b/Cursed_Eel.png/200px-Cursed_Eel.png',
  Ghostfish: 'https://static.wikitide.net/fischwiki/thumb/d/d3/Voidglow_Ghostfish.png/200px-Voidglow_Ghostfish.png',
  Wraithfin: 'https://static.wikitide.net/fischwiki/thumb/8/86/Wraithfin.png/200px-Wraithfin.png',
  Terrapin: 'https://static.wikitide.net/fischwiki/thumb/3/39/TerrapinFar.png/200px-TerrapinFar.png',
  SeaTurtle: 'https://static.wikitide.net/fischwiki/thumb/f/f0/Sea_Turtle.png/200px-Sea_Turtle.png',
  GiantTortoise: 'https://static.wikitide.net/fischwiki/thumb/b/b5/Basketback_Tortoise.png/200px-Basketback_Tortoise.png',
  Lanternfish: 'https://static.wikitide.net/fischwiki/thumb/d/d6/Lanternfish.png/200px-Lanternfish.png',
  GulperEel: 'https://static.wikitide.net/fischwiki/thumb/c/cd/Gulper_Eel.png/200px-Gulper_Eel.png',
  Anglerfish: 'https://static.wikitide.net/fischwiki/thumb/6/64/Anglerfish.png/200px-Anglerfish.png',
  AbyssalLeviathan: 'https://static.wikitide.net/fischwiki/thumb/0/0a/Leviathan.png/200px-Leviathan.png',
  ShadowShark: 'https://static.wikitide.net/fischwiki/thumb/4/46/Great_White_Shark.png/200px-Great_White_Shark.png',
  VoidFish: 'https://static.wikitide.net/fischwiki/thumb/d/d2/Spiderfish.png/200px-Spiderfish.png',
  ElderKraken: 'https://static.wikitide.net/fischwiki/thumb/b/b9/Kraken_of_the_Void_Render.png/200px-Kraken_of_the_Void_Render.png',
  KeeperFish: 'https://static.wikitide.net/fischwiki/thumb/d/d8/Keeper_Warden_NPC.png/200px-Keeper_Warden_NPC.png',
  SacredKoi: 'https://static.wikitide.net/fischwiki/thumb/4/46/Phantom_Koi.png/200px-Phantom_Koi.png',
  SeraphOfTheSea: 'https://static.wikitide.net/fischwiki/thumb/e/e1/Seraphfin.png/200px-Seraphfin.png',
  AetherFish: 'https://static.wikitide.net/fischwiki/thumb/3/35/Aetherfin.png/200px-Aetherfin.png',

  // Sunstone Island
  Glassfish: wiki('0/01/Glassfish.png'),
  Sweetfish: wiki('e/ed/Sweetfish.png'),
  Chinfish: wiki('3/30/Chinfish.png'),
  LongtailBass: wiki('4/4f/Longtail_Bass.png'),
  MahiMahi: wiki('0/00/Mahi_Mahi.png'),
  Napoleonfish: wiki('f/f0/Napoleonfish.png'),
  Sunfish: wiki('1/14/Sunfishh.png'),
  Wiifish: wiki('a/a9/Wiifish.png'),
  Voltfish: wiki('8/8a/Voltfish.png'),
  Tartaruga: wiki('0/02/Tartaruga.png'),
  SpeedCore: wiki('1/13/Speed_Core.png'),
  CrustalColossus: wiki('e/ec/CrustalColossusRender.png'),

  // Atlantis
  AquaScribe: wiki('8/83/Aqua_Scribe.png'),
  AtlanteanAnchovy: wiki('b/b7/Atlantean_Anchovy.png'),
  StaticRay: wiki('f/f1/Static_Ray.png'),
  TempleDrifter: wiki('5/52/Temple_Drifter.png'),
  TitanTuna: wiki('a/ae/Titan_Tuna_High_Quality.png'),
  MarbleMaiden: wiki('2/29/Marble_Maiden_Bestiary.png'),
  StormEel: wiki('e/e1/Storm_Eel.png'),
  ThunderBass: wiki('7/74/Thunder_Bass_Bestiary.png'),
  EldritchHorror: wiki('e/ec/Eldritch_Horror_Bestiary.jpg'),
  TritonsHerald: wiki('2/2e/Triton%27s_Herald.png'),
  DeepEmperor: wiki('3/33/Deep_Emperor.png'),
  KrakensHerald: wiki('6/64/Kraken%27s_Herald.png'),
  AbyssalKing: wiki('5/54/Abyssal_King.PNG'),
  DeepBehemoth: wiki('2/20/Deep_Behemoth.png'),
  ThunderSerpent: wiki('1/12/Thunder_Serpent.png'),
  AbyssalGoliath: wiki('5/5e/Abyssal_Goliath.png'),
  VoidEmperor: wiki('7/79/Void_Emperor.png'),
  KingJellyfish: wiki('6/64/King_Jellyfish.png'),
  GiantManta: wiki('7/7f/Giant_Manta.png'),
  StormcloudAngelfish: wiki('7/7f/Stormcloud_Angelfish.png'),
  LightningPike: wiki('9/90/Glossy_Lightning_Pike.png'),

  // Nevermoor / Frozen Furnace
  GlassDiamond: wiki('f/fd/Glass_Diamond.png'),
  FrozenWalnut: wiki('8/8d/Frozen_Walnut_Render.png'),
  BorealisSnapper: wiki('1/16/Screenshot_2024-12-21_at_5.56.12_PM.png'),
  FrostjawCod: wiki('6/6d/Big_Frostjaw_Cod.jpg'),
  IcebreakerHaddock: wiki('e/e2/Aurora_Icebreaker_Haddock_V1.png'),
  AuroraTrout: wiki('0/09/Aurora_Aurora_Trout.png'),
  IcebeardShark: wiki('9/92/Icebeard_Shark.png'),

  BasicRod: 'https://static.wikitide.net/fischwiki/thumb/e/e5/Flimsy_Rod.png/200px-Flimsy_Rod.png',
  FlimsyRod: 'https://static.wikitide.net/fischwiki/thumb/e/e5/Flimsy_Rod.png/200px-Flimsy_Rod.png',
  CarbonRod: 'https://static.wikitide.net/fischwiki/thumb/d/dc/Carbon_Rod.png/200px-Carbon_Rod.png',
  LuckyRod: 'https://static.wikitide.net/fischwiki/thumb/6/65/Lucky_Rod.png/200px-Lucky_Rod.png',
  FastRod: 'https://static.wikitide.net/fischwiki/thumb/f/f5/Fast_Rod.png/200px-Fast_Rod.png',
  FortuneRod: 'https://static.wikitide.net/fischwiki/thumb/f/fa/Fortune_Rod.png/200px-Fortune_Rod.png',
  PrecisionRod: 'https://static.wikitide.net/fischwiki/thumb/a/a1/Precision_Rod.png/200px-Precision_Rod.png',
  ReinforcedRod: 'https://static.wikitide.net/fischwiki/thumb/9/94/Reinforced_Rod.png/200px-Reinforced_Rod.png',
  SunkenRod: 'https://static.wikitide.net/fischwiki/thumb/0/0f/Sunken_Rod.png/200px-Sunken_Rod.png',
  TridentRod: 'https://static.wikitide.net/fischwiki/thumb/d/d0/Trident_Rod.png/200px-Trident_Rod.png',
  SummitRod: 'https://static.wikitide.net/fischwiki/thumb/8/86/Summit_Rod.png/200px-Summit_Rod.png',
  VolcanicRod: 'https://static.wikitide.net/fischwiki/thumb/3/3c/Volcanic_Rod.png/200px-Volcanic_Rod.png',
  KrakenRod: 'https://static.wikitide.net/fischwiki/thumb/e/e3/Kraken_Rod.png/200px-Kraken_Rod.png',
  SeraphicRod: 'https://static.wikitide.net/fischwiki/thumb/6/6f/Seraphic_Rod.png/200px-Seraphic_Rod.png',
  MagmaRod: 'https://static.wikitide.net/fischwiki/thumb/d/d5/Magma_Rod.png/200px-Magma_Rod.png',
  FungalRod: 'https://static.wikitide.net/fischwiki/thumb/1/19/Fungal_Rod.png/200px-Fungal_Rod.png',
  StoneRod: 'https://static.wikitide.net/fischwiki/thumb/1/17/Stone_Rod.png/200px-Stone_Rod.png',
  MagnetRod: 'https://static.wikitide.net/fischwiki/thumb/0/03/Magnet_Rod.png/200px-Magnet_Rod.png',
  SteadyRod: 'https://static.wikitide.net/fischwiki/thumb/4/4e/Steady_Rod.png/200px-Steady_Rod.png',
  RapidRod: 'https://static.wikitide.net/fischwiki/thumb/9/98/Rapid_Rod.png/200px-Rapid_Rod.png',
  AuroraRod: 'https://static.wikitide.net/fischwiki/thumb/0/04/Aurora_Rod.png/200px-Aurora_Rod.png',
  ArcticRod: 'https://static.wikitide.net/fischwiki/thumb/6/63/Arctic_Rod.png/200px-Arctic_Rod.png',
  BorealRod: 'https://static.wikitide.net/fischwiki/thumb/2/24/Boreal_Rod.png/200px-Boreal_Rod.png',
  RodOfTheDepths: 'https://static.wikitide.net/fischwiki/thumb/a/a0/Rod_Of_The_Depths.png/200px-Rod_Of_The_Depths.png',
  CastboundRod: 'https://static.wikitide.net/fischwiki/thumb/6/6f/Castbound.png/200px-Castbound.png',
  NatesBlade: wiki('9/90/Nates_Blade_%28New_model%29.webp'),
  TempestRod: wiki('3/3a/TempestRodRender.png'),
  PoseidonRod: wiki('f/fe/PoseidonRodRender.png'),
  ZeusRod: wiki('6/61/ZeusRodRender.png'),
  RodOfNevermoor: 'https://static.wikitide.net/fischwiki/thumb/c/c9/Nevermoor.png/200px-Nevermoor.png',
  CorsairGrouper: 'https://static.wikitide.net/fischwiki/thumb/d/d4/Corsair_Grouper.png/200px-Corsair_Grouper.png',
  ShortfinMakoShark: 'https://static.wikitide.net/fischwiki/thumb/d/da/Shortfin_Mako_Shark.png/200px-Shortfin_Mako_Shark.png',
  BuccaneerBarracuda: 'https://static.wikitide.net/fischwiki/thumb/5/5e/Buccaneer_Barracuda.png/200px-Buccaneer_Barracuda.png',
  GalleonGoliath: 'https://static.wikitide.net/fischwiki/thumb/9/96/Galleon_Goliath.png/200px-Galleon_Goliath.png',
  CutlassFish: 'https://static.wikitide.net/fischwiki/thumb/b/b6/Cutlass_Fish.png/200px-Cutlass_Fish.png',
  ReefrunnerSnapper: 'https://static.wikitide.net/fischwiki/thumb/7/7a/Reefrunner_Snapper.png/200px-Reefrunner_Snapper.png',
  Gudgeon: 'https://static.wikitide.net/fischwiki/thumb/5/52/Gudgeon.png/200px-Gudgeon.png',
  SmallmouthBass: 'https://static.wikitide.net/fischwiki/thumb/a/a5/Smallmouth_Bass.png/200px-Smallmouth_Bass.png',
  Walleye: 'https://static.wikitide.net/fischwiki/thumb/0/05/Walleye.png/200px-Walleye.png',
  WhiteBass: 'https://static.wikitide.net/fischwiki/thumb/2/27/White_Bass.png/200px-White_Bass.png',
  ChinookSalmon: 'https://static.wikitide.net/fischwiki/thumb/6/69/Chinook_Salmon.png/200px-Chinook_Salmon.png',
  RedeyeBass: 'https://static.wikitide.net/fischwiki/thumb/8/86/Redeye_Bass.png/200px-Redeye_Bass.png',
  GoldenSmallmouthBass: 'https://static.wikitide.net/fischwiki/thumb/b/b0/Golden_Smallmouth_Bass.png/200px-Golden_Smallmouth_Bass.png',
  DeepSeaDragonfish: 'https://static.wikitide.net/fischwiki/thumb/6/6c/Deep-sea_Dragonfish.png/200px-Deep-sea_Dragonfish.png',
  DeepSeaHatchetfish: 'https://static.wikitide.net/fischwiki/thumb/c/c2/Deep-sea_Hatchetfish.png/200px-Deep-sea_Hatchetfish.png',
  DepthOctopus: 'https://static.wikitide.net/fischwiki/thumb/b/b2/Depth_Octopus.png/200px-Depth_Octopus.png',
  FrilledShark: 'https://static.wikitide.net/fischwiki/thumb/a/af/Frilled_Shark.png/200px-Frilled_Shark.png',
  LuminescentMinnow: 'https://static.wikitide.net/fischwiki/thumb/5/51/Luminescent_Minnow.png/200px-Luminescent_Minnow.png',
  ThreeEyedFish: 'https://static.wikitide.net/fischwiki/thumb/2/2e/Three-eyed_Fish.png/200px-Three-eyed_Fish.png',
  GoblinShark: 'https://static.wikitide.net/fischwiki/thumb/1/13/Goblin_Shark.png/200px-Goblin_Shark.png',
  HorseshoeCrab: 'https://static.wikitide.net/fischwiki/thumb/c/c4/Horseshoe_Crab.png/200px-Horseshoe_Crab.png',
  SlateTuna: 'https://static.wikitide.net/fischwiki/thumb/4/4e/Slate_Tuna.png/200px-Slate_Tuna.png',
  PhantomRay: 'https://static.wikitide.net/fischwiki/thumb/1/14/Phantom_Ray.png/200px-Phantom_Ray.png',
  CockatooSquid: 'https://static.wikitide.net/fischwiki/thumb/0/0d/Cockatoo_Squid.png/200px-Cockatoo_Squid.png',
  Banditfish: 'https://static.wikitide.net/fischwiki/thumb/3/34/Banditfish.png/200px-Banditfish.png',
  MidnightAxolotl: 'https://static.wikitide.net/fischwiki/thumb/0/02/Midnight_Axolotl.png/200px-Midnight_Axolotl.png',
  BarbedShark: 'https://static.wikitide.net/fischwiki/thumb/5/56/Barbed_Shark.png/200px-Barbed_Shark.png',
  PaleTang: 'https://static.wikitide.net/fischwiki/thumb/0/0c/Pale_Tang.png/200px-Pale_Tang.png',
  Bluefish: 'https://static.wikitide.net/fischwiki/thumb/8/88/Bluefish.png/200px-Bluefish.png',
  KeepersGuardian: 'https://static.wikitide.net/fischwiki/thumb/f/fe/Keepers_Guardian.png/200px-Keepers_Guardian.png',
  Lapisjack: 'https://static.wikitide.net/fischwiki/thumb/3/34/Lapisjack.png/200px-Lapisjack.png',
  UmbralShark: 'https://static.wikitide.net/fischwiki/thumb/8/82/Umbral_Shark.png/200px-Umbral_Shark.png',
  PoseidonsPerch: 'https://static.wikitide.net/fischwiki/thumb/9/98/Poseidon%27s_Perch.png/200px-Poseidon%27s_Perch.png',
  NeptunesNibbler: 'https://static.wikitide.net/fischwiki/thumb/8/81/Neptune%27s_Nibbler.png/200px-Neptune%27s_Nibbler.png',
  DeepOne: 'https://static.wikitide.net/fischwiki/thumb/1/16/Deep_One.png/200px-Deep_One.png',
  BrownTrout: 'https://static.wikitide.net/fischwiki/thumb/4/40/Brown_Trout.png/200px-Brown_Trout.png',
  BrookTrout: 'https://static.wikitide.net/fischwiki/thumb/b/b6/Brook_Trout.png/200px-Brook_Trout.png',
  Crappie: 'https://static.wikitide.net/fischwiki/thumb/5/55/Crappie.png/200px-Crappie.png',
  ChannelCatfish: 'https://static.wikitide.net/fischwiki/thumb/7/73/Channel_Catfish.png/200px-Channel_Catfish.png',
  FurredSalmon: 'https://static.wikitide.net/fischwiki/thumb/2/27/Furred_Salmon.png/200px-Furred_Salmon.png',
  NevermoorChunk: 'https://static.wikitide.net/fischwiki/thumb/4/47/Nevermoor_Chunk.png/200px-Nevermoor_Chunk.png',
  PermafrostHydra: 'https://static.wikitide.net/fischwiki/thumb/5/56/Permafrost_Hydra.png/200px-Permafrost_Hydra.png',
  MistletoeMinnow: 'https://static.wikitide.net/fischwiki/thumb/9/9b/Mistletoe_Minnow.png/200px-Mistletoe_Minnow.png',
  FrozenPike: 'https://static.wikitide.net/fischwiki/thumb/7/77/Frozen_Pike.png/200px-Frozen_Pike.png',
  CandyCaneCarp: 'https://static.wikitide.net/fischwiki/thumb/d/d2/Candy_Cane_Carp.png/200px-Candy_Cane_Carp.png',
  Snowfish: 'https://static.wikitide.net/fischwiki/thumb/9/93/Snowfish.png/200px-Snowfish.png',
  OrnamentFish: 'https://static.wikitide.net/fischwiki/thumb/a/a5/Ornament_Fish.png/200px-Ornament_Fish.png',
  MistletoeMullet: 'https://static.wikitide.net/fischwiki/thumb/7/79/Mistletoe_Mullet.png/200px-Mistletoe_Mullet.png',
  SantaSalmon: 'https://static.wikitide.net/fischwiki/thumb/6/68/Santa_Salmon.png/200px-Santa_Salmon.png',
  Olmdeer: 'https://static.wikitide.net/fischwiki/thumb/0/01/Olmdeer.png/200px-Olmdeer.png',
  SantaPufferfish: 'https://static.wikitide.net/fischwiki/thumb/0/0a/Santa_Pufferfish.png/200px-Santa_Pufferfish.png',
  CandyCaneRod: 'https://static.wikitide.net/fischwiki/e/e8/Candy_Cane_Rod.png',
  AntlerRod: 'https://static.wikitide.net/fischwiki/thumb/5/57/Antler_Rod.png/200px-Antler_Rod.png',
  GingerbreadRod: 'https://static.wikitide.net/fischwiki/thumb/3/3a/Gingerbread_Rod.png/200px-Gingerbread_Rod.png',
  PeppermintRod: 'https://static.wikitide.net/fischwiki/thumb/3/32/Peppermint_Rod.png/200px-Peppermint_Rod.png',
  ChristmasTreeRod: 'https://static.wikitide.net/fischwiki/thumb/4/4e/Christmas_Tree_Rod.png/200px-Christmas_Tree_Rod.png',
  NorthStarRod: 'https://static.wikitide.net/fischwiki/thumb/d/d1/North-Star_Rod.png/200px-North-Star_Rod.png',
  CoralRod: 'https://static.wikitide.net/fischwiki/thumb/8/8a/Nocturnal_Rod.png/200px-Nocturnal_Rod.png',
  ReefRiderRod: 'https://static.wikitide.net/fischwiki/thumb/2/2f/Kings_Rod.png/200px-Kings_Rod.png',
  VerdantRod: 'https://static.wikitide.net/fischwiki/thumb/3/3d/Fungal_Rod.png/200px-Fungal_Rod.png',
  VineRod: 'https://static.wikitide.net/fischwiki/thumb/8/8f/Willow_Rod.png/200px-Willow_Rod.png',
  VentRod: 'https://static.wikitide.net/fischwiki/thumb/5/5a/Magma_Rod.png/200px-Magma_Rod.png',
  EmbersteelRod: 'https://static.wikitide.net/fischwiki/thumb/f/f2/Volcanic_Rod.png/200px-Volcanic_Rod.png',
  ArchiveRod: 'https://static.wikitide.net/fischwiki/thumb/5/5e/Crystalized_Rod.png/200px-Crystalized_Rod.png',
  RelicHunterRod: 'https://static.wikitide.net/fischwiki/thumb/0/0f/Relic_Rod.png/200px-Relic_Rod.png',
  PrismRod: 'https://static.wikitide.net/fischwiki/thumb/4/4b/Mythical_Rod.png/200px-Mythical_Rod.png',
  TidebreakerRod: 'https://static.wikitide.net/fischwiki/thumb/1/1a/Trident_Rod.png/200px-Trident_Rod.png',
  // Ocean fish
  Cod: 'https://static.wikitide.net/fischwiki/thumb/4/41/Cod.png/200px-Cod.png',
  Haddock: 'https://static.wikitide.net/fischwiki/thumb/a/aa/Haddock.png/200px-Haddock.png',
  Amberjack: 'https://static.wikitide.net/fischwiki/thumb/9/97/Amberjack.png/200px-Amberjack.png',
  Halibut: 'https://static.wikitide.net/fischwiki/thumb/0/02/Halibut.png/200px-Halibut.png',
  Swordfish: 'https://static.wikitide.net/fischwiki/thumb/f/f7/Swordfish.png/200px-Swordfish.png',
  BluefinTuna: 'https://static.wikitide.net/fischwiki/thumb/8/8e/Bluefin_Tuna.png/200px-Bluefin_Tuna.png',
  Sawfish: 'https://static.wikitide.net/fischwiki/thumb/b/ba/Sawfish.png/200px-Sawfish.png',
  Dolphin: 'https://static.wikitide.net/fischwiki/thumb/0/0b/Dolphin.png/200px-Dolphin.png',
  FlyingFish: 'https://static.wikitide.net/fischwiki/thumb/b/bc/Flying_Fish.png/200px-Flying_Fish.png',
  Oarfish: 'https://static.wikitide.net/fischwiki/thumb/6/6b/Oarfish.png/200px-Oarfish.png',
  ColossalSquid: 'https://static.wikitide.net/fischwiki/thumb/7/72/Colossal_Squid.png/200px-Colossal_Squid.png',
  // Exotic rarity fish
  AncientSeaSerpent: 'https://static.wikitide.net/fischwiki/thumb/6/67/Ancient_Depth_Serpent.png/200px-Ancient_Depth_Serpent.png',
  PhantomMegalodon: 'https://static.wikitide.net/fischwiki/thumb/3/36/Megalodon.png/200px-Megalodon.png',
  EtherealKraken: 'https://static.wikitide.net/fischwiki/thumb/1/12/The_Kraken.png/200px-The_Kraken.png',
  VoidLeviathan: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  AuroraColossus: 'https://static.wikitide.net/fischwiki/thumb/5/55/Frozen_Leviathan.png/200px-Frozen_Leviathan.png',
  AbyssalEmperor: 'https://static.wikitide.net/fischwiki/thumb/b/bd/Emperor_Jellyfish.png/200px-Emperor_Jellyfish.png',
  SunkenKing: 'https://static.wikitide.net/fischwiki/thumb/3/3d/Crowned_Anglerfish.png/200px-Crowned_Anglerfish.png',
  LilyMinnow: 'https://static.wikitide.net/fischwiki/thumb/8/8e/Minnow.png/200px-Minnow.png',
  MossCarp: 'https://static.wikitide.net/fischwiki/thumb/a/a8/Carp.png/250px-Carp.png',
  ReedPerch: 'https://static.wikitide.net/fischwiki/thumb/a/a2/Bluegill.png/250px-Bluegill.png',
  Flowerhorn: 'https://static.wikitide.net/fischwiki/thumb/5/5c/Angelfish.png/250px-Angelfish.png',
  JadeGuppy: 'https://static.wikitide.net/fischwiki/thumb/e/e0/Salmon.png/250px-Salmon.png',
  VerdantKoi: 'https://static.wikitide.net/fischwiki/thumb/6/66/Trout.png/250px-Trout.png',
  LotusCatfish: 'https://static.wikitide.net/fischwiki/thumb/9/99/Catfish.png/250px-Catfish.png',
  ThornPike: 'https://static.wikitide.net/fischwiki/thumb/3/31/Pike.png/250px-Pike.png',
  GroveLeviathan: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  AncientLilyfang: 'https://static.wikitide.net/fischwiki/thumb/3/3d/Crowned_Anglerfish.png/200px-Crowned_Anglerfish.png',
  SpiritBloomfish: 'https://static.wikitide.net/fischwiki/thumb/b/bd/Emperor_Jellyfish.png/200px-Emperor_Jellyfish.png',
  NatureColossus: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  ReefMinnow: 'https://static.wikitide.net/fischwiki/thumb/8/8e/Minnow.png/200px-Minnow.png',
  CoralAnchovy: 'https://static.wikitide.net/fischwiki/thumb/7/79/Anchovy.png/250px-Anchovy.png',
  ClownTang: 'https://static.wikitide.net/fischwiki/thumb/5/5c/Angelfish.png/250px-Angelfish.png',
  ParrotPike: 'https://static.wikitide.net/fischwiki/thumb/3/31/Pike.png/250px-Pike.png',
  BlueReefTrout: 'https://static.wikitide.net/fischwiki/thumb/6/66/Trout.png/250px-Trout.png',
  ShellbackSalmon: 'https://static.wikitide.net/fischwiki/thumb/e/e0/Salmon.png/250px-Salmon.png',
  CoralCrusher: 'https://static.wikitide.net/fischwiki/thumb/9/99/Catfish.png/250px-Catfish.png',
  PrismRay: 'https://static.wikitide.net/fischwiki/thumb/a/a8/Carp.png/250px-Carp.png',
  ReefTitan: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  AbyssalReefback: 'https://static.wikitide.net/fischwiki/thumb/3/3d/Crowned_Anglerfish.png/200px-Crowned_Anglerfish.png',
  CelestialReefDragon: 'https://static.wikitide.net/fischwiki/thumb/b/bd/Emperor_Jellyfish.png/200px-Emperor_Jellyfish.png',
  LeviathanoftheReef: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  AshMinnow: 'https://static.wikitide.net/fischwiki/thumb/8/8e/Minnow.png/200px-Minnow.png',
  CinderCarp: 'https://static.wikitide.net/fischwiki/thumb/a/a8/Carp.png/250px-Carp.png',
  SmokeGuppy: 'https://static.wikitide.net/fischwiki/thumb/a/a2/Bluegill.png/250px-Bluegill.png',
  LavaAnchovy: 'https://static.wikitide.net/fischwiki/thumb/7/79/Anchovy.png/250px-Anchovy.png',
  EmberTrout: 'https://static.wikitide.net/fischwiki/thumb/6/66/Trout.png/250px-Trout.png',
  BasaltSnapper: 'https://static.wikitide.net/fischwiki/thumb/e/e0/Salmon.png/250px-Salmon.png',
  MagmaEel: 'https://static.wikitide.net/fischwiki/thumb/9/99/Catfish.png/250px-Catfish.png',
  ObsidianPike: 'https://static.wikitide.net/fischwiki/thumb/3/31/Pike.png/250px-Pike.png',
  InfernoShark: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  VolcanoSerpent: 'https://static.wikitide.net/fischwiki/thumb/3/3d/Crowned_Anglerfish.png/200px-Crowned_Anglerfish.png',
  HellfireLeviathan: 'https://static.wikitide.net/fischwiki/thumb/b/bd/Emperor_Jellyfish.png/200px-Emperor_Jellyfish.png',
  CoreWyrm: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  InkMinnow: 'https://static.wikitide.net/fischwiki/thumb/8/8e/Minnow.png/200px-Minnow.png',
  PaperCarp: 'https://static.wikitide.net/fischwiki/thumb/a/a8/Carp.png/250px-Carp.png',
  Scrollfish: 'https://static.wikitide.net/fischwiki/thumb/a/a2/Bluegill.png/250px-Bluegill.png',
  QuillAnchovy: 'https://static.wikitide.net/fischwiki/thumb/7/79/Anchovy.png/250px-Anchovy.png',
  RuneTrout: 'https://static.wikitide.net/fischwiki/thumb/6/66/Trout.png/250px-Trout.png',
  GlyphSalmon: 'https://static.wikitide.net/fischwiki/thumb/e/e0/Salmon.png/250px-Salmon.png',
  TomeEel: 'https://static.wikitide.net/fischwiki/thumb/9/99/Catfish.png/250px-Catfish.png',
  ScribePike: 'https://static.wikitide.net/fischwiki/thumb/3/31/Pike.png/250px-Pike.png',
  GuardianSturgeon: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  AncientTomefish: 'https://static.wikitide.net/fischwiki/thumb/3/3d/Crowned_Anglerfish.png/200px-Crowned_Anglerfish.png',
  RelicSeraphFish: 'https://static.wikitide.net/fischwiki/thumb/b/bd/Emperor_Jellyfish.png/200px-Emperor_Jellyfish.png',
  ArchivistKraken: 'https://static.wikitide.net/fischwiki/thumb/4/41/Mosasaurus.png/200px-Mosasaurus.png',
  Sailfish: 'https://static.wikitide.net/fischwiki/thumb/5/56/Sailfish.png/200px-Sailfish.png',
  TomElf: 'https://static.wikitide.net/fischwiki/thumb/c/ca/Fischmas_3_Tom_Elf_NPC.png/200px-Fischmas_3_Tom_Elf_NPC.png',
  BenElf: 'https://static.wikitide.net/fischwiki/thumb/f/fa/Fischmas_2_Ben_Elf_NPC.png/200px-Fischmas_2_Ben_Elf_NPC.png',
  StationElf: 'https://static.wikitide.net/fischwiki/thumb/d/dc/Station_Elf_NPC.png/200px-Station_Elf_NPC.png',
  CargoElf: 'https://static.wikitide.net/fischwiki/thumb/c/c1/Cargo_Elf_NPC.png/200px-Cargo_Elf_NPC.png',
  CrumbsMcGee: 'https://static.wikitide.net/fischwiki/thumb/1/1a/Crumbs_McGee_NPC.png/200px-Crumbs_McGee_NPC.png',
  CinnamonCindy: 'https://static.wikitide.net/fischwiki/thumb/1/1d/Cinnamon_Cindy_NPC.png/200px-Cinnamon_Cindy_NPC.png',
  MolassesMolly: 'https://static.wikitide.net/fischwiki/thumb/e/ef/Molasses_Molly_NPC.png/200px-Molasses_Molly_NPC.png',
  GingerbreadMan: 'https://static.wikitide.net/fischwiki/thumb/d/dc/Gingerbread_Man_NPC.png/200px-Gingerbread_Man_NPC.png',
  MayorMolasses: 'https://static.wikitide.net/fischwiki/thumb/2/2a/Mayor_Molasses_NPC.png/200px-Mayor_Molasses_NPC.png',
  MistletoeMax: 'https://static.wikitide.net/fischwiki/thumb/3/3a/Mistletoe_Max_NPC.png/200px-Mistletoe_Max_NPC.png',
  MrsMittens: 'https://static.wikitide.net/fischwiki/thumb/d/d9/Mrs._Mittens_NPC.png/200px-Mrs._Mittens_NPC.png',
  SantaNpc: 'https://static.wikitide.net/fischwiki/thumb/4/4e/Fischmas_3_Santa_NPC.png/200px-Fischmas_3_Santa_NPC.png',
  Fischmas: 'https://static.wikitide.net/fischwiki/thumb/6/66/Fischmas_3.png/200px-Fischmas_3.png',
  NorthPole: 'https://static.wikitide.net/fischwiki/thumb/d/d4/North_Pole.png/200px-North_Pole.png',
  PeppermintPatty: 'https://static.wikitide.net/fischwiki/thumb/9/96/Peppermint_Patty_NPC.png/200px-Peppermint_Patty_NPC.png',
};

const QUEST_RODS = [
  'Magma Rod', 'Fungal Rod', 'Stone Rod', 'Rod Of The Depths',
  'Castbound Rod', 'Nates Blade', 'Tempest Rod', 'Poseidon Rod', 'Zeus Rod', 'Rod of Nevermoor',
  'Candy Cane Rod', 'Antler Rod', 'Gingerbread Rod', 'Peppermint Rod', 'Christmas Tree Rod', 'North-Star Rod',
];

const EXCLAMATION_BY_RARITY = {
  Legendary: 'https://static.wikitide.net/fischwiki/7/7c/LegendaryExclamation.gif',
  Mythic: 'https://static.wikitide.net/fischwiki/4/45/MythicalExclamation.gif',
  Divine: 'https://static.wikitide.net/fischwiki/4/45/MythicalExclamation.gif',
  Secret: 'https://static.wikitide.net/fischwiki/b/b4/SecretExclamation.gif',
};
const DEFAULT_EXCLAMATION = 'https://static.wikitide.net/fischwiki/d/d4/RedExclamation.gif';

const RARITY_COLOR = {
  Common: 0xAAAAAA,
  Uncommon: 0x00FF00,
  Rare: 0x00AAFF,
  Epic: 0xAA00FF,
  Legendary: 0xFFAA00,
  Mythic: 0xFF00FF,
  Divine: 0xFFFF00,
  Exotic: 0xFF5555,
  Secret: 0x000000,
};

const RARITY_WEIGHT = {
  Common: 55,
  Uncommon: 25,
  Rare: 12,
  Epic: 5,
  Legendary: 2.5,
  Mythic: 1,
  Divine: 0.35,
  Exotic: 0.18,
  Secret: 0.07,
};

const RARITY_ORDER = {
  Common: 1, Uncommon: 2, Rare: 3, Epic: 4,
  Legendary: 5, Mythic: 6, Divine: 7, Exotic: 8, Secret: 9,
};

// ─── Острова ────────────────────────────────────────────────────────────────
const ISLANDS = {
  Moosewood:          { name: 'Moosewood',          travelTime: 0,   price: 0,      desc: 'Starting island.' },
  Ocean:              { name: 'Ocean',              travelTime: 15,  price: 0,      desc: 'Open sea between islands — fish here while traveling or sail here directly.' },
  'Roslit Bay':       { name: 'Roslit Bay',         travelTime: 60,  price: 250,   desc: 'Warm bay with rare fish.' },
  'Mushgrove Swamp':  { name: 'Mushgrove Swamp',    travelTime: 120, price: 500,   desc: 'Swamp with tropical fish.' },
  'Snowcap Island':   { name: 'Snowcap Island',     travelTime: 180, price: 1000,  desc: 'Cold island with deep fish.' },
  'Sunstone Island':  { name: 'Sunstone Island',    travelTime: 90,  price: 5000,  desc: 'Mysterious quarry island — home of Merlin and Nate\'s Cave.' },
  'Forsaken Shores':  { name: 'Forsaken Shores',    travelTime: 240, price: 20000,  desc: 'Abandoned shores with cursed fish.' },
  'Terrapin Island':  { name: 'Terrapin Island',    travelTime: 200, price: 30000,  desc: 'Island with turtle-like fish.' },
  'Ancient Isle':     { name: 'Ancient Isle',       travelTime: 300, price: 50000,  desc: 'Far island with legendary/mythic/secret fish.' },
  'The Depths':       { name: 'The Depths',         travelTime: 360, price: 100000, desc: 'Deep ocean — abyssal creatures.' },
  'Desolate Deep':    { name: 'Desolate Deep',      travelTime: 400, price: 200000, desc: 'Dark waters with ancient monsters.' },
  'Keepers Altar':    { name: 'Keepers Altar',      travelTime: 450, price: 500000, desc: 'Sacred island — Divine fish only.' },
  Atlantis:           { name: 'Atlantis',           travelTime: 480, price: 1000000, desc: 'Sunken kingdom of Poseidon - trials, storms and ancient krakens.' },
  Nevermoor:          { name: 'Nevermoor',          travelTime: 540, price: 1500000, desc: 'Frozen realm beyond the Northern Expedition - Yorick\'s trials await.' },
  'Grand Reef':       { name: 'Grand Reef',        travelTime: 260, price: 75000,  desc: 'Vast coral reef full of colorful and dangerous sea life.' },
  'Volcanic Vents':   { name: 'Volcanic Vents',    travelTime: 420, price: 350000, desc: 'Boiling vents where fireproof fish thrive in the heat.' },
  'Verdant Shoals':   { name: 'Verdant Shoals',    travelTime: 160, price: 15000,  desc: 'Lush shallow waters with rare flora-loving fish.' },
  'The Archives':     { name: 'The Archives',      travelTime: 500, price: 750000, desc: 'Ancient flooded library guarded by mystical relic fish.' },
  'Fischmas Village': { name: 'Fischmas Village',   travelTime: 60,  price: 0,     desc: 'Fischmas event island - elves, Gingerbread Town, Santa and all event fish.' },
};

// ─── Квесты на островах ─────────────────────────────────────────────────────
const ISLAND_QUESTS = {
  'Moosewood': [
    {
      id: 'moosewood_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      rewardMoney: 500,
      rewardXP: 200,
      rewardRod: null,
      dialogue: 'Catch any fish from Moosewood and bring it to me.',
      randomFromIsland: 'Moosewood',
    },
    {
      id: 'moosewood_bream',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Bream',
      rewardMoney: 600,
      rewardXP: 200,
      rewardRod: null,
      dialogue: 'Bring me a **Bream**. They hide near the docks.',
    },
  
    { id: 'moosewood_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anchovy', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Anchovy from Moosewood. (Quest 1/30)' },
    { id: 'moosewood_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mackerel', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Mackerel from Moosewood. (Quest 2/30)' },
    { id: 'moosewood_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Red Snapper', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Red Snapper from Moosewood. (Quest 3/30)' },
    { id: 'moosewood_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sockeye Salmon', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Sockeye Salmon from Moosewood. (Quest 4/30)' },
    { id: 'moosewood_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Trout', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Trout from Moosewood. (Quest 5/30)' },
    { id: 'moosewood_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Barracuda', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Barracuda from Moosewood. (Quest 6/30)' },
    { id: 'moosewood_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Eel', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Eel from Moosewood. (Quest 7/30)' },
    { id: 'moosewood_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Flounder', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Flounder from Moosewood. (Quest 8/30)' },
    { id: 'moosewood_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pike', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Pike from Moosewood. (Quest 9/30)' },
    { id: 'moosewood_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Snook', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Snook from Moosewood. (Quest 10/30)' },
    { id: 'moosewood_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bull Shark', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Bull Shark from Moosewood. (Quest 11/30)' },
    { id: 'moosewood_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Moonfish', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Moonfish from Moosewood. (Quest 12/30)' },
    { id: 'moosewood_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Whisker Bill', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Whisker Bill from Moosewood. (Quest 13/30)' },
    { id: 'moosewood_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anchovy', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Anchovy from Moosewood. (Quest 14/30)' },
    { id: 'moosewood_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mackerel', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Mackerel from Moosewood. (Quest 15/30)' },
    { id: 'moosewood_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Red Snapper', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Red Snapper from Moosewood. (Quest 16/30)' },
    { id: 'moosewood_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sockeye Salmon', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Sockeye Salmon from Moosewood. (Quest 17/30)' },
    { id: 'moosewood_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Trout', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Trout from Moosewood. (Quest 18/30)' },
    { id: 'moosewood_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Barracuda', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Barracuda from Moosewood. (Quest 19/30)' },
    { id: 'moosewood_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Eel', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Eel from Moosewood. (Quest 20/30)' },
    { id: 'moosewood_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Flounder', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Flounder from Moosewood. (Quest 21/30)' },
    { id: 'moosewood_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pike', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Pike from Moosewood. (Quest 22/30)' },
    { id: 'moosewood_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Snook', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Snook from Moosewood. (Quest 23/30)' },
    { id: 'moosewood_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bull Shark', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Bull Shark from Moosewood. (Quest 24/30)' },
    { id: 'moosewood_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Moonfish', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Moonfish from Moosewood. (Quest 25/30)' },
    { id: 'moosewood_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Whisker Bill', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Whisker Bill from Moosewood. (Quest 26/30)' },
    { id: 'moosewood_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anchovy', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Anchovy from Moosewood. (Quest 27/30)' },
    { id: 'moosewood_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mackerel', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Mackerel from Moosewood. (Quest 28/30)' },
    { id: 'moosewood_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Red Snapper', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Red Snapper from Moosewood. (Quest 29/30)' },
    { id: 'moosewood_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sockeye Salmon', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Sockeye Salmon from Moosewood. (Quest 30/30)' },
  ],
  'Roslit Bay': [
    {
      id: 'roslit_orc',
      npc: 'Orc',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/c/c1/Orc_NPC.png/252px-Orc_NPC.png',
      fish: 'Pufferfish',
      rewardMoney: 250,
      rewardXP: 1000,
      rewardRod: 'Magma Rod',
      dialogue: 'mpphh... Orc want fish that grow in size. Bring Orc a **Pufferfish**!',
    },
    {
      id: 'roslit_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Roslit Bay',
      rewardMoney: 400,
      rewardXP: 200,
      rewardRod: null,
      dialogue: 'Catch any fish from Roslit Bay and bring it to me.',
    },
    {
      id: 'roslit_eel',
      npc: 'Fisherman',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Eel',
      rewardMoney: 500,
      rewardXP: 500,
      rewardRod: null,
      dialogue: 'Catch an **Eel** for me. They live in Moosewood Pond.',
    },
  
    { id: 'roslit_bay_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chub', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Chub from Roslit Bay. (Quest 1/30)' },
    { id: 'roslit_bay_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Minnow', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Minnow from Roslit Bay. (Quest 2/30)' },
    { id: 'roslit_bay_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Perch', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Perch from Roslit Bay. (Quest 3/30)' },
    { id: 'roslit_bay_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sardine', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Sardine from Roslit Bay. (Quest 4/30)' },
    { id: 'roslit_bay_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sea Bass', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Sea Bass from Roslit Bay. (Quest 5/30)' },
    { id: 'roslit_bay_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Blue Tang', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Blue Tang from Roslit Bay. (Quest 6/30)' },
    { id: 'roslit_bay_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Butterflyfish', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Butterflyfish from Roslit Bay. (Quest 7/30)' },
    { id: 'roslit_bay_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Clownfish', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Clownfish from Roslit Bay. (Quest 8/30)' },
    { id: 'roslit_bay_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pufferfish', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Pufferfish from Roslit Bay. (Quest 9/30)' },
    { id: 'roslit_bay_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Angelfish', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Angelfish from Roslit Bay. (Quest 10/30)' },
    { id: 'roslit_bay_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ribbon Eel', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Ribbon Eel from Roslit Bay. (Quest 11/30)' },
    { id: 'roslit_bay_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Dumbo Octopus', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Dumbo Octopus from Roslit Bay. (Quest 12/30)' },
    { id: 'roslit_bay_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Manta Ray', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Manta Ray from Roslit Bay. (Quest 13/30)' },
    { id: 'roslit_bay_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chub', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Chub from Roslit Bay. (Quest 14/30)' },
    { id: 'roslit_bay_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Minnow', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Minnow from Roslit Bay. (Quest 15/30)' },
    { id: 'roslit_bay_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Perch', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Perch from Roslit Bay. (Quest 16/30)' },
    { id: 'roslit_bay_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sardine', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Sardine from Roslit Bay. (Quest 17/30)' },
    { id: 'roslit_bay_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sea Bass', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Sea Bass from Roslit Bay. (Quest 18/30)' },
    { id: 'roslit_bay_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Blue Tang', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Blue Tang from Roslit Bay. (Quest 19/30)' },
    { id: 'roslit_bay_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Butterflyfish', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Butterflyfish from Roslit Bay. (Quest 20/30)' },
    { id: 'roslit_bay_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Clownfish', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Clownfish from Roslit Bay. (Quest 21/30)' },
    { id: 'roslit_bay_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pufferfish', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Pufferfish from Roslit Bay. (Quest 22/30)' },
    { id: 'roslit_bay_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Angelfish', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Angelfish from Roslit Bay. (Quest 23/30)' },
    { id: 'roslit_bay_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ribbon Eel', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Ribbon Eel from Roslit Bay. (Quest 24/30)' },
    { id: 'roslit_bay_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Dumbo Octopus', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Dumbo Octopus from Roslit Bay. (Quest 25/30)' },
    { id: 'roslit_bay_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Manta Ray', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Manta Ray from Roslit Bay. (Quest 26/30)' },
    { id: 'roslit_bay_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chub', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Chub from Roslit Bay. (Quest 27/30)' },
    { id: 'roslit_bay_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Minnow', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Minnow from Roslit Bay. (Quest 28/30)' },
    { id: 'roslit_bay_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Perch', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Perch from Roslit Bay. (Quest 29/30)' },
    { id: 'roslit_bay_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sardine', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Sardine from Roslit Bay. (Quest 30/30)' },
  ],
  'Mushgrove Swamp': [
    {
      id: 'mushgrove_agaric',
      npc: 'Agaric',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/7/74/Mushgrove_Swamp_Agaric_NPC.png/90px-Mushgrove_Swamp_Agaric_NPC.png',
      fish: 'Alligator',
      rewardMoney: 1250,
      rewardXP: 1500,
      rewardRod: 'Fungal Rod',
      dialogue: 'My fungi-family was eaten by a rotten alligator. Bring me an **Alligator**!',
    },
    {
      id: 'mushgrove_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/7/74/Mushgrove_Swamp_Agaric_NPC.png/90px-Mushgrove_Swamp_Agaric_NPC.png',
      fish: null,
      randomFromIsland: 'Mushgrove Swamp',
      rewardMoney: 600,
      rewardXP: 300,
      rewardRod: null,
      dialogue: 'Catch any fish from Mushgrove Swamp and bring it to me.',
    },
  
    { id: 'mushgrove_swamp_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Swamp Bass', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Swamp Bass from Mushgrove Swamp. (Quest 1/30)' },
    { id: 'mushgrove_swamp_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'White Perch', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a White Perch from Mushgrove Swamp. (Quest 2/30)' },
    { id: 'mushgrove_swamp_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bowfin', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Bowfin from Mushgrove Swamp. (Quest 3/30)' },
    { id: 'mushgrove_swamp_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Grey Carp', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Grey Carp from Mushgrove Swamp. (Quest 4/30)' },
    { id: 'mushgrove_swamp_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Catfish', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Catfish from Mushgrove Swamp. (Quest 5/30)' },
    { id: 'mushgrove_swamp_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Marsh Gar', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Marsh Gar from Mushgrove Swamp. (Quest 6/30)' },
    { id: 'mushgrove_swamp_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Alligator', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Alligator from Mushgrove Swamp. (Quest 7/30)' },
    { id: 'mushgrove_swamp_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Handfish', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Handfish from Mushgrove Swamp. (Quest 8/30)' },
    { id: 'mushgrove_swamp_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Swamp Bass', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Swamp Bass from Mushgrove Swamp. (Quest 9/30)' },
    { id: 'mushgrove_swamp_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'White Perch', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a White Perch from Mushgrove Swamp. (Quest 10/30)' },
    { id: 'mushgrove_swamp_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bowfin', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Bowfin from Mushgrove Swamp. (Quest 11/30)' },
    { id: 'mushgrove_swamp_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Grey Carp', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Grey Carp from Mushgrove Swamp. (Quest 12/30)' },
    { id: 'mushgrove_swamp_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Catfish', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Catfish from Mushgrove Swamp. (Quest 13/30)' },
    { id: 'mushgrove_swamp_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Marsh Gar', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Marsh Gar from Mushgrove Swamp. (Quest 14/30)' },
    { id: 'mushgrove_swamp_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Alligator', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Alligator from Mushgrove Swamp. (Quest 15/30)' },
    { id: 'mushgrove_swamp_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Handfish', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Handfish from Mushgrove Swamp. (Quest 16/30)' },
    { id: 'mushgrove_swamp_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Swamp Bass', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Swamp Bass from Mushgrove Swamp. (Quest 17/30)' },
    { id: 'mushgrove_swamp_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'White Perch', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a White Perch from Mushgrove Swamp. (Quest 18/30)' },
    { id: 'mushgrove_swamp_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bowfin', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Bowfin from Mushgrove Swamp. (Quest 19/30)' },
    { id: 'mushgrove_swamp_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Grey Carp', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Grey Carp from Mushgrove Swamp. (Quest 20/30)' },
    { id: 'mushgrove_swamp_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Catfish', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Catfish from Mushgrove Swamp. (Quest 21/30)' },
    { id: 'mushgrove_swamp_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Marsh Gar', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Marsh Gar from Mushgrove Swamp. (Quest 22/30)' },
    { id: 'mushgrove_swamp_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Alligator', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Alligator from Mushgrove Swamp. (Quest 23/30)' },
    { id: 'mushgrove_swamp_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Handfish', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Handfish from Mushgrove Swamp. (Quest 24/30)' },
    { id: 'mushgrove_swamp_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Swamp Bass', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Swamp Bass from Mushgrove Swamp. (Quest 25/30)' },
    { id: 'mushgrove_swamp_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'White Perch', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a White Perch from Mushgrove Swamp. (Quest 26/30)' },
    { id: 'mushgrove_swamp_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bowfin', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Bowfin from Mushgrove Swamp. (Quest 27/30)' },
    { id: 'mushgrove_swamp_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Grey Carp', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Grey Carp from Mushgrove Swamp. (Quest 28/30)' },
    { id: 'mushgrove_swamp_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Catfish', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Catfish from Mushgrove Swamp. (Quest 29/30)' },
    { id: 'mushgrove_swamp_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Marsh Gar', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Marsh Gar from Mushgrove Swamp. (Quest 30/30)' },
  ],
  'Snowcap Island': [
    {
      id: 'snowcap_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Snowcap Island',
      rewardMoney: 700,
      rewardXP: 350,
      rewardRod: null,
      dialogue: 'Catch any fish from Snowcap Island and bring it to me.',
    },
    {
      id: 'snowcap_glacier',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Glacierfish',
      rewardMoney: 1500,
      rewardXP: 600,
      rewardRod: null,
      dialogue: 'Bring me a **Glacierfish**. They only appear during Rain or Foggy weather at night.',
    },
  
    { id: 'snowcap_island_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bluegill', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Bluegill from Snowcap Island. (Quest 1/30)' },
    { id: 'snowcap_island_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Herring', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Herring from Snowcap Island. (Quest 2/30)' },
    { id: 'snowcap_island_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pollock', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Pollock from Snowcap Island. (Quest 3/30)' },
    { id: 'snowcap_island_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Red Drum', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Red Drum from Snowcap Island. (Quest 4/30)' },
    { id: 'snowcap_island_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Burbot', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Burbot from Snowcap Island. (Quest 5/30)' },
    { id: 'snowcap_island_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Arctic Char', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Arctic Char from Snowcap Island. (Quest 6/30)' },
    { id: 'snowcap_island_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lingcod', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Lingcod from Snowcap Island. (Quest 7/30)' },
    { id: 'snowcap_island_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sturgeon', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Sturgeon from Snowcap Island. (Quest 8/30)' },
    { id: 'snowcap_island_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Glacier Pike', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Glacier Pike from Snowcap Island. (Quest 9/30)' },
    { id: 'snowcap_island_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pond Emperor', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Pond Emperor from Snowcap Island. (Quest 10/30)' },
    { id: 'snowcap_island_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Glacierfish', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Glacierfish from Snowcap Island. (Quest 11/30)' },
    { id: 'snowcap_island_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ringle', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Ringle from Snowcap Island. (Quest 12/30)' },
    { id: 'snowcap_island_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bluegill', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Bluegill from Snowcap Island. (Quest 13/30)' },
    { id: 'snowcap_island_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Herring', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Herring from Snowcap Island. (Quest 14/30)' },
    { id: 'snowcap_island_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pollock', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Pollock from Snowcap Island. (Quest 15/30)' },
    { id: 'snowcap_island_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Red Drum', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Red Drum from Snowcap Island. (Quest 16/30)' },
    { id: 'snowcap_island_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Burbot', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Burbot from Snowcap Island. (Quest 17/30)' },
    { id: 'snowcap_island_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Arctic Char', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Arctic Char from Snowcap Island. (Quest 18/30)' },
    { id: 'snowcap_island_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lingcod', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Lingcod from Snowcap Island. (Quest 19/30)' },
    { id: 'snowcap_island_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sturgeon', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Sturgeon from Snowcap Island. (Quest 20/30)' },
    { id: 'snowcap_island_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Glacier Pike', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Glacier Pike from Snowcap Island. (Quest 21/30)' },
    { id: 'snowcap_island_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pond Emperor', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Pond Emperor from Snowcap Island. (Quest 22/30)' },
    { id: 'snowcap_island_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Glacierfish', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Glacierfish from Snowcap Island. (Quest 23/30)' },
    { id: 'snowcap_island_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ringle', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Ringle from Snowcap Island. (Quest 24/30)' },
    { id: 'snowcap_island_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bluegill', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Bluegill from Snowcap Island. (Quest 25/30)' },
    { id: 'snowcap_island_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Herring', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Herring from Snowcap Island. (Quest 26/30)' },
    { id: 'snowcap_island_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pollock', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Pollock from Snowcap Island. (Quest 27/30)' },
    { id: 'snowcap_island_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Red Drum', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Red Drum from Snowcap Island. (Quest 28/30)' },
    { id: 'snowcap_island_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Burbot', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Burbot from Snowcap Island. (Quest 29/30)' },
    { id: 'snowcap_island_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Arctic Char', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Arctic Char from Snowcap Island. (Quest 30/30)' },
  ],
  'Sunstone Island': [
    {
      id: 'sunstone_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Sunstone Island',
      rewardMoney: 3500,
      rewardXP: 1500,
      rewardRod: null,
      dialogue: 'Catch any fish from Sunstone Island and bring it to me.',
    },
    {
      id: 'sunstone_merlin',
      npc: 'Merlin',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Sunfish',
      rewardMoney: 8000,
      rewardXP: 4000,
      rewardRod: null,
      dialogue: 'Merlin requires a **Sunfish** for his next spell. They bask in the clear waters around Sunstone.',
    },
    {
      id: 'sunstone_nates_blade',
      npc: 'Miso',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      type: 'multistage',
      questId: 'q12',
      fish: null,
      rewardMoney: 0,
      rewardXP: 0,
      rewardRod: 'Nates Blade',
      dialogue: 'Miso guards Nate\'s Cave. Rebuild **Nates Blade** from its lost parts and prove yourself worthy of the blade.',
    },
  
    { id: 'sunstone_island_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Glassfish', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Glassfish from Sunstone Island. (Quest 1/30)' },
    { id: 'sunstone_island_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sweetfish', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Sweetfish from Sunstone Island. (Quest 2/30)' },
    { id: 'sunstone_island_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chinfish', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Chinfish from Sunstone Island. (Quest 3/30)' },
    { id: 'sunstone_island_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Longtail Bass', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Longtail Bass from Sunstone Island. (Quest 4/30)' },
    { id: 'sunstone_island_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mahi Mahi', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Mahi Mahi from Sunstone Island. (Quest 5/30)' },
    { id: 'sunstone_island_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Napoleonfish', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Napoleonfish from Sunstone Island. (Quest 6/30)' },
    { id: 'sunstone_island_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sunfish', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Sunfish from Sunstone Island. (Quest 7/30)' },
    { id: 'sunstone_island_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Wiifish', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Wiifish from Sunstone Island. (Quest 8/30)' },
    { id: 'sunstone_island_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Voltfish', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Voltfish from Sunstone Island. (Quest 9/30)' },
    { id: 'sunstone_island_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Tartaruga', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Tartaruga from Sunstone Island. (Quest 10/30)' },
    { id: 'sunstone_island_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Speed Core', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Speed Core from Sunstone Island. (Quest 11/30)' },
    { id: 'sunstone_island_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Glassfish', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Glassfish from Sunstone Island. (Quest 12/30)' },
    { id: 'sunstone_island_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sweetfish', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Sweetfish from Sunstone Island. (Quest 13/30)' },
    { id: 'sunstone_island_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chinfish', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Chinfish from Sunstone Island. (Quest 14/30)' },
    { id: 'sunstone_island_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Longtail Bass', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Longtail Bass from Sunstone Island. (Quest 15/30)' },
    { id: 'sunstone_island_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mahi Mahi', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Mahi Mahi from Sunstone Island. (Quest 16/30)' },
    { id: 'sunstone_island_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Napoleonfish', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Napoleonfish from Sunstone Island. (Quest 17/30)' },
    { id: 'sunstone_island_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sunfish', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Sunfish from Sunstone Island. (Quest 18/30)' },
    { id: 'sunstone_island_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Wiifish', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Wiifish from Sunstone Island. (Quest 19/30)' },
    { id: 'sunstone_island_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Voltfish', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Voltfish from Sunstone Island. (Quest 20/30)' },
    { id: 'sunstone_island_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Tartaruga', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Tartaruga from Sunstone Island. (Quest 21/30)' },
    { id: 'sunstone_island_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Speed Core', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Speed Core from Sunstone Island. (Quest 22/30)' },
    { id: 'sunstone_island_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Glassfish', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Glassfish from Sunstone Island. (Quest 23/30)' },
    { id: 'sunstone_island_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sweetfish', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Sweetfish from Sunstone Island. (Quest 24/30)' },
    { id: 'sunstone_island_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chinfish', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Chinfish from Sunstone Island. (Quest 25/30)' },
    { id: 'sunstone_island_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Longtail Bass', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Longtail Bass from Sunstone Island. (Quest 26/30)' },
    { id: 'sunstone_island_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mahi Mahi', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Mahi Mahi from Sunstone Island. (Quest 27/30)' },
    { id: 'sunstone_island_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Napoleonfish', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Napoleonfish from Sunstone Island. (Quest 28/30)' },
    { id: 'sunstone_island_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sunfish', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Sunfish from Sunstone Island. (Quest 29/30)' },
    { id: 'sunstone_island_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Wiifish', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Wiifish from Sunstone Island. (Quest 30/30)' },
  ],
  'Ancient Isle': [
    {
      id: 'ancient_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Ancient Isle',
      rewardMoney: 1000,
      rewardXP: 500,
      rewardRod: null,
      dialogue: 'Catch any fish from Ancient Isle and bring it to me.',
    },
    {
      id: 'ancient_megalodon',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Megalodon',
      rewardMoney: 30000,
      rewardXP: 30000,
      rewardRod: null,
      dialogue: 'Bring me a **Megalodon**. Only the brave dare fish here.',
    },
  
    { id: 'ancient_isle_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cladoselache', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Cladoselache from Ancient Isle. (Quest 1/30)' },
    { id: 'ancient_isle_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Piranha', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Piranha from Ancient Isle. (Quest 2/30)' },
    { id: 'ancient_isle_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Starfish', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Starfish from Ancient Isle. (Quest 3/30)' },
    { id: 'ancient_isle_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anomalocaris', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Anomalocaris from Ancient Isle. (Quest 4/30)' },
    { id: 'ancient_isle_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Onychodus', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Onychodus from Ancient Isle. (Quest 5/30)' },
    { id: 'ancient_isle_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Acanthodii', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Acanthodii from Ancient Isle. (Quest 6/30)' },
    { id: 'ancient_isle_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Xiphactinus', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Xiphactinus from Ancient Isle. (Quest 7/30)' },
    { id: 'ancient_isle_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cobia', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Cobia from Ancient Isle. (Quest 8/30)' },
    { id: 'ancient_isle_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Dunkleosteus', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Dunkleosteus from Ancient Isle. (Quest 9/30)' },
    { id: 'ancient_isle_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ginsu Shark', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Ginsu Shark from Ancient Isle. (Quest 10/30)' },
    { id: 'ancient_isle_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Helicoprion', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Helicoprion from Ancient Isle. (Quest 11/30)' },
    { id: 'ancient_isle_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mosasaurus', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Mosasaurus from Ancient Isle. (Quest 12/30)' },
    { id: 'ancient_isle_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cladoselache', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Cladoselache from Ancient Isle. (Quest 13/30)' },
    { id: 'ancient_isle_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Piranha', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Piranha from Ancient Isle. (Quest 14/30)' },
    { id: 'ancient_isle_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Starfish', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Starfish from Ancient Isle. (Quest 15/30)' },
    { id: 'ancient_isle_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anomalocaris', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Anomalocaris from Ancient Isle. (Quest 16/30)' },
    { id: 'ancient_isle_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Onychodus', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Onychodus from Ancient Isle. (Quest 17/30)' },
    { id: 'ancient_isle_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Acanthodii', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Acanthodii from Ancient Isle. (Quest 18/30)' },
    { id: 'ancient_isle_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Xiphactinus', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Xiphactinus from Ancient Isle. (Quest 19/30)' },
    { id: 'ancient_isle_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cobia', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Cobia from Ancient Isle. (Quest 20/30)' },
    { id: 'ancient_isle_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Dunkleosteus', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Dunkleosteus from Ancient Isle. (Quest 21/30)' },
    { id: 'ancient_isle_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ginsu Shark', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Ginsu Shark from Ancient Isle. (Quest 22/30)' },
    { id: 'ancient_isle_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Helicoprion', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Helicoprion from Ancient Isle. (Quest 23/30)' },
    { id: 'ancient_isle_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Mosasaurus', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Mosasaurus from Ancient Isle. (Quest 24/30)' },
    { id: 'ancient_isle_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cladoselache', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Cladoselache from Ancient Isle. (Quest 25/30)' },
    { id: 'ancient_isle_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Piranha', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Piranha from Ancient Isle. (Quest 26/30)' },
    { id: 'ancient_isle_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Starfish', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Starfish from Ancient Isle. (Quest 27/30)' },
    { id: 'ancient_isle_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anomalocaris', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Anomalocaris from Ancient Isle. (Quest 28/30)' },
    { id: 'ancient_isle_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Onychodus', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Onychodus from Ancient Isle. (Quest 29/30)' },
    { id: 'ancient_isle_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Acanthodii', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Acanthodii from Ancient Isle. (Quest 30/30)' },
  ],
  'Forsaken Shores': [
    {
      id: 'forsaken_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Forsaken Shores',
      rewardMoney: 1200,
      rewardXP: 600,
      rewardRod: null,
      dialogue: 'Catch any fish from Forsaken Shores and bring it to me.',
    },
    {
      id: 'forsaken_ghost',
      npc: 'Ghostly Fisherman',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Ghostfish',
      rewardMoney: 2500,
      rewardXP: 1000,
      rewardRod: null,
      dialogue: 'Bring me a **Ghostfish** — they only appear in the dark.',
    },
  
    { id: 'forsaken_shores_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Corsair Grouper', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Corsair Grouper from Forsaken Shores. (Quest 1/30)' },
    { id: 'forsaken_shores_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Shortfin Mako Shark', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Shortfin Mako Shark from Forsaken Shores. (Quest 2/30)' },
    { id: 'forsaken_shores_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Buccaneer Barracuda', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Buccaneer Barracuda from Forsaken Shores. (Quest 3/30)' },
    { id: 'forsaken_shores_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Galleon Goliath', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Galleon Goliath from Forsaken Shores. (Quest 4/30)' },
    { id: 'forsaken_shores_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cutlass Fish', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Cutlass Fish from Forsaken Shores. (Quest 5/30)' },
    { id: 'forsaken_shores_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Reefrunner Snapper', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Reefrunner Snapper from Forsaken Shores. (Quest 6/30)' },
    { id: 'forsaken_shores_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cursed Eel', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Cursed Eel from Forsaken Shores. (Quest 7/30)' },
    { id: 'forsaken_shores_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cursed Eel', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Cursed Eel from Forsaken Shores. (Quest 8/30)' },
    { id: 'forsaken_shores_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ghostfish', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Ghostfish from Forsaken Shores. (Quest 9/30)' },
    { id: 'forsaken_shores_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Wraithfin', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Wraithfin from Forsaken Shores. (Quest 10/30)' },
    { id: 'forsaken_shores_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Corsair Grouper', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Corsair Grouper from Forsaken Shores. (Quest 11/30)' },
    { id: 'forsaken_shores_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Shortfin Mako Shark', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Shortfin Mako Shark from Forsaken Shores. (Quest 12/30)' },
    { id: 'forsaken_shores_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Buccaneer Barracuda', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Buccaneer Barracuda from Forsaken Shores. (Quest 13/30)' },
    { id: 'forsaken_shores_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Galleon Goliath', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Galleon Goliath from Forsaken Shores. (Quest 14/30)' },
    { id: 'forsaken_shores_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cutlass Fish', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Cutlass Fish from Forsaken Shores. (Quest 15/30)' },
    { id: 'forsaken_shores_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Reefrunner Snapper', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Reefrunner Snapper from Forsaken Shores. (Quest 16/30)' },
    { id: 'forsaken_shores_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cursed Eel', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Cursed Eel from Forsaken Shores. (Quest 17/30)' },
    { id: 'forsaken_shores_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cursed Eel', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Cursed Eel from Forsaken Shores. (Quest 18/30)' },
    { id: 'forsaken_shores_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ghostfish', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Ghostfish from Forsaken Shores. (Quest 19/30)' },
    { id: 'forsaken_shores_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Wraithfin', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Wraithfin from Forsaken Shores. (Quest 20/30)' },
    { id: 'forsaken_shores_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Corsair Grouper', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Corsair Grouper from Forsaken Shores. (Quest 21/30)' },
    { id: 'forsaken_shores_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Shortfin Mako Shark', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Shortfin Mako Shark from Forsaken Shores. (Quest 22/30)' },
    { id: 'forsaken_shores_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Buccaneer Barracuda', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Buccaneer Barracuda from Forsaken Shores. (Quest 23/30)' },
    { id: 'forsaken_shores_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Galleon Goliath', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Galleon Goliath from Forsaken Shores. (Quest 24/30)' },
    { id: 'forsaken_shores_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cutlass Fish', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Cutlass Fish from Forsaken Shores. (Quest 25/30)' },
    { id: 'forsaken_shores_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Reefrunner Snapper', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Reefrunner Snapper from Forsaken Shores. (Quest 26/30)' },
    { id: 'forsaken_shores_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cursed Eel', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Cursed Eel from Forsaken Shores. (Quest 27/30)' },
    { id: 'forsaken_shores_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cursed Eel', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Cursed Eel from Forsaken Shores. (Quest 28/30)' },
    { id: 'forsaken_shores_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Ghostfish', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Ghostfish from Forsaken Shores. (Quest 29/30)' },
    { id: 'forsaken_shores_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Wraithfin', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Wraithfin from Forsaken Shores. (Quest 30/30)' },
  ],
  'Terrapin Island': [
    {
      id: 'terrapin_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Terrapin Island',
      rewardMoney: 1500,
      rewardXP: 700,
      rewardRod: null,
      dialogue: 'Catch any fish from Terrapin Island and bring it to me.',
    },
    {
      id: 'terrapin_turtle',
      npc: 'Turtle Keeper',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Sea Turtle',
      rewardMoney: 3000,
      rewardXP: 1200,
      rewardRod: null,
      dialogue: 'Bring me a **Sea Turtle**. They are gentle creatures.',
    },
  
    { id: 'terrapin_island_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Gudgeon', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Gudgeon from Terrapin Island. (Quest 1/30)' },
    { id: 'terrapin_island_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Smallmouth Bass', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Smallmouth Bass from Terrapin Island. (Quest 2/30)' },
    { id: 'terrapin_island_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Walleye', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Walleye from Terrapin Island. (Quest 3/30)' },
    { id: 'terrapin_island_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'White Bass', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a White Bass from Terrapin Island. (Quest 4/30)' },
    { id: 'terrapin_island_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chinook Salmon', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Chinook Salmon from Terrapin Island. (Quest 5/30)' },
    { id: 'terrapin_island_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Redeye Bass', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Redeye Bass from Terrapin Island. (Quest 6/30)' },
    { id: 'terrapin_island_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Golden Smallmouth Bass', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Golden Smallmouth Bass from Terrapin Island. (Quest 7/30)' },
    { id: 'terrapin_island_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Terrapin', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Terrapin from Terrapin Island. (Quest 8/30)' },
    { id: 'terrapin_island_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sea Turtle', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Sea Turtle from Terrapin Island. (Quest 9/30)' },
    { id: 'terrapin_island_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Giant Tortoise', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Giant Tortoise from Terrapin Island. (Quest 10/30)' },
    { id: 'terrapin_island_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Gudgeon', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Gudgeon from Terrapin Island. (Quest 11/30)' },
    { id: 'terrapin_island_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Smallmouth Bass', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Smallmouth Bass from Terrapin Island. (Quest 12/30)' },
    { id: 'terrapin_island_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Walleye', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Walleye from Terrapin Island. (Quest 13/30)' },
    { id: 'terrapin_island_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'White Bass', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a White Bass from Terrapin Island. (Quest 14/30)' },
    { id: 'terrapin_island_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chinook Salmon', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Chinook Salmon from Terrapin Island. (Quest 15/30)' },
    { id: 'terrapin_island_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Redeye Bass', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Redeye Bass from Terrapin Island. (Quest 16/30)' },
    { id: 'terrapin_island_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Golden Smallmouth Bass', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Golden Smallmouth Bass from Terrapin Island. (Quest 17/30)' },
    { id: 'terrapin_island_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Terrapin', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Terrapin from Terrapin Island. (Quest 18/30)' },
    { id: 'terrapin_island_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sea Turtle', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Sea Turtle from Terrapin Island. (Quest 19/30)' },
    { id: 'terrapin_island_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Giant Tortoise', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Giant Tortoise from Terrapin Island. (Quest 20/30)' },
    { id: 'terrapin_island_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Gudgeon', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Gudgeon from Terrapin Island. (Quest 21/30)' },
    { id: 'terrapin_island_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Smallmouth Bass', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Smallmouth Bass from Terrapin Island. (Quest 22/30)' },
    { id: 'terrapin_island_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Walleye', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Walleye from Terrapin Island. (Quest 23/30)' },
    { id: 'terrapin_island_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'White Bass', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a White Bass from Terrapin Island. (Quest 24/30)' },
    { id: 'terrapin_island_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Chinook Salmon', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Chinook Salmon from Terrapin Island. (Quest 25/30)' },
    { id: 'terrapin_island_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Redeye Bass', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Redeye Bass from Terrapin Island. (Quest 26/30)' },
    { id: 'terrapin_island_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Golden Smallmouth Bass', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Golden Smallmouth Bass from Terrapin Island. (Quest 27/30)' },
    { id: 'terrapin_island_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Terrapin', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Terrapin from Terrapin Island. (Quest 28/30)' },
    { id: 'terrapin_island_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sea Turtle', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Sea Turtle from Terrapin Island. (Quest 29/30)' },
    { id: 'terrapin_island_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Giant Tortoise', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Giant Tortoise from Terrapin Island. (Quest 30/30)' },
  ],
  'The Depths': [
    {
      id: 'depths_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'The Depths',
      rewardMoney: 2000,
      rewardXP: 800,
      rewardRod: null,
      dialogue: 'Catch any fish from The Depths and bring it to me.',
    },
    {
      id: 'depths_anglerfish',
      npc: 'Deep Sea Explorer',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Anglerfish',
      rewardMoney: 4000,
      rewardXP: 1500,
      rewardRod: null,
      dialogue: 'Bring me an **Anglerfish** — they glow in the dark.',
    },
  
    { id: 'the_depths_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Deep-sea Dragonfish', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Deep-sea Dragonfish from The Depths. (Quest 1/30)' },
    { id: 'the_depths_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Deep-sea Hatchetfish', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Deep-sea Hatchetfish from The Depths. (Quest 2/30)' },
    { id: 'the_depths_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Depth Octopus', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Depth Octopus from The Depths. (Quest 3/30)' },
    { id: 'the_depths_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Frilled Shark', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Frilled Shark from The Depths. (Quest 4/30)' },
    { id: 'the_depths_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Luminescent Minnow', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Luminescent Minnow from The Depths. (Quest 5/30)' },
    { id: 'the_depths_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Three-eyed Fish', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Three-eyed Fish from The Depths. (Quest 6/30)' },
    { id: 'the_depths_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Goblin Shark', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Goblin Shark from The Depths. (Quest 7/30)' },
    { id: 'the_depths_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lanternfish', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Lanternfish from The Depths. (Quest 8/30)' },
    { id: 'the_depths_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Gulper Eel', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Gulper Eel from The Depths. (Quest 9/30)' },
    { id: 'the_depths_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anglerfish', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Anglerfish from The Depths. (Quest 10/30)' },
    { id: 'the_depths_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Abyssal Leviathan', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Abyssal Leviathan from The Depths. (Quest 11/30)' },
    { id: 'the_depths_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Deep-sea Dragonfish', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Deep-sea Dragonfish from The Depths. (Quest 12/30)' },
    { id: 'the_depths_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Deep-sea Hatchetfish', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Deep-sea Hatchetfish from The Depths. (Quest 13/30)' },
    { id: 'the_depths_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Depth Octopus', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Depth Octopus from The Depths. (Quest 14/30)' },
    { id: 'the_depths_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Frilled Shark', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Frilled Shark from The Depths. (Quest 15/30)' },
    { id: 'the_depths_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Luminescent Minnow', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Luminescent Minnow from The Depths. (Quest 16/30)' },
    { id: 'the_depths_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Three-eyed Fish', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Three-eyed Fish from The Depths. (Quest 17/30)' },
    { id: 'the_depths_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Goblin Shark', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Goblin Shark from The Depths. (Quest 18/30)' },
    { id: 'the_depths_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lanternfish', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Lanternfish from The Depths. (Quest 19/30)' },
    { id: 'the_depths_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Gulper Eel', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Gulper Eel from The Depths. (Quest 20/30)' },
    { id: 'the_depths_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Anglerfish', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Anglerfish from The Depths. (Quest 21/30)' },
    { id: 'the_depths_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Abyssal Leviathan', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Abyssal Leviathan from The Depths. (Quest 22/30)' },
    { id: 'the_depths_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Deep-sea Dragonfish', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Deep-sea Dragonfish from The Depths. (Quest 23/30)' },
    { id: 'the_depths_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Deep-sea Hatchetfish', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Deep-sea Hatchetfish from The Depths. (Quest 24/30)' },
    { id: 'the_depths_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Depth Octopus', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Depth Octopus from The Depths. (Quest 25/30)' },
    { id: 'the_depths_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Frilled Shark', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Frilled Shark from The Depths. (Quest 26/30)' },
    { id: 'the_depths_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Luminescent Minnow', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Luminescent Minnow from The Depths. (Quest 27/30)' },
    { id: 'the_depths_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Three-eyed Fish', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Three-eyed Fish from The Depths. (Quest 28/30)' },
    { id: 'the_depths_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Goblin Shark', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Goblin Shark from The Depths. (Quest 29/30)' },
    { id: 'the_depths_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lanternfish', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Lanternfish from The Depths. (Quest 30/30)' },
  ],
  'Desolate Deep': [
    {
      id: 'desolate_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Desolate Deep',
      rewardMoney: 3000,
      rewardXP: 1200,
      rewardRod: null,
      dialogue: 'Catch any fish from Desolate Deep and bring it to me.',
    },
    {
      id: 'desolate_void',
      npc: 'Void Hunter',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Void Fish',
      rewardMoney: 10000,
      rewardXP: 3000,
      rewardRod: null,
      dialogue: 'Bring me a **Void Fish** — it only appears in the darkest waters.',
    },
  
    { id: 'desolate_deep_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Horseshoe Crab', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Horseshoe Crab from Desolate Deep. (Quest 1/30)' },
    { id: 'desolate_deep_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Slate Tuna', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Slate Tuna from Desolate Deep. (Quest 2/30)' },
    { id: 'desolate_deep_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Phantom Ray', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Phantom Ray from Desolate Deep. (Quest 3/30)' },
    { id: 'desolate_deep_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cockatoo Squid', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Cockatoo Squid from Desolate Deep. (Quest 4/30)' },
    { id: 'desolate_deep_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Banditfish', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Banditfish from Desolate Deep. (Quest 5/30)' },
    { id: 'desolate_deep_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Midnight Axolotl', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Midnight Axolotl from Desolate Deep. (Quest 6/30)' },
    { id: 'desolate_deep_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Barbed Shark', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Barbed Shark from Desolate Deep. (Quest 7/30)' },
    { id: 'desolate_deep_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Shadow Shark', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Shadow Shark from Desolate Deep. (Quest 8/30)' },
    { id: 'desolate_deep_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Void Fish', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Void Fish from Desolate Deep. (Quest 9/30)' },
    { id: 'desolate_deep_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Horseshoe Crab', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Horseshoe Crab from Desolate Deep. (Quest 10/30)' },
    { id: 'desolate_deep_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Slate Tuna', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Slate Tuna from Desolate Deep. (Quest 11/30)' },
    { id: 'desolate_deep_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Phantom Ray', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Phantom Ray from Desolate Deep. (Quest 12/30)' },
    { id: 'desolate_deep_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cockatoo Squid', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Cockatoo Squid from Desolate Deep. (Quest 13/30)' },
    { id: 'desolate_deep_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Banditfish', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Banditfish from Desolate Deep. (Quest 14/30)' },
    { id: 'desolate_deep_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Midnight Axolotl', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Midnight Axolotl from Desolate Deep. (Quest 15/30)' },
    { id: 'desolate_deep_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Barbed Shark', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Barbed Shark from Desolate Deep. (Quest 16/30)' },
    { id: 'desolate_deep_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Shadow Shark', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Shadow Shark from Desolate Deep. (Quest 17/30)' },
    { id: 'desolate_deep_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Void Fish', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Void Fish from Desolate Deep. (Quest 18/30)' },
    { id: 'desolate_deep_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Horseshoe Crab', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Horseshoe Crab from Desolate Deep. (Quest 19/30)' },
    { id: 'desolate_deep_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Slate Tuna', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Slate Tuna from Desolate Deep. (Quest 20/30)' },
    { id: 'desolate_deep_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Phantom Ray', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Phantom Ray from Desolate Deep. (Quest 21/30)' },
    { id: 'desolate_deep_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Cockatoo Squid', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Cockatoo Squid from Desolate Deep. (Quest 22/30)' },
    { id: 'desolate_deep_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Banditfish', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Banditfish from Desolate Deep. (Quest 23/30)' },
    { id: 'desolate_deep_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Midnight Axolotl', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Midnight Axolotl from Desolate Deep. (Quest 24/30)' },
    { id: 'desolate_deep_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Barbed Shark', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Barbed Shark from Desolate Deep. (Quest 25/30)' },
    { id: 'desolate_deep_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Shadow Shark', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Shadow Shark from Desolate Deep. (Quest 26/30)' },
    { id: 'desolate_deep_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Void Fish', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Void Fish from Desolate Deep. (Quest 27/30)' },
    { id: 'desolate_deep_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Horseshoe Crab', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Horseshoe Crab from Desolate Deep. (Quest 28/30)' },
    { id: 'desolate_deep_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Slate Tuna', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Slate Tuna from Desolate Deep. (Quest 29/30)' },
    { id: 'desolate_deep_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Phantom Ray', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Phantom Ray from Desolate Deep. (Quest 30/30)' },
  ],
  'Keepers Altar': [
    {
      id: 'keepers_sacred',
      npc: 'Keeper',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Sacred Koi',
      rewardMoney: 25000,
      rewardXP: 20000,
      rewardRod: null,
      dialogue: 'Bring me a **Sacred Koi** — a gift for the altar.',
    },
    {
      id: 'keepers_castbound',
      npc: 'Castbound Keeper',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      type: 'multistage',
      questId: 'q11',
      fish: null,
      rewardMoney: 0,
      rewardXP: 0,
      rewardRod: 'Castbound Rod',
      dialogue: 'Prove yourself worthy of the **Castbound Rod**. Complete all three trials and pay its price.',
    },
  
    { id: 'keepers_altar_auto1', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pale Tang', rewardMoney: 250, rewardXP: 60, rewardRod: null, dialogue: 'Bring me a Pale Tang from Keepers Altar. (Quest 1/30)' },
    { id: 'keepers_altar_auto2', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bluefish', rewardMoney: 450, rewardXP: 90, rewardRod: null, dialogue: 'Bring me a Bluefish from Keepers Altar. (Quest 2/30)' },
    { id: 'keepers_altar_auto3', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keepers Guardian', rewardMoney: 650, rewardXP: 120, rewardRod: null, dialogue: 'Bring me a Keepers Guardian from Keepers Altar. (Quest 3/30)' },
    { id: 'keepers_altar_auto4', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lapisjack', rewardMoney: 850, rewardXP: 150, rewardRod: null, dialogue: 'Bring me a Lapisjack from Keepers Altar. (Quest 4/30)' },
    { id: 'keepers_altar_auto5', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Umbral Shark', rewardMoney: 1050, rewardXP: 180, rewardRod: null, dialogue: 'Bring me a Umbral Shark from Keepers Altar. (Quest 5/30)' },
    { id: 'keepers_altar_auto6', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keeper Fish', rewardMoney: 1250, rewardXP: 210, rewardRod: null, dialogue: 'Bring me a Keeper Fish from Keepers Altar. (Quest 6/30)' },
    { id: 'keepers_altar_auto7', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sacred Koi', rewardMoney: 1450, rewardXP: 240, rewardRod: null, dialogue: 'Bring me a Sacred Koi from Keepers Altar. (Quest 7/30)' },
    { id: 'keepers_altar_auto8', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Seraph of the Sea', rewardMoney: 1650, rewardXP: 270, rewardRod: null, dialogue: 'Bring me a Seraph of the Sea from Keepers Altar. (Quest 8/30)' },
    { id: 'keepers_altar_auto9', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pale Tang', rewardMoney: 1850, rewardXP: 300, rewardRod: null, dialogue: 'Bring me a Pale Tang from Keepers Altar. (Quest 9/30)' },
    { id: 'keepers_altar_auto10', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bluefish', rewardMoney: 2050, rewardXP: 330, rewardRod: null, dialogue: 'Bring me a Bluefish from Keepers Altar. (Quest 10/30)' },
    { id: 'keepers_altar_auto11', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keepers Guardian', rewardMoney: 2250, rewardXP: 360, rewardRod: null, dialogue: 'Bring me a Keepers Guardian from Keepers Altar. (Quest 11/30)' },
    { id: 'keepers_altar_auto12', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lapisjack', rewardMoney: 2450, rewardXP: 390, rewardRod: null, dialogue: 'Bring me a Lapisjack from Keepers Altar. (Quest 12/30)' },
    { id: 'keepers_altar_auto13', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Umbral Shark', rewardMoney: 2650, rewardXP: 420, rewardRod: null, dialogue: 'Bring me a Umbral Shark from Keepers Altar. (Quest 13/30)' },
    { id: 'keepers_altar_auto14', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keeper Fish', rewardMoney: 2850, rewardXP: 450, rewardRod: null, dialogue: 'Bring me a Keeper Fish from Keepers Altar. (Quest 14/30)' },
    { id: 'keepers_altar_auto15', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sacred Koi', rewardMoney: 3050, rewardXP: 480, rewardRod: null, dialogue: 'Bring me a Sacred Koi from Keepers Altar. (Quest 15/30)' },
    { id: 'keepers_altar_auto16', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Seraph of the Sea', rewardMoney: 3250, rewardXP: 510, rewardRod: null, dialogue: 'Bring me a Seraph of the Sea from Keepers Altar. (Quest 16/30)' },
    { id: 'keepers_altar_auto17', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pale Tang', rewardMoney: 3450, rewardXP: 540, rewardRod: null, dialogue: 'Bring me a Pale Tang from Keepers Altar. (Quest 17/30)' },
    { id: 'keepers_altar_auto18', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bluefish', rewardMoney: 3650, rewardXP: 570, rewardRod: null, dialogue: 'Bring me a Bluefish from Keepers Altar. (Quest 18/30)' },
    { id: 'keepers_altar_auto19', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keepers Guardian', rewardMoney: 3850, rewardXP: 600, rewardRod: null, dialogue: 'Bring me a Keepers Guardian from Keepers Altar. (Quest 19/30)' },
    { id: 'keepers_altar_auto20', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lapisjack', rewardMoney: 4050, rewardXP: 630, rewardRod: null, dialogue: 'Bring me a Lapisjack from Keepers Altar. (Quest 20/30)' },
    { id: 'keepers_altar_auto21', npc: 'Local Angler', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Umbral Shark', rewardMoney: 4250, rewardXP: 660, rewardRod: null, dialogue: 'Bring me a Umbral Shark from Keepers Altar. (Quest 21/30)' },
    { id: 'keepers_altar_auto22', npc: 'Dockmaster', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keeper Fish', rewardMoney: 4450, rewardXP: 690, rewardRod: null, dialogue: 'Bring me a Keeper Fish from Keepers Altar. (Quest 22/30)' },
    { id: 'keepers_altar_auto23', npc: 'Researcher', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Sacred Koi', rewardMoney: 4650, rewardXP: 720, rewardRod: null, dialogue: 'Bring me a Sacred Koi from Keepers Altar. (Quest 23/30)' },
    { id: 'keepers_altar_auto24', npc: 'Old Diver', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Seraph of the Sea', rewardMoney: 4850, rewardXP: 750, rewardRod: null, dialogue: 'Bring me a Seraph of the Sea from Keepers Altar. (Quest 24/30)' },
    { id: 'keepers_altar_auto25', npc: 'Merchant', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Pale Tang', rewardMoney: 5050, rewardXP: 780, rewardRod: null, dialogue: 'Bring me a Pale Tang from Keepers Altar. (Quest 25/30)' },
    { id: 'keepers_altar_auto26', npc: 'Scout', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Bluefish', rewardMoney: 5250, rewardXP: 810, rewardRod: null, dialogue: 'Bring me a Bluefish from Keepers Altar. (Quest 26/30)' },
    { id: 'keepers_altar_auto27', npc: 'Wanderer', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keepers Guardian', rewardMoney: 5450, rewardXP: 840, rewardRod: null, dialogue: 'Bring me a Keepers Guardian from Keepers Altar. (Quest 27/30)' },
    { id: 'keepers_altar_auto28', npc: 'Captain', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Lapisjack', rewardMoney: 5650, rewardXP: 870, rewardRod: null, dialogue: 'Bring me a Lapisjack from Keepers Altar. (Quest 28/30)' },
    { id: 'keepers_altar_auto29', npc: 'Mystic', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Umbral Shark', rewardMoney: 5850, rewardXP: 900, rewardRod: null, dialogue: 'Bring me a Umbral Shark from Keepers Altar. (Quest 29/30)' },
    { id: 'keepers_altar_auto30', npc: 'Collector', npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png', fish: 'Keeper Fish', rewardMoney: 6050, rewardXP: 930, rewardRod: null, dialogue: 'Bring me a Keeper Fish from Keepers Altar. (Quest 30/30)' },
  ],
  Atlantis: [
    {
      id: 'atlantis_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Atlantis',
      rewardMoney: 15000,
      rewardXP: 6000,
      rewardRod: null,
      dialogue: 'Catch any fish from Atlantis and bring it to me.',
    },
    {
      id: 'atlantis_sunken_trial',
      npc: 'Sunken Trial Warden',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      type: 'multistage',
      questId: 'q13',
      fish: null,
      rewardMoney: 0,
      rewardXP: 0,
      rewardRod: 'Tempest Rod',
      dialogue: 'Pass the three trials of the **Sunken Depths** and claim the storm-forged **Tempest Rod**.',
    },
    {
      id: 'atlantis_poseidon',
      npc: 'Poseidon',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      type: 'multistage',
      questId: 'q14',
      fish: null,
      rewardMoney: 0,
      rewardXP: 0,
      rewardRod: 'Poseidon Rod',
      dialogue: 'Bring the offerings of the deep and earn **Poseidon\'s Blessing** — the **Poseidon Rod**.',
    },
    {
      id: 'atlantis_zeus',
      npc: 'Zeus',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      type: 'multistage',
      questId: 'q15',
      fish: null,
      rewardMoney: 0,
      rewardXP: 0,
      rewardRod: 'Zeus Rod',
      dialogue: 'Survive the **Zeus Trial** and wield the thunder with the **Zeus Rod**.',
    },
  ],
  Nevermoor: [
    {
      id: 'nevermoor_angler',
      npc: 'Angler',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: null,
      randomFromIsland: 'Nevermoor',
      rewardMoney: 30000,
      rewardXP: 10000,
      rewardRod: null,
      dialogue: 'Catch any fish from Nevermoor and bring it to me. Mind the cold!',
    },
    {
      id: 'nevermoor_smith',
      npc: 'Frost-Born Smith',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      fish: 'Glass Diamond',
      rewardMoney: 50000,
      rewardXP: 15000,
      rewardRod: null,
      dialogue: 'Bring me a **Glass Diamond** — the Frozen Furnace forges only the finest blades.',
    },
    {
      id: 'nevermoor_rod',
      npc: 'Yorick',
      npcImage: 'https://static.wikitide.net/fischwiki/thumb/b/bf/Angler.png/90px-Angler.png',
      type: 'multistage',
      questId: 'q16',
      fish: null,
      rewardMoney: 0,
      rewardXP: 0,
      rewardRod: 'Rod of Nevermoor',
      dialogue: 'Answer Yorick\'s riddles, gather the lost offerings, and craft the **Rod of Nevermoor**.',
    },
  ],
};

const BOATS = {
  Rowboat:   { name: 'Rowboat',   price: 0,     speed: 1.0, desc: 'Slow starter boat.' },
  Surfboard: { name: 'Surfboard', price: 1500,  speed: 1.67, desc: 'Slightly faster.' },
  'Bass Boat': { name: 'Bass Boat', price: 6000, speed: 2, desc: 'Balanced boat.' },
  Speedboat: { name: 'Speedboat', price: 15000, speed: 3, desc: 'Fast and reliable.' },
  Jetski:    { name: 'Jetski',    price: 50000, speed: 5.5, desc: 'Fastest boat.' },
};

// ─── Рыбы ───────────────────────────────────────────────────────────────────
const FISH = [
  // Moosewood
  { name: 'Anchovy', rarity: 'Common', weight: [0.1, 0.4], price: 33, xp: 5, island: 'Moosewood', image: IMG.Anchovy },
  { name: 'Mackerel', rarity: 'Common', weight: [1.0, 4.0], price: 32, xp: 6, island: 'Moosewood', image: IMG.Mackerel },
  { name: 'Red Snapper', rarity: 'Common', weight: [2.0, 6.0], price: 30, xp: 6, island: 'Moosewood', image: IMG.RedSnapper },
  { name: 'Sockeye Salmon', rarity: 'Common', weight: [2.0, 7.0], price: 33, xp: 7, island: 'Moosewood', image: IMG.SockeyeSalmon },
  { name: 'Trout', rarity: 'Common', weight: [1.5, 5.0], price: 31, xp: 6, island: 'Moosewood', image: IMG.Trout },
  { name: 'Barracuda', rarity: 'Uncommon', weight: [5.0, 12.0], price: 83, xp: 12, island: 'Moosewood', image: IMG.Barracuda },
  { name: 'Eel', rarity: 'Uncommon', weight: [1.5, 4.0], price: 128, xp: 14, island: 'Moosewood', image: IMG.Eel },
  { name: 'Flounder', rarity: 'Uncommon', weight: [2.0, 5.0], price: 134, xp: 13, island: 'Moosewood', image: IMG.Flounder },
  { name: 'Pike', rarity: 'Rare', weight: [1.5, 3.5], price: 149, xp: 25, island: 'Moosewood', image: IMG.Pike },
  { name: 'Snook', rarity: 'Rare', weight: [3.0, 8.0], price: 149, xp: 26, island: 'Moosewood', image: IMG.Snook },
  { name: 'Bull Shark', rarity: 'Rare', weight: [60, 160], price: 1523, xp: 40, island: 'Moosewood', image: IMG.BullShark },
  { name: 'Moonfish', rarity: 'Epic', weight: [200, 500], price: 1469, xp: 60, island: 'Moosewood', image: IMG.Moonfish },
  { name: 'Whisker Bill', rarity: 'Mythic', weight: [40, 100], price: 2093, xp: 250, island: 'Moosewood', image: IMG.WhiskerBill },

  // Roslit Bay
  { name: 'Chub', rarity: 'Common', weight: [1.0, 3.0], price: 26, xp: 5, island: 'Roslit Bay', image: IMG.Chub },
  { name: 'Minnow', rarity: 'Common', weight: [0.2, 0.8], price: 38, xp: 5, island: 'Roslit Bay', image: IMG.Minnow },
  { name: 'Perch', rarity: 'Common', weight: [0.4, 1.0], price: 42, xp: 6, island: 'Roslit Bay', image: IMG.Perch },
  { name: 'Sardine', rarity: 'Common', weight: [0.1, 0.3], price: 34, xp: 5, island: 'Roslit Bay', image: IMG.Sardine },
  { name: 'Sea Bass', rarity: 'Common', weight: [2.0, 6.0], price: 35, xp: 6, island: 'Roslit Bay', image: IMG.SeaBass },
  { name: 'Blue Tang', rarity: 'Uncommon', weight: [0.5, 1.5], price: 65, xp: 12, island: 'Roslit Bay', image: IMG.BlueTang },
  { name: 'Butterflyfish', rarity: 'Uncommon', weight: [0.5, 1.2], price: 62, xp: 12, island: 'Roslit Bay', image: IMG.Butterflyfish },
  { name: 'Clownfish', rarity: 'Uncommon', weight: [0.3, 0.8], price: 76, xp: 13, island: 'Roslit Bay', image: IMG.Clownfish },
  { name: 'Pufferfish', rarity: 'Rare', weight: [0.8, 2.0], price: 204, xp: 25, island: 'Roslit Bay', image: IMG.Pufferfish },
  { name: 'Angelfish', rarity: 'Rare', weight: [0.8, 2.0], price: 138, xp: 26, island: 'Roslit Bay', image: IMG.Angelfish },
  { name: 'Ribbon Eel', rarity: 'Rare', weight: [5.0, 12.0], price: 121, xp: 28, island: 'Roslit Bay', image: IMG.RibbonEel },
  { name: 'Dumbo Octopus', rarity: 'Legendary', weight: [2.0, 6.0], price: 1253, xp: 90, island: 'Roslit Bay', image: IMG.DumboOctopus },
  { name: 'Manta Ray', rarity: 'Mythic', weight: [500, 1200], price: 2776, xp: 280, island: 'Roslit Bay', image: IMG.MantaRay },

  // Mushgrove Swamp
  { name: 'Swamp Bass', rarity: 'Common', weight: [2.0, 6.0], price: 35, xp: 5, island: 'Mushgrove Swamp', image: IMG.SwampBass },
  { name: 'White Perch', rarity: 'Common', weight: [0.4, 1.0], price: 32, xp: 5, island: 'Mushgrove Swamp', image: IMG.WhitePerch },
  { name: 'Bowfin', rarity: 'Uncommon', weight: [3.0, 6.0], price: 83, xp: 12, island: 'Mushgrove Swamp', image: IMG.Bowfin },
  { name: 'Grey Carp', rarity: 'Uncommon', weight: [3.0, 6.0], price: 71, xp: 12, island: 'Mushgrove Swamp', image: IMG.GreyCarp },
  { name: 'Catfish', rarity: 'Rare', weight: [6.0, 14.0], price: 235, xp: 25, island: 'Mushgrove Swamp', image: IMG.Catfish },
  { name: 'Marsh Gar', rarity: 'Rare', weight: [15, 40], price: 255, xp: 28, island: 'Mushgrove Swamp', image: IMG.MarshGar },
  { name: 'Alligator', rarity: 'Legendary', weight: [150, 300], price: 1424, xp: 90, island: 'Mushgrove Swamp', image: IMG.Alligator },
  { name: 'Handfish', rarity: 'Mythic', weight: [2.0, 6.0], price: 2094, xp: 280, island: 'Mushgrove Swamp', image: IMG.Handfish },

  // Snowcap Island
  { name: 'Bluegill', rarity: 'Common', weight: [0.2, 0.5], price: 30, xp: 5, island: 'Snowcap Island', image: IMG.Bluegill },
  { name: 'Herring', rarity: 'Common', weight: [0.5, 1.2], price: 38, xp: 5, island: 'Snowcap Island', image: IMG.Herring },
  { name: 'Pollock', rarity: 'Common', weight: [2.0, 4.0], price: 33, xp: 5, island: 'Snowcap Island', image: IMG.Pollock },
  { name: 'Red Drum', rarity: 'Common', weight: [1.0, 2.5], price: 39, xp: 6, island: 'Snowcap Island', image: IMG.RedDrum },
  { name: 'Burbot', rarity: 'Uncommon', weight: [2.0, 5.0], price: 78, xp: 12, island: 'Snowcap Island', image: IMG.Burbot },
  { name: 'Arctic Char', rarity: 'Uncommon', weight: [2.0, 6.0], price: 75, xp: 13, island: 'Snowcap Island', image: IMG.ArcticChar },
  { name: 'Lingcod', rarity: 'Uncommon', weight: [6.0, 12.0], price: 147, xp: 15, island: 'Snowcap Island', image: IMG.Lingcod },
  { name: 'Sturgeon', rarity: 'Rare', weight: [20, 60], price: 180, xp: 28, island: 'Snowcap Island', image: IMG.Sturgeon },
  { name: 'Glacier Pike', rarity: 'Rare', weight: [1.5, 3.5], price: 149, xp: 28, island: 'Snowcap Island', image: IMG.GlacierPike },
  { name: 'Pond Emperor', rarity: 'Legendary', weight: [120, 220], price: 720, xp: 90, island: 'Snowcap Island', image: IMG.PondEmperor },
  { name: 'Glacierfish', rarity: 'Mythic', weight: [30, 70], price: 2634, xp: 280, island: 'Snowcap Island', image: IMG.Glacierfish },
  { name: 'Ringle', rarity: 'Mythic', weight: [0.1, 0.4], price: 1846, xp: 280, island: 'Snowcap Island', image: IMG.Ringle },

  // Sunstone Island
  { name: 'Glassfish', rarity: 'Common', weight: [0.2, 0.8], price: 51, xp: 5, island: 'Sunstone Island', image: IMG.Glassfish },
  { name: 'Sweetfish', rarity: 'Common', weight: [0.3, 1.0], price: 52, xp: 5, island: 'Sunstone Island', image: IMG.Sweetfish },
  { name: 'Chinfish', rarity: 'Uncommon', weight: [0.5, 1.5], price: 105, xp: 12, island: 'Sunstone Island', image: IMG.Chinfish },
  { name: 'Longtail Bass', rarity: 'Uncommon', weight: [1.0, 3.0], price: 108, xp: 12, island: 'Sunstone Island', image: IMG.LongtailBass },
  { name: 'Mahi Mahi', rarity: 'Rare', weight: [5, 15], price: 150, xp: 50, island: 'Sunstone Island', image: IMG.MahiMahi },
  { name: 'Napoleonfish', rarity: 'Rare', weight: [20, 60], price: 300, xp: 60, island: 'Sunstone Island', image: IMG.Napoleonfish },
  { name: 'Sunfish', rarity: 'Legendary', weight: [200, 500], price: 750, xp: 180, island: 'Sunstone Island', image: IMG.Sunfish },
  { name: 'Wiifish', rarity: 'Legendary', weight: [30, 90], price: 900, xp: 200, island: 'Sunstone Island', image: IMG.Wiifish },
  { name: 'Voltfish', rarity: 'Mythic', weight: [10, 30], price: 2200, xp: 300, island: 'Sunstone Island', image: IMG.Voltfish },
  { name: 'Tartaruga', rarity: 'Mythic', weight: [80, 200], price: 3000, xp: 350, island: 'Sunstone Island', image: IMG.Tartaruga },
  { name: 'Speed Core', rarity: 'Mythic', weight: [5, 15], price: 4000, xp: 350, island: 'Sunstone Island', image: IMG.SpeedCore },
  { name: 'Crustal Colossus', rarity: 'Secret', weight: [500, 2000], price: 30000, xp: 2500, island: 'Sunstone Island', image: IMG.CrustalColossus },

  // Ancient Isle
  { name: 'Cladoselache', rarity: 'Common', weight: [15, 30], price: 47, xp: 5, island: 'Ancient Isle', image: IMG.Cladoselache },
  { name: 'Piranha', rarity: 'Common', weight: [2.0, 5.0], price: 38, xp: 5, island: 'Ancient Isle', image: IMG.Piranha },
  { name: 'Starfish', rarity: 'Common', weight: [3.0, 6.0], price: 65, xp: 6, island: 'Ancient Isle', image: IMG.Starfish },
  { name: 'Anomalocaris', rarity: 'Uncommon', weight: [15, 35], price: 68, xp: 12, island: 'Ancient Isle', image: IMG.Anomalocaris },
  { name: 'Onychodus', rarity: 'Uncommon', weight: [80, 160], price: 94, xp: 14, island: 'Ancient Isle', image: IMG.Onychodus },
  { name: 'Acanthodii', rarity: 'Uncommon', weight: [10, 20], price: 195, xp: 15, island: 'Ancient Isle', image: IMG.Acanthodii },
  { name: 'Xiphactinus', rarity: 'Rare', weight: [120, 220], price: 187, xp: 26, island: 'Ancient Isle', image: IMG.Xiphactinus },
  { name: 'Cobia', rarity: 'Rare', weight: [40, 70], price: 262, xp: 28, island: 'Ancient Isle', image: IMG.Cobia },
  { name: 'Dunkleosteus', rarity: 'Rare', weight: [1500, 2700], price: 1331, xp: 40, island: 'Ancient Isle', image: IMG.Dunkleosteus },
  { name: 'Ginsu Shark', rarity: 'Legendary', weight: [600, 1200], price: 1672, xp: 90, island: 'Ancient Isle', image: IMG.GinsuShark },
  { name: 'Helicoprion', rarity: 'Legendary', weight: [250, 450], price: 2761, xp: 90, island: 'Ancient Isle', image: IMG.Helicoprion },
  { name: 'Mosasaurus', rarity: 'Mythic', weight: [8000, 16000], price: 2967, xp: 280, island: 'Ancient Isle', image: IMG.Mosasaurus },
  { name: 'Megalodon', rarity: 'Secret', weight: [40000, 150000], price: 27285, xp: 1500, island: 'Ancient Isle', image: IMG.Megalodon },
  { name: 'Ancient Megalodon', rarity: 'Secret', weight: [40000, 150000], price: 32143, xp: 2000, island: 'Ancient Isle', image: IMG.AncientMegalodon },
  { name: 'Void Leviathan', rarity: 'Exotic', weight: [60000, 200000], price: 90000, xp: 4500, island: 'Ancient Isle', image: IMG.VoidLeviathan },

  // Forsaken Shores
  { name: 'Corsair Grouper', rarity: 'Common', weight: [1.0, 5.0], price: 31, xp: 5, island: 'Forsaken Shores', image: IMG.CorsairGrouper },
  { name: 'Shortfin Mako Shark', rarity: 'Common', weight: [10, 40], price: 33, xp: 6, island: 'Forsaken Shores', image: IMG.ShortfinMakoShark },
  { name: 'Buccaneer Barracuda', rarity: 'Uncommon', weight: [2.0, 8.0], price: 76, xp: 12, island: 'Forsaken Shores', image: IMG.BuccaneerBarracuda },
  { name: 'Galleon Goliath', rarity: 'Uncommon', weight: [5.0, 15.0], price: 69, xp: 13, island: 'Forsaken Shores', image: IMG.GalleonGoliath },
  { name: 'Cutlass Fish', rarity: 'Rare', weight: [3.0, 10.0], price: 152, xp: 25, island: 'Forsaken Shores', image: IMG.CutlassFish },
  { name: 'Reefrunner Snapper', rarity: 'Rare', weight: [2.0, 6.0], price: 251, xp: 26, island: 'Forsaken Shores', image: IMG.ReefrunnerSnapper },
  { name: 'Cursed Eel', rarity: 'Rare', weight: [3.0, 10.0], price: 266, xp: 28, island: 'Forsaken Shores', image: IMG.CursedEel },
  { name: 'Cursed Eel', rarity: 'Rare', weight: [3.0, 10.0], price: 220, xp: 30, island: 'Forsaken Shores', image: IMG.CursedEel },
  { name: 'Ghostfish', rarity: 'Epic', weight: [1.0, 3.0], price: 500, xp: 70, island: 'Forsaken Shores', image: IMG.Ghostfish },
  { name: 'Wraithfin', rarity: 'Legendary', weight: [5.0, 20.0], price: 1200, xp: 120, island: 'Forsaken Shores', image: IMG.Wraithfin },

  // Terrapin Island
  { name: 'Gudgeon', rarity: 'Common', weight: [0.1, 0.4], price: 28, xp: 4, island: 'Terrapin Island', image: IMG.Gudgeon },
  { name: 'Smallmouth Bass', rarity: 'Common', weight: [0.8, 2.0], price: 55, xp: 5, island: 'Terrapin Island', image: IMG.SmallmouthBass },
  { name: 'Walleye', rarity: 'Uncommon', weight: [2.0, 4.0], price: 59, xp: 12, island: 'Terrapin Island', image: IMG.Walleye },
  { name: 'White Bass', rarity: 'Uncommon', weight: [1.0, 2.0], price: 68, xp: 13, island: 'Terrapin Island', image: IMG.WhiteBass },
  { name: 'Chinook Salmon', rarity: 'Rare', weight: [15, 35], price: 148, xp: 25, island: 'Terrapin Island', image: IMG.ChinookSalmon },
  { name: 'Redeye Bass', rarity: 'Rare', weight: [0.5, 1.5], price: 68, xp: 26, island: 'Terrapin Island', image: IMG.RedeyeBass },
  { name: 'Golden Smallmouth Bass', rarity: 'Epic', weight: [2.0, 5.0], price: 625, xp: 60, island: 'Terrapin Island', image: IMG.GoldenSmallmouthBass },
  { name: 'Terrapin', rarity: 'Uncommon', weight: [2.0, 8.0], price: 90, xp: 15, island: 'Terrapin Island', image: IMG.Terrapin },
  { name: 'Sea Turtle', rarity: 'Rare', weight: [20, 80], price: 400, xp: 40, island: 'Terrapin Island', image: IMG.SeaTurtle },
  { name: 'Giant Tortoise', rarity: 'Legendary', weight: [100, 300], price: 1600, xp: 130, island: 'Terrapin Island', image: IMG.GiantTortoise },

  // The Depths
  { name: 'Deep-sea Dragonfish', rarity: 'Common', weight: [1.0, 4.0], price: 31, xp: 5, island: 'The Depths', image: IMG.DeepSeaDragonfish },
  { name: 'Deep-sea Hatchetfish', rarity: 'Common', weight: [1.0, 3.0], price: 29, xp: 5, island: 'The Depths', image: IMG.DeepSeaHatchetfish },
  { name: 'Depth Octopus', rarity: 'Uncommon', weight: [3.0, 8.0], price: 155, xp: 12, island: 'The Depths', image: IMG.DepthOctopus },
  { name: 'Frilled Shark', rarity: 'Uncommon', weight: [4.0, 10.0], price: 155, xp: 13, island: 'The Depths', image: IMG.FrilledShark },
  { name: 'Luminescent Minnow', rarity: 'Rare', weight: [0.2, 0.8], price: 131, xp: 25, island: 'The Depths', image: IMG.LuminescentMinnow },
  { name: 'Three-eyed Fish', rarity: 'Rare', weight: [2.0, 6.0], price: 143, xp: 26, island: 'The Depths', image: IMG.ThreeEyedFish },
  { name: 'Goblin Shark', rarity: 'Epic', weight: [20, 45], price: 244, xp: 60, island: 'The Depths', image: IMG.GoblinShark },
  { name: 'Lanternfish', rarity: 'Common', weight: [0.5, 2.0], price: 40, xp: 6, island: 'The Depths', image: IMG.Lanternfish },
  { name: 'Gulper Eel', rarity: 'Rare', weight: [2.0, 10.0], price: 300, xp: 35, island: 'The Depths', image: IMG.GulperEel },
  { name: 'Anglerfish', rarity: 'Epic', weight: [5.0, 20.0], price: 600, xp: 80, island: 'The Depths', image: IMG.Anglerfish },
  { name: 'Abyssal Leviathan', rarity: 'Mythic', weight: [500, 1500], price: 4000, xp: 350, island: 'The Depths', image: IMG.AbyssalLeviathan },
  { name: 'Ancient Sea Serpent', rarity: 'Exotic', weight: [5000, 15000], price: 95000, xp: 5000, island: 'The Depths', image: IMG.AncientSeaSerpent },

  // Desolate Deep
  { name: 'Horseshoe Crab', rarity: 'Common', weight: [4.0, 9.0], price: 39, xp: 5, island: 'Desolate Deep', image: IMG.HorseshoeCrab },
  { name: 'Slate Tuna', rarity: 'Common', weight: [30, 60], price: 44, xp: 6, island: 'Desolate Deep', image: IMG.SlateTuna },
  { name: 'Phantom Ray', rarity: 'Uncommon', weight: [3.0, 7.0], price: 95, xp: 12, island: 'Desolate Deep', image: IMG.PhantomRay },
  { name: 'Cockatoo Squid', rarity: 'Uncommon', weight: [0.8, 2.0], price: 140, xp: 13, island: 'Desolate Deep', image: IMG.CockatooSquid },
  { name: 'Banditfish', rarity: 'Rare', weight: [10, 25], price: 308, xp: 25, island: 'Desolate Deep', image: IMG.Banditfish },
  { name: 'Midnight Axolotl', rarity: 'Rare', weight: [1.0, 3.0], price: 1309, xp: 28, island: 'Desolate Deep', image: IMG.MidnightAxolotl },
  { name: 'Barbed Shark', rarity: 'Epic', weight: [500, 1200], price: 1801, xp: 60, island: 'Desolate Deep', image: IMG.BarbedShark },
  { name: 'Shadow Shark', rarity: 'Legendary', weight: [200, 600], price: 2500, xp: 150, island: 'Desolate Deep', image: IMG.ShadowShark },
  { name: 'Void Fish', rarity: 'Mythic', weight: [10, 40], price: 5000, xp: 400, island: 'Desolate Deep', image: IMG.VoidFish },
  { name: 'Elder Kraken', rarity: 'Secret', weight: [2000, 5000], price: 40000, xp: 2500, island: 'Desolate Deep', image: IMG.ElderKraken },
  { name: 'Abyssal Emperor', rarity: 'Exotic', weight: [4000, 12000], price: 98000, xp: 5200, island: 'Desolate Deep', image: IMG.AbyssalEmperor },

  // Keepers Altar
  { name: 'Pale Tang', rarity: 'Uncommon', weight: [0.5, 1.5], price: 67, xp: 12, island: 'Keepers Altar', image: IMG.PaleTang },
  { name: 'Bluefish', rarity: 'Uncommon', weight: [0.3, 0.8], price: 37, xp: 13, island: 'Keepers Altar', image: IMG.Bluefish },
  { name: 'Keepers Guardian', rarity: 'Rare', weight: [20, 40], price: 180, xp: 25, island: 'Keepers Altar', image: IMG.KeepersGuardian },
  { name: 'Lapisjack', rarity: 'Rare', weight: [20, 40], price: 90, xp: 26, island: 'Keepers Altar', image: IMG.Lapisjack },
  { name: 'Umbral Shark', rarity: 'Epic', weight: [100, 200], price: 900, xp: 60, island: 'Keepers Altar', image: IMG.UmbralShark },
  { name: 'Keeper Fish', rarity: 'Legendary', weight: [1.0, 3.0], price: 2000, xp: 140, island: 'Keepers Altar', image: IMG.KeeperFish },
  { name: 'Sacred Koi', rarity: 'Divine', weight: [0.5, 2.0], price: 8000, xp: 700, island: 'Keepers Altar', image: IMG.SacredKoi },
  { name: 'Seraph of the Sea', rarity: 'Divine', weight: [100, 300], price: 15000, xp: 1000, island: 'Keepers Altar', image: IMG.SeraphOfTheSea },
  { name: 'Aether Fish', rarity: 'Secret', weight: [50, 150], price: 60000, xp: 3000, island: 'Keepers Altar', image: IMG.AetherFish },
  { name: 'Sunken King', rarity: 'Exotic', weight: [300, 1200], price: 110000, xp: 5500, island: 'Keepers Altar', image: IMG.SunkenKing },

  // Atlantis
  { name: 'Aqua Scribe', rarity: 'Common', weight: [2, 5], price: 45, xp: 5, island: 'Atlantis', image: IMG.AquaScribe },
  { name: 'Atlantean Anchovy', rarity: 'Common', weight: [0.2, 0.6], price: 38, xp: 5, island: 'Atlantis', image: IMG.AtlanteanAnchovy },
  { name: "Poseidon's Perch", rarity: 'Common', weight: [1, 3], price: 42, xp: 5, island: 'Atlantis', image: IMG.PoseidonsPerch },
  { name: "Neptune's Nibbler", rarity: 'Common', weight: [0.5, 1.5], price: 40, xp: 5, island: 'Atlantis', image: IMG.NeptunesNibbler },
  { name: 'Static Ray', rarity: 'Uncommon', weight: [3, 8], price: 90, xp: 12, island: 'Atlantis', image: IMG.StaticRay },
  { name: 'Temple Drifter', rarity: 'Uncommon', weight: [2, 6], price: 95, xp: 12, island: 'Atlantis', image: IMG.TempleDrifter },
  { name: 'Titan Tuna', rarity: 'Uncommon', weight: [50, 150], price: 160, xp: 15, island: 'Atlantis', image: IMG.TitanTuna },
  { name: 'Marble Maiden', rarity: 'Uncommon', weight: [4, 10], price: 110, xp: 13, island: 'Atlantis', image: IMG.MarbleMaiden },
  { name: 'Giant Manta', rarity: 'Rare', weight: [50, 120], price: 420, xp: 32, island: 'Atlantis', image: IMG.GiantManta },
  { name: 'Leviathan Bass', rarity: 'Rare', weight: [8, 20], price: 300, xp: 32, island: 'Atlantis', image: IMG.LeviathanBass },
  { name: 'Storm Eel', rarity: 'Rare', weight: [5, 15], price: 320, xp: 32, island: 'Atlantis', image: IMG.StormEel },
  { name: 'Thunder Bass', rarity: 'Rare', weight: [4, 12], price: 300, xp: 32, island: 'Atlantis', image: IMG.ThunderBass },
  { name: 'Lightning Pike', rarity: 'Rare', weight: [6, 18], price: 280, xp: 30, island: 'Atlantis', image: IMG.LightningPike },
  { name: 'Deep One', rarity: 'Rare', weight: [10, 30], price: 660, xp: 35, island: 'Atlantis', image: IMG.DeepOne },
  { name: 'Eldritch Horror', rarity: 'Rare', weight: [8, 25], price: 885, xp: 38, island: 'Atlantis', image: IMG.EldritchHorror },
  { name: "Triton's Herald", rarity: 'Rare', weight: [10, 25], price: 350, xp: 32, island: 'Atlantis', image: IMG.TritonsHerald },
  { name: 'Stormcloud Angelfish', rarity: 'Rare', weight: [1.5, 4], price: 420, xp: 34, island: 'Atlantis', image: IMG.StormcloudAngelfish },
  { name: 'Deep Emperor', rarity: 'Legendary', weight: [250, 1050], price: 2250, xp: 250, island: 'Atlantis', image: IMG.DeepEmperor },
  { name: "Kraken's Herald", rarity: 'Legendary', weight: [188, 1000], price: 2244, xp: 250, island: 'Atlantis', image: IMG.KrakensHerald },
  { name: 'Abyssal King', rarity: 'Legendary', weight: [209, 1938], price: 2500, xp: 280, island: 'Atlantis', image: IMG.AbyssalKing },
  { name: 'Deep Behemoth', rarity: 'Legendary', weight: [300, 600], price: 2001, xp: 260, island: 'Atlantis', image: IMG.DeepBehemoth },
  { name: 'Thunder Serpent', rarity: 'Legendary', weight: [200, 600], price: 2500, xp: 280, island: 'Atlantis', image: IMG.ThunderSerpent },
  { name: 'Abyssal Devourer', rarity: 'Mythic', weight: [100, 300], price: 3500, xp: 450, island: 'Atlantis', image: IMG.AbyssalDevourer },
  { name: 'Abyssal Goliath', rarity: 'Mythic', weight: [300, 800], price: 4655, xp: 500, island: 'Atlantis', image: IMG.AbyssalGoliath },
  { name: 'Celestial Koi', rarity: 'Mythic', weight: [50, 150], price: 6000, xp: 550, island: 'Atlantis', image: IMG.CelestialKoi },
  { name: 'Void Emperor', rarity: 'Mythic', weight: [150, 400], price: 4610, xp: 500, island: 'Atlantis', image: IMG.VoidEmperor },
  { name: 'King Jellyfish', rarity: 'Mythic', weight: [100, 300], price: 4000, xp: 480, island: 'Atlantis', image: IMG.KingJellyfish },
  { name: 'Ancient Kraken', rarity: 'Secret', weight: [1000, 3000], price: 23958, xp: 2500, island: 'Atlantis', image: IMG.AncientKraken },
  { name: 'The Kraken', rarity: 'Secret', weight: [1500, 5000], price: 37500, xp: 3000, island: 'Atlantis', image: IMG.Kraken },
  { name: 'Ethereal Kraken', rarity: 'Exotic', weight: [3000, 9000], price: 85000, xp: 4200, island: 'Atlantis', image: IMG.EtherealKraken },

  // Nevermoor (Northern Expedition / Frozen Furnace)
  { name: 'Brown Trout', rarity: 'Common', weight: [1, 4], price: 49, xp: 5, island: 'Nevermoor', image: IMG.BrownTrout },
  { name: 'Brook Trout', rarity: 'Common', weight: [0.7, 2.5], price: 70, xp: 5, island: 'Nevermoor', image: IMG.BrookTrout },
  { name: 'Crappie', rarity: 'Common', weight: [0.5, 2.0], price: 15, xp: 5, island: 'Nevermoor', image: IMG.Crappie },
  { name: 'Channel Catfish', rarity: 'Uncommon', weight: [2, 6], price: 36, xp: 12, island: 'Nevermoor', image: IMG.ChannelCatfish },
  { name: 'Icebreaker Haddock', rarity: 'Uncommon', weight: [3, 8], price: 261, xp: 14, island: 'Nevermoor', image: IMG.IcebreakerHaddock },
  { name: 'Aurora Trout', rarity: 'Rare', weight: [2, 6], price: 240, xp: 30, island: 'Nevermoor', image: IMG.AuroraTrout },
  { name: 'Frostjaw Cod', rarity: 'Rare', weight: [5, 15], price: 1395, xp: 40, island: 'Nevermoor', image: IMG.FrostjawCod },
  { name: 'Borealis Snapper', rarity: 'Legendary', weight: [10, 25], price: 1438, xp: 150, island: 'Nevermoor', image: IMG.BorealisSnapper },
  { name: 'Frozen Walnut', rarity: 'Epic', weight: [1, 3], price: 600, xp: 80, island: 'Nevermoor', image: IMG.FrozenWalnut },
  { name: 'Glass Diamond', rarity: 'Epic', weight: [1, 3], price: 1125, xp: 90, island: 'Nevermoor', image: IMG.GlassDiamond },
  { name: 'Icebeard Shark', rarity: 'Mythic', weight: [300, 700], price: 2543, xp: 400, island: 'Nevermoor', image: IMG.IcebeardShark },
  { name: 'Furred Salmon', rarity: 'Divine', weight: [2, 6], price: 10000, xp: 1500, island: 'Nevermoor', image: IMG.FurredSalmon },
  { name: 'Nevermoor Chunk', rarity: 'Divine', weight: [0.1, 1.0], price: 32000, xp: 3200, island: 'Nevermoor', image: IMG.NevermoorChunk },
  { name: 'Permafrost Hydra', rarity: 'Secret', weight: [100000, 300000], price: 51064, xp: 5000, island: 'Nevermoor', image: IMG.PermafrostHydra },
  { name: 'Aurora Colossus', rarity: 'Exotic', weight: [150000, 400000], price: 120000, xp: 6000, island: 'Nevermoor', image: IMG.AuroraColossus },

  // ── Ocean (available while traveling between islands)
  { name: 'Cod', rarity: 'Common', weight: [2.0, 8.0], price: 60, xp: 12, island: 'Ocean', image: IMG.Cod },
  { name: 'Haddock', rarity: 'Common', weight: [1.5, 6.0], price: 70, xp: 14, island: 'Ocean', image: IMG.Haddock },
  { name: 'Amberjack', rarity: 'Uncommon', weight: [5.0, 20.0], price: 140, xp: 28, island: 'Ocean', image: IMG.Amberjack },
  { name: 'Halibut', rarity: 'Uncommon', weight: [10.0, 60.0], price: 180, xp: 32, island: 'Ocean', image: IMG.Halibut },
  { name: 'Sailfish', rarity: 'Rare', weight: [30, 120], price: 420, xp: 65, island: 'Ocean', image: IMG.Sailfish },
  { name: 'Flying Fish', rarity: 'Rare', weight: [1.0, 5.0], price: 380, xp: 60, island: 'Ocean', image: IMG.FlyingFish },
  { name: 'Swordfish', rarity: 'Epic', weight: [50, 200], price: 900, xp: 120, island: 'Ocean', image: IMG.Swordfish },
  { name: 'Bluefin Tuna', rarity: 'Epic', weight: [80, 300], price: 1100, xp: 140, island: 'Ocean', image: IMG.BluefinTuna },
  { name: 'Dolphin', rarity: 'Legendary', weight: [100, 400], price: 2200, xp: 260, island: 'Ocean', image: IMG.Dolphin },
  { name: 'Sawfish', rarity: 'Legendary', weight: [150, 600], price: 2600, xp: 300, island: 'Ocean', image: IMG.Sawfish },
  { name: 'Oarfish', rarity: 'Mythic', weight: [200, 900], price: 6500, xp: 650, island: 'Ocean', image: IMG.Oarfish },
  { name: 'Colossal Squid', rarity: 'Secret', weight: [2000, 8000], price: 22000, xp: 2500, island: 'Ocean', image: IMG.ColossalSquid },
  { name: 'Phantom Megalodon', rarity: 'Exotic', weight: [50000, 180000], price: 75000, xp: 3800, island: 'Ocean', image: IMG.PhantomMegalodon },

  // ── Fischmas Winter Event (event-only fish, catchable anywhere while the event is active)
  { name: 'Mistletoe Minnow', rarity: 'Common', weight: [0.2, 0.8], price: 120, xp: 15, island: 'Fischmas Village', event: true, image: IMG.MistletoeMinnow },
  { name: 'Frozen Pike', rarity: 'Uncommon', weight: [1.5, 4.0], price: 260, xp: 25, island: 'Fischmas Village', event: true, image: IMG.FrozenPike },
  { name: 'Candy Cane Carp', rarity: 'Uncommon', weight: [2.0, 6.0], price: 300, xp: 25, island: 'Fischmas Village', event: true, image: IMG.CandyCaneCarp },
  { name: 'Snowfish', rarity: 'Rare', weight: [3.0, 8.0], price: 520, xp: 45, island: 'Fischmas Village', event: true, image: IMG.Snowfish },
  { name: 'Ornament Fish', rarity: 'Rare', weight: [1.0, 3.0], price: 650, xp: 50, island: 'Fischmas Village', event: true, image: IMG.OrnamentFish },
  { name: 'Mistletoe Mullet', rarity: 'Rare', weight: [4.0, 10.0], price: 700, xp: 55, island: 'Fischmas Village', event: true, image: IMG.MistletoeMullet },
  { name: 'Santa Pufferfish', rarity: 'Epic', weight: [2.0, 5.0], price: 1200, xp: 110, island: 'Fischmas Village', event: true, image: IMG.SantaPufferfish },
  { name: 'Santa Salmon', rarity: 'Legendary', weight: [15, 40], price: 1800, xp: 160, island: 'Fischmas Village', event: true, image: IMG.SantaSalmon },
  { name: 'Olmdeer', rarity: 'Legendary', weight: [30, 80], price: 2400, xp: 200, island: 'Fischmas Village', event: true, image: IMG.Olmdeer },

  // New islands
  { name: 'Lily Minnow', rarity: 'Common', weight: [0.2, 0.8], price: 45, xp: 7, island: 'Verdant Shoals', image: IMG.LilyMinnow },
  { name: 'Moss Carp', rarity: 'Common', weight: [1.5, 5], price: 60, xp: 9, island: 'Verdant Shoals', image: IMG.MossCarp },
  { name: 'Reed Perch', rarity: 'Uncommon', weight: [1, 3], price: 120, xp: 15, island: 'Verdant Shoals', image: IMG.ReedPerch },
  { name: 'Flowerhorn', rarity: 'Uncommon', weight: [2, 6], price: 160, xp: 18, island: 'Verdant Shoals', image: IMG.Flowerhorn },
  { name: 'Jade Guppy', rarity: 'Rare', weight: [0.3, 1.2], price: 320, xp: 35, island: 'Verdant Shoals', image: IMG.JadeGuppy },
  { name: 'Verdant Koi', rarity: 'Rare', weight: [4, 10], price: 450, xp: 45, island: 'Verdant Shoals', image: IMG.VerdantKoi },
  { name: 'Lotus Catfish', rarity: 'Epic', weight: [8, 20], price: 900, xp: 90, island: 'Verdant Shoals', image: IMG.LotusCatfish },
  { name: 'Thorn Pike', rarity: 'Epic', weight: [6, 18], price: 1100, xp: 100, island: 'Verdant Shoals', image: IMG.ThornPike },
  { name: 'Grove Leviathan', rarity: 'Legendary', weight: [40, 120], price: 4500, xp: 280, island: 'Verdant Shoals', image: IMG.GroveLeviathan },
  { name: 'Ancient Lilyfang', rarity: 'Mythic', weight: [120, 350], price: 12000, xp: 700, island: 'Verdant Shoals', image: IMG.AncientLilyfang },
  { name: 'Spirit Bloomfish', rarity: 'Exotic', weight: [300, 900], price: 55000, xp: 2200, island: 'Verdant Shoals', image: IMG.SpiritBloomfish },
  { name: 'Nature Colossus', rarity: 'Secret', weight: [800, 2500], price: 70000, xp: 3200, island: 'Verdant Shoals', image: IMG.NatureColossus },
  { name: 'Reef Minnow', rarity: 'Common', weight: [0.2, 0.7], price: 70, xp: 10, island: 'Grand Reef', image: IMG.ReefMinnow },
  { name: 'Coral Anchovy', rarity: 'Common', weight: [0.1, 0.4], price: 75, xp: 10, island: 'Grand Reef', image: IMG.CoralAnchovy },
  { name: 'Clown Tang', rarity: 'Uncommon', weight: [0.5, 2], price: 180, xp: 20, island: 'Grand Reef', image: IMG.ClownTang },
  { name: 'Parrot Pike', rarity: 'Uncommon', weight: [2, 6], price: 220, xp: 24, island: 'Grand Reef', image: IMG.ParrotPike },
  { name: 'Blue Reef Trout', rarity: 'Rare', weight: [3, 8], price: 500, xp: 50, island: 'Grand Reef', image: IMG.BlueReefTrout },
  { name: 'Shellback Salmon', rarity: 'Rare', weight: [5, 14], price: 620, xp: 60, island: 'Grand Reef', image: IMG.ShellbackSalmon },
  { name: 'Coral Crusher', rarity: 'Epic', weight: [20, 60], price: 1600, xp: 130, island: 'Grand Reef', image: IMG.CoralCrusher },
  { name: 'Prism Ray', rarity: 'Epic', weight: [15, 45], price: 1800, xp: 150, island: 'Grand Reef', image: IMG.PrismRay },
  { name: 'Reef Titan', rarity: 'Legendary', weight: [120, 300], price: 7000, xp: 420, island: 'Grand Reef', image: IMG.ReefTitan },
  { name: 'Abyssal Reefback', rarity: 'Mythic', weight: [400, 1200], price: 20000, xp: 1200, island: 'Grand Reef', image: IMG.AbyssalReefback },
  { name: 'Celestial Reef Dragon', rarity: 'Exotic', weight: [1500, 5000], price: 85000, xp: 3800, island: 'Grand Reef', image: IMG.CelestialReefDragon },
  { name: 'Leviathan of the Reef', rarity: 'Secret', weight: [3000, 9000], price: 95000, xp: 4500, island: 'Grand Reef', image: IMG.LeviathanoftheReef },
  { name: 'Ash Minnow', rarity: 'Common', weight: [0.2, 0.9], price: 120, xp: 14, island: 'Volcanic Vents', image: IMG.AshMinnow },
  { name: 'Cinder Carp', rarity: 'Common', weight: [2, 6], price: 150, xp: 16, island: 'Volcanic Vents', image: IMG.CinderCarp },
  { name: 'Smoke Guppy', rarity: 'Uncommon', weight: [0.4, 1.5], price: 320, xp: 28, island: 'Volcanic Vents', image: IMG.SmokeGuppy },
  { name: 'Lava Anchovy', rarity: 'Uncommon', weight: [0.2, 0.8], price: 360, xp: 30, island: 'Volcanic Vents', image: IMG.LavaAnchovy },
  { name: 'Ember Trout', rarity: 'Rare', weight: [4, 12], price: 900, xp: 70, island: 'Volcanic Vents', image: IMG.EmberTrout },
  { name: 'Basalt Snapper', rarity: 'Rare', weight: [8, 25], price: 1100, xp: 85, island: 'Volcanic Vents', image: IMG.BasaltSnapper },
  { name: 'Magma Eel', rarity: 'Epic', weight: [20, 70], price: 2600, xp: 180, island: 'Volcanic Vents', image: IMG.MagmaEel },
  { name: 'Obsidian Pike', rarity: 'Epic', weight: [30, 90], price: 3200, xp: 210, island: 'Volcanic Vents', image: IMG.ObsidianPike },
  { name: 'Inferno Shark', rarity: 'Legendary', weight: [200, 600], price: 12000, xp: 800, island: 'Volcanic Vents', image: IMG.InfernoShark },
  { name: 'Volcano Serpent', rarity: 'Mythic', weight: [800, 2500], price: 35000, xp: 1800, island: 'Volcanic Vents', image: IMG.VolcanoSerpent },
  { name: 'Hellfire Leviathan', rarity: 'Exotic', weight: [3000, 9000], price: 110000, xp: 5000, island: 'Volcanic Vents', image: IMG.HellfireLeviathan },
  { name: 'Core Wyrm', rarity: 'Secret', weight: [5000, 15000], price: 130000, xp: 6500, island: 'Volcanic Vents', image: IMG.CoreWyrm },
  { name: 'Ink Minnow', rarity: 'Common', weight: [0.1, 0.5], price: 150, xp: 16, island: 'The Archives', image: IMG.InkMinnow },
  { name: 'Paper Carp', rarity: 'Common', weight: [1, 4], price: 180, xp: 18, island: 'The Archives', image: IMG.PaperCarp },
  { name: 'Scrollfish', rarity: 'Uncommon', weight: [1, 3], price: 420, xp: 35, island: 'The Archives', image: IMG.Scrollfish },
  { name: 'Quill Anchovy', rarity: 'Uncommon', weight: [0.2, 0.7], price: 460, xp: 38, island: 'The Archives', image: IMG.QuillAnchovy },
  { name: 'Rune Trout', rarity: 'Rare', weight: [4, 12], price: 1200, xp: 90, island: 'The Archives', image: IMG.RuneTrout },
  { name: 'Glyph Salmon', rarity: 'Rare', weight: [6, 16], price: 1400, xp: 100, island: 'The Archives', image: IMG.GlyphSalmon },
  { name: 'Tome Eel', rarity: 'Epic', weight: [25, 80], price: 3600, xp: 240, island: 'The Archives', image: IMG.TomeEel },
  { name: 'Scribe Pike', rarity: 'Epic', weight: [30, 90], price: 4200, xp: 260, island: 'The Archives', image: IMG.ScribePike },
  { name: 'Guardian Sturgeon', rarity: 'Legendary', weight: [200, 700], price: 15000, xp: 1000, island: 'The Archives', image: IMG.GuardianSturgeon },
  { name: 'Ancient Tomefish', rarity: 'Mythic', weight: [800, 2200], price: 42000, xp: 2200, island: 'The Archives', image: IMG.AncientTomefish },
  { name: 'Relic Seraph Fish', rarity: 'Exotic', weight: [2500, 8000], price: 125000, xp: 5800, island: 'The Archives', image: IMG.RelicSeraphFish },
  { name: 'Archivist Kraken', rarity: 'Secret', weight: [6000, 18000], price: 150000, xp: 7000, island: 'The Archives', image: IMG.ArchivistKraken },
];

// ─── Удочки ─────────────────────────────────────────────────────────────────
const RODS = {
  'Basic Rod':      { name: 'Basic Rod', price: 0, lure: 10, luck: 10, progress: 1.0, weight: 100, xpMult: 1.0, image: IMG.BasicRod, desc: 'Starter rod.' },
  'Flimsy Rod':     { name: 'Flimsy Rod', price: 50, lure: 15, luck: 15, progress: 1.01, weight: 150, xpMult: 1.0, image: IMG.FlimsyRod, desc: 'Weak rod.' },
  'Carbon Rod':     { name: 'Carbon Rod', price: 300, lure: 25, luck: 20, progress: 1.05, weight: 300, xpMult: 1.05, image: IMG.CarbonRod, desc: 'Lightweight.' },
  'Lucky Rod':      { name: 'Lucky Rod', price: 800, lure: 20, luck: 40, progress: 1.067, weight: 400, xpMult: 1.1, image: IMG.LuckyRod, desc: 'Better luck.' },
  'Fast Rod':       { name: 'Fast Rod', price: 1200, lure: 45, luck: 25, progress: 1.135, weight: 500, xpMult: 1.1, image: IMG.FastRod, desc: 'Fast lure.' },
  'Fortune Rod':    { name: 'Fortune Rod', price: 2500, lure: 30, luck: 55, progress: 1.066, weight: 800, xpMult: 1.15, image: IMG.FortuneRod, desc: 'Good luck.' },
  'Steady Rod':     { name: 'Steady Rod',     price: 15000,  lure: 30,  luck: 35, progress: 1.05,  weight: 5000,  xpMult: 1.15, image: IMG.SteadyRod,     desc: 'Roslit Bay rod. Low lure, good resilience.' },
  'Rapid Rod':      { name: 'Rapid Rod',      price: 12000,  lure: 89,  luck: 49, progress: 1.1,  weight: 800,   xpMult: 1.1,  image: IMG.RapidRod,      desc: 'Roslit Bay rod. High lure speed.' },
  'Aurora Rod':     { name: 'Aurora Rod',     price: 70000,  lure: 45,  luck: 60, progress: 1.151,  weight: 6000,  xpMult: 1.35, image: IMG.AuroraRod,     desc: 'Vertigo rod.' },
  'Arctic Rod':     { name: 'Arctic Rod',     price: 25000,  lure: 25,  luck: 45, progress: 1.421,  weight: 7500,  xpMult: 1.2,  image: IMG.ArcticRod,     desc: 'Northern Summit rod.' },
  'Boreal Rod':     { name: 'Boreal Rod',     price: 42000,  lure: 60,  luck: 50, progress: 1.2,  weight: 14000, xpMult: 1.3,  image: IMG.BorealRod,     desc: 'Boreal Pines rod.' },
  'Rod Of The Depths': { name: 'Rod Of The Depths', price: 750000, lure: 65, luck: 130, progress: 1.6, weight: 30000, xpMult: 1.8, image: IMG.RodOfTheDepths, desc: 'The Depths rod.' },
  'Magma Rod':      { name: 'Magma Rod', price: 0, lure: 45, luck: 55, weight: 1200, progress: 1.167, xpMult: 1.2, image: IMG.MagmaRod, desc: 'Quest reward (Roslit Bay).' },
  'Fungal Rod':     { name: 'Fungal Rod', price: 0, lure: 10, luck: 45, progress: 1.3, weight: 200, xpMult: 1.1, image: IMG.FungalRod, desc: 'Quest reward (Mushgrove).' },
  'Stone Rod':      { name: 'Stone Rod', price: 3000, lure: 67, luck: 10, progress: 1.5, weight: 900, xpMult: 1.1, image: IMG.StoneRod, desc: 'Ancient Isle rod.' },
  'Magnet Rod':     { name: 'Magnet Rod', price: 15000, lure: 79, luck: 0, progress: 1.7, weight: 10000, xpMult: 1.0, image: IMG.MagnetRod, desc: 'High crate chance.' },
  'Precision Rod':  { name: 'Precision Rod', price: 4500, lure: 40, luck: 50, progress: 1.4, weight: 1500, xpMult: 1.2, image: IMG.PrecisionRod, desc: 'Balanced.' },
  'Reinforced Rod': { name: 'Reinforced Rod', price: 8000, lure: 35, luck: 45, progress: 1.3, weight: 3000, xpMult: 1.2, image: IMG.ReinforcedRod, desc: 'Heavy fish.' },
  'Sunken Rod':     { name: 'Sunken Rod', price: 20000, lure: 50, luck: 85, progress: 1.42, weight: 8000, xpMult: 1.3, image: IMG.SunkenRod, desc: 'Depths rod.' },
  'Trident Rod':    { name: 'Trident Rod', price: 75000, lure: 60, luck: 120, progress: 1.9, weight: 15000, xpMult: 1.5, image: IMG.TridentRod, desc: 'Atlantean.' },
  'Summit Rod':     { name: 'Summit Rod', price: 150000, lure: 70, luck: 150, progress: 2.0, weight: 30000, xpMult: 1.6, image: IMG.SummitRod, desc: 'High-altitude.' },
  'Volcanic Rod':   { name: 'Volcanic Rod', price: 300000, lure: 80, luck: 180, progress: 1.68, weight: 60000, xpMult: 1.8, image: IMG.VolcanicRod, desc: 'Forged in fire.' },
  'Kraken Rod':     { name: 'Kraken Rod', price: 750000, lure: 90, luck: 220, progress: 2.1, weight: 100000, xpMult: 2.0, image: IMG.KrakenRod, desc: 'Double fish.' },
  'Seraphic Rod':   { name: 'Seraphic Rod', price: 2000000, lure: 100, luck: 300, progress: 2.2, weight: 250000, xpMult: 2.5, image: IMG.SeraphicRod, desc: 'Divine.' },
  'Castbound Rod':   { name: 'Castbound Rod', price: 10000000, lure: 100, luck: 390, progress: 2.5, weight: 99999999999, xpMult: 4, image: IMG.CastboundRod, desc: 'Best rod for farming.' },
  'Nates Blade':     { name: 'Nates Blade', price: 200000000, lure: 119, luck: 244, progress: 1.5, weight: 999999999, xpMult: 2.2, image: IMG.NatesBlade, desc: 'Quest reward (Sunstone Island — Nate\'s questline). +50% progress speed, +100% weight, Lumpy/Rockstar/Bubblegum mutations.' },
  'Tempest Rod':     { name: 'Tempest Rod', price: 100000, lure: 90, luck: 120, progress: 1.4, weight: 120000, xpMult: 1.8, image: IMG.TempestRod, desc: 'Quest reward (Atlantis — Sunken Trial). Storm-forged rod with +30% progress speed.' },
  'Poseidon Rod':    { name: 'Poseidon Rod', price: 450000, lure: 75, luck: 165, progress: 1.7, weight: 999999999, xpMult: 2.0, image: IMG.PoseidonRod, desc: 'Quest reward (Atlantis — Poseidon\'s Trial). Blessed by the God of the Sea.' },
  'Zeus Rod':        { name: 'Zeus Rod', price: 850000, lure: 70, luck: 90, progress: 1.6, weight: 65000, xpMult: 1.8, image: IMG.ZeusRod, desc: 'Quest reward (Atlantis — Zeus Trial). Summons thunderstorms that boost lure and rare catches.' },
  'Rod of Nevermoor': { name: 'Rod of Nevermoor', price: 3000000, lure: 120, luck: 280, progress: 1.9, weight: 12232008, xpMult: 2.5, image: IMG.RodOfNevermoor, desc: 'Quest reward (Nevermoor — Yorick\'s trials). Crafted for $3,000,000 in Fisch.' },

  // ── Fischmas Winter Event rods (obtained from event NPC quests, never sold in the shop)
  'Candy Cane Rod':    { name: 'Candy Cane Rod', price: 0, lure: 15, luck: 35, progress: 1.15, weight: 250, xpMult: 1.1, image: IMG.CandyCaneRod, desc: 'Fischmas reward (Tom Elf — Fischmas Countdown). 10% chance for the Festive mutation (2.4×).', eventMutation: 'Festive', eventMutationChance: 0.10 },
  'Antler Rod':        { name: 'Antler Rod', price: 0, lure: 30, luck: 55, progress: 1.25, weight: 400, xpMult: 1.2, image: IMG.AntlerRod, desc: 'Fischmas reward (Station Elf — Some Assembly Required). 25% chance for the Jolly mutation (2.2×).', eventMutation: 'Jolly', eventMutationChance: 0.25 },
  'Gingerbread Rod':   { name: 'Gingerbread Rod', price: 0, lure: 55, luck: 75, progress: 1.35, weight: 2000, xpMult: 1.35, image: IMG.GingerbreadRod, desc: 'Fischmas reward (Crumbs McGee — A Small Problem). 25% chance for the Gingerbread mutation (5×).', eventMutation: 'Gingerbread', eventMutationChance: 0.25 },
  'Peppermint Rod':    { name: 'Peppermint Rod', price: 0, lure: 90, luck: 100, progress: 1.5, weight: 10000, xpMult: 1.5, image: IMG.PeppermintRod, desc: 'Fischmas reward (Cinnamon Cindy — Spice Rush). 25% chance for the Peppermint mutation (5×).', eventMutation: 'Peppermint', eventMutationChance: 0.25 },
  'Christmas Tree Rod': { name: 'Christmas Tree Rod', price: 0, lure: 60, luck: 140, progress: 1.6, weight: 999999, xpMult: 1.8, image: IMG.ChristmasTreeRod, desc: 'Fischmas reward (Santa — Trouble at the North Pole). 25% chance for the Merry mutation (5×).', eventMutation: 'Merry', eventMutationChance: 0.25 },
  'North-Star Rod':    { name: 'North-Star Rod', price: 0, lure: 80, luck: 190, progress: 1.75, weight: 2500000, xpMult: 2.0, image: IMG.NorthStarRod, desc: 'Fischmas premium rod from the Peppermint Shop. 20% chance for the Northstar mutation (10×).', eventMutation: 'Northstar', eventMutationChance: 0.20 },

  // New rods
  'Coral Rod':       { name: 'Coral Rod', price: 12000, lure: 35, luck: 55, progress: 1.2, weight: 2500, xpMult: 1.2, image: IMG.CoralRod, desc: 'Grand Reef rod. Balanced starter-mid rod for reef waters.' },
  'Reef Rider Rod':  { name: 'Reef Rider Rod', price: 85000, lure: 55, luck: 95, progress: 1.35, weight: 12000, xpMult: 1.4, image: IMG.ReefRiderRod, desc: 'Grand Reef rod. Fast and lucky in open reefs.' },
  'Verdant Rod':     { name: 'Verdant Rod', price: 9000, lure: 40, luck: 45, progress: 1.15, weight: 1800, xpMult: 1.25, image: IMG.VerdantRod, desc: 'Verdant Shoals rod. Great for nature-rich shallows.' },
  'Vine Rod':        { name: 'Vine Rod', price: 45000, lure: 50, luck: 75, progress: 1.3, weight: 6000, xpMult: 1.35, image: IMG.VineRod, desc: 'Verdant Shoals rod. Tough rod with strong control.' },
  'Vent Rod':        { name: 'Vent Rod', price: 180000, lure: 65, luck: 130, progress: 1.55, weight: 40000, xpMult: 1.7, image: IMG.VentRod, desc: 'Volcanic Vents rod. Built to survive extreme heat.' },
  'Embersteel Rod':  { name: 'Embersteel Rod', price: 600000, lure: 75, luck: 170, progress: 1.8, weight: 90000, xpMult: 1.9, image: IMG.EmbersteelRod, desc: 'Volcanic Vents rod. Forged in lava, catches heavy fire fish.' },
  'Archive Rod':     { name: 'Archive Rod', price: 320000, lure: 70, luck: 160, progress: 1.7, weight: 50000, xpMult: 1.85, image: IMG.ArchiveRod, desc: 'The Archives rod. A precise rod for relic hunters.' },
  'Relic Hunter Rod':{ name: 'Relic Hunter Rod', price: 900000, lure: 85, luck: 210, progress: 1.95, weight: 150000, xpMult: 2.1, image: IMG.RelicHunterRod, desc: 'The Archives rod. Excellent for rare and mystical catches.' },
  'Prism Rod':       { name: 'Prism Rod', price: 1500000, lure: 95, luck: 260, progress: 2.1, weight: 300000, xpMult: 2.3, image: IMG.PrismRod, desc: 'A radiant endgame rod with balanced high stats.' },
  'Tidebreaker Rod': { name: 'Tidebreaker Rod', price: 2500000, lure: 105, luck: 320, progress: 2.25, weight: 500000, xpMult: 2.6, image: IMG.TidebreakerRod, desc: 'A brutal ocean rod made for the strongest sea beasts.' },
};

// ─── Хелперы Shake / Reel ───────────────────────────────────────────────────
function getRodLure(user) {
  const rod = RODS[user.equippedRod] || RODS['Basic Rod'];
  const ench = getRodBuff(user);
  return (rod.lure || 10) * (ench.lure || 1);
}

function getRodProgress(user) {
  const rod = RODS[user.equippedRod] || RODS['Basic Rod'];
  const ench = getRodBuff(user);
  const active = getActiveEffects(user);
  let prog = rod.progress || 1.0;
  prog *= (ench.progress || 1);
  if (active.lure > 0) prog *= 1.1;
  if (active.progress > 0) prog *= 1.25;
  return prog;
}

function getShakeCount(user) {
  const lure = getRodLure(user);
  if (lure >= 100) return 0;
  const maxShake = 5;
  const minShake = 1;
  const count = Math.round(maxShake - (lure / 100) * (maxShake - minShake));
  return Math.max(minShake, Math.min(maxShake, count));
}

function getReelClicksNeeded(user) {
  const progress = getRodProgress(user);
  const baseClicks = 5;
  return Math.max(1, Math.round(baseClicks / progress));
}

// ─── Предметы ───────────────────────────────────────────────────────────────
const ITEMS = [
  { type: 'luck',   name: 'Luck Potion',   uses: 3, value: 150, emoji: '🍀', desc: '+50% luck for 3 min per potion' },
  { type: 'lure',   name: 'Lure Potion',   uses: 3, value: 120, emoji: '⚡', desc: '+30% lure speed for 3 min per potion' },
  { type: 'xp',     name: 'XP Potion',     uses: 3, value: 200, emoji: '✨', desc: '2x XP for 3 min per potion' },
  { type: 'weight', name: 'Weight Charm',  uses: 2, value: 180, emoji: '⚖️', desc: '+20% max weight for 2 min per potion' },
  { type: 'money',  name: 'Money Bag',     uses: 1, value: 500, emoji: '💰', desc: 'Sell fish for +25% for 1 min per potion' },
  { type: 'bait_crate', name: 'Bait Crate', uses: 1, value: 250, emoji: '📦', desc: 'Open to get random bait (1-3 types)' },
];

const ITEM_RARITY = {
  'Luck Potion': 'Uncommon',
  'Lure Potion': 'Common',
  'XP Potion': 'Rare',
  'Weight Charm': 'Rare',
  'Money Bag': 'Epic',
  'Bait Crate': 'Uncommon',
};

// ─── Наживка (Bait) ─────────────────────────────────────────────────────────
function openBaitCrate(user) {
  const pool = Object.values(BAITS);
  const count = 1 + Math.floor(Math.random() * 3); // 1-3
  const got = [];
  for (let i = 0; i < count; i++) {
    // weighted: common baits more likely
    const weights = pool.map(b => b.name === 'Worm Bait' ? 30 : b.name === 'Shrimp Bait' ? 25 : b.name === 'Fish Bait' ? 18 : b.name === 'Ocean Bait' ? 12 : b.name === 'Festive Bait' ? 10 : 5);
    const total = weights.reduce((a,b)=>a+b,0);
    let r = Math.random() * total;
    let pick = pool[0];
    for (let j=0;j<pool.length;j++){ r -= weights[j]; if (r <= 0) { pick = pool[j]; break; } }
    const amount = 1 + Math.floor(Math.random() * 2); // 1-2 each
    if (!user.bait) user.bait = {};
    user.bait[pick.name] = (user.bait[pick.name] || 0) + amount;
    got.push(`${pick.emoji} ${pick.name} x${amount}`);
  }
  return got;
}
const BAITS = {
  'Worm Bait':    { name: 'Worm Bait',    emoji: '🪱', desc: '+15% luck (1 cast)', luck: 15, mutationBonus: 0, festBonus: 0, craft: { anyRarity: 'Common', count: 2, gives: 1 } },
  'Shrimp Bait':  { name: 'Shrimp Bait',  emoji: '🦐', desc: '+25% luck (1 cast)', luck: 25, mutationBonus: 0, festBonus: 0, craft: { anyRarity: 'Uncommon', count: 2, gives: 1 } },
  'Fish Bait':    { name: 'Fish Bait',    emoji: '🐟', desc: '+40% luck (1 cast)', luck: 40, mutationBonus: 0, festBonus: 0, craft: { anyRarity: 'Rare', count: 1, gives: 1 } },
  'Holy Bait':    { name: 'Holy Bait',    emoji: '✨', desc: '+60% luck, +10% festive mutation chance (1 cast)', luck: 60, mutationBonus: 0.10, festBonus: 0, craft: { anyRarity: 'Epic', count: 1, gives: 1 } },
  'Festive Bait': { name: 'Festive Bait', emoji: '🍬', desc: '+35% luck, +15% festive mutation chance (1 cast)', luck: 35, mutationBonus: 0, festBonus: 0.15, craft: { eventFish: true, count: 2, gives: 2 } },
  'Ocean Bait':   { name: 'Ocean Bait',   emoji: '🌊', desc: '+30% luck (extra good in Ocean) (1 cast)', luck: 30, oceanLuck: 30, mutationBonus: 0, festBonus: 0, craft: { oceanFish: true, count: 2, gives: 2 } },
  'Maggot Bait':  { name: 'Maggot Bait',  emoji: '🪰', desc: '+20% luck (1 cast)', luck: 20, mutationBonus: 0, festBonus: 0, craft: { anyRarity: 'Common', count: 3, gives: 2 } },
  'Squid Bait':   { name: 'Squid Bait',   emoji: '🦑', desc: '+45% luck (1 cast)', luck: 45, mutationBonus: 0, festBonus: 0, craft: { anyRarity: 'Uncommon', count: 3, gives: 2 } },
  'Crystal Bait': { name: 'Crystal Bait', emoji: '💎', desc: '+75% luck (1 cast)', luck: 75, mutationBonus: 0, festBonus: 0, craft: { anyRarity: 'Epic', count: 2, gives: 1 } },
  'Legendary Bait': { name: 'Legendary Bait', emoji: '🟠', desc: '+90% luck, +5% mutation bonus (1 cast)', luck: 90, mutationBonus: 0.05, festBonus: 0, craft: { anyRarity: 'Legendary', count: 1, gives: 1 } },
  'Volcanic Bait': { name: 'Volcanic Bait', emoji: '🌋', desc: '+55% luck, better in Volcanic Vents (1 cast)', luck: 55, volcanicLuck: 35, mutationBonus: 0, festBonus: 0, craft: { anyRarity: 'Rare', count: 2, gives: 2 } },
};

function getBait(name) {
  if (!name) return null;
  const raw = String(name).toLowerCase().replace(/[^a-z]/g, '');
  return Object.values(BAITS).find(b => b.name.toLowerCase().replace(/[^a-z]/g, '') === raw)
    || Object.values(BAITS).find(b => b.name.toLowerCase().replace(/[^a-z]/g, '').includes(raw));
}

function consumeBaitForCast(user, island) {
  const name = user.equippedBait;
  if (!name) return { luckAdd: 0, mutationBonus: 0, festBonus: 0, used: null };
  const bait = BAITS[name];
  if (!bait) { user.equippedBait = null; return { luckAdd: 0, mutationBonus: 0, festBonus: 0, used: null }; }
  if (!user.bait) user.bait = {};
  const have = user.bait[name] || 0;
  if (have <= 0) { user.equippedBait = null; return { luckAdd: 0, mutationBonus: 0, festBonus: 0, used: null }; }
  user.bait[name] = have - 1;
  if (user.bait[name] <= 0) delete user.bait[name];
  let luckAdd = bait.luck || 0;
  if (bait.oceanLuck && island === 'Ocean') luckAdd += bait.oceanLuck;
  if (bait.volcanicLuck && island === 'Volcanic Vents') luckAdd += bait.volcanicLuck;
  return { luckAdd, mutationBonus: bait.mutationBonus || 0, festBonus: bait.festBonus || 0, used: name };
}

let itemCounter = 0;

function rollItem() {
  if (Math.random() > 0.30) return null;
  const pool = [];
  for (const it of ITEMS) {
    const w = RARITY_WEIGHT[ITEM_RARITY[it.name] || 'Common'] || 1;
    for (let i = 0; i < w; i++) pool.push(it);
  }
  const base = pool[Math.floor(Math.random() * pool.length)];
  return {
    id: ++itemCounter,
    type: base.type,
    name: base.name,
    emoji: base.emoji,
    desc: base.desc,
    uses: base.uses,
    value: base.value,
    rarity: ITEM_RARITY[base.name] || 'Common',
  };
}

// Универсальное создание предмета по имени (используется в наградах и лавке Мерлина)
function createItemByName(name) {
  if (name === 'Enchant Relic') {
    return {
      id: ++itemCounter, type: 'relic', name: 'Enchant Relic', emoji: '🔮',
      desc: 'Used to enchant or re-enchant a rod', uses: 1, value: 0, rarity: 'Rare',
    };
  }
  const base = ITEMS.find(i => i.name === name);
  if (!base) return null;
  return {
    id: ++itemCounter, type: base.type, name: base.name, emoji: base.emoji,
    desc: base.desc, uses: base.uses, value: base.value, rarity: ITEM_RARITY[base.name] || 'Uncommon',
  };
}

// ─── Enchant Relic ──────────────────────────────────────────────────────────
const ENCHANT_RELIC_CHANCE = 0.01;

function tryDropRelic(user) {
  const rodBuff = getRodBuff(user);
  const chance = ENCHANT_RELIC_CHANCE * (rodBuff.relicChance || 1);
  if (Math.random() < chance) {
    user.items.push({
      id: ++itemCounter,
      type: 'relic',
      name: 'Enchant Relic',
      emoji: '🔮',
      desc: 'Used to enchant or re-enchant a rod',
      uses: 1,
      value: 0,
      rarity: 'Rare',
    });
    user.stats.enchantRelics = (user.stats.enchantRelics || 0) + 1;
    const q7 = user.quests.q7 || { progress: 0, completed: false, claimed: false };
    q7.progress = Math.min(2, (q7.progress || 0) + 1);
    if (q7.progress >= 2) q7.completed = true;
    user.quests.q7 = q7;
    saveData();
    return true;
  }
  return false;
}

// ─── Мутации ────────────────────────────────────────────────────────────────
const MUTATIONS = [
  { name: 'Silver',    mult: 2,  chance: 0.05 },
  { name: 'Shiny',     mult: 2,  chance: 0.03 },
  { name: 'Sparkling', mult: 2,  chance: 0.02 },
  { name: 'Rainbow',   mult: 5,  chance: 0.005 },
  { name: 'Golden',    mult: 3,  chance: 0.01 },
  { name: 'Shadow',    mult: 5,  chance: 0.005 },
  { name: 'Midas',     mult: 25, chance: 0.0001 },
  { name: 'Lunar',     mult: 3.5, chance: 0.008 },
  { name: 'Solar',     mult: 3.5, chance: 0.008 },
  { name: 'Crystal',   mult: 4,   chance: 0.004 },
  { name: 'Radioactive', mult: 6, chance: 0.002 },
  { name: 'Blooming',  mult: 2.8, chance: 0.006 },
  { name: 'Fossilized', mult: 4.5, chance: 0.0025 },
  // enchants
  { name: 'Translucent', mult: 1.3, chance: 0 },
  { name: 'Electric',    mult: 1.45, chance: 0 },
  { name: 'Abyssal',     mult: 3.5, chance: 0 },
  { name: 'Empyrean',    mult: 2.0, chance: 0 },
  { name: 'Venomous',    mult: 2.2, chance: 0 },
  { name: 'Infernal',    mult: 3.8, chance: 0 },
  // ── Fischmas winter event mutations (never rolled by the base roll; applied by event rolls / rods / enchants)
  { name: 'Frozen',      mult: 1.5,  chance: 0, event: true },
  { name: 'Festive',     mult: 2.4,  chance: 0, event: true },
  { name: 'Jolly',       mult: 2.2,  chance: 0, event: true },
  { name: 'Gingerbread', mult: 5,    chance: 0, event: true },
  { name: 'Peppermint',  mult: 5,    chance: 0, event: true },
  { name: 'Merry',       mult: 5,    chance: 0, event: true },
  { name: 'Baubled',     mult: 5,    chance: 0, event: true },
  { name: 'Ribboned',    mult: 5.5,  chance: 0, event: true },
  { name: 'Holly',       mult: 6,    chance: 0, event: true },
  { name: 'Holiday',     mult: 7,    chance: 0, event: true },
  { name: 'Jingle Bell', mult: 8,    chance: 0, event: true },
  { name: 'Northstar',   mult: 10,   chance: 0, event: true },
];

const MUTATION_BY_NAME = Object.fromEntries(MUTATIONS.map(m => [m.name, m]));
const EVENT_MUTATION_POOL = MUTATIONS.filter(m => m.event);
const EVENT_MUTATION_NAMES = EVENT_MUTATION_POOL.map(m => m.name);

function getMutation(name) {
  return MUTATION_BY_NAME[name] || null;
}

function rollEventMutation(poolNames) {
  const pool = Array.isArray(poolNames) && poolNames.length
    ? poolNames.map(getMutation).filter(Boolean)
    : EVENT_MUTATION_POOL;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

function rollMutation(midasBonus = 0) {
  const result = [];
  for (const m of MUTATIONS) {
    if (m.chance <= 0) continue;
    if (Math.random() < m.chance) result.push(m);
  }

  // Дополнительный шанс Midas от энчанта Golden
  if (midasBonus > 0 && Math.random() < midasBonus) {
    const midas = MUTATIONS.find(m => m.name === 'Midas');
    if (midas && !result.some(r => r.name === 'Midas')) {
      result.push(midas);
    }
  }

  return result;
}

// ─── Энчанты удочек ─────────────────────────────────────────────────────────
const ROD_ENCHANTS = {
  Lucky:  { name: 'Lucky',  emoji: '🍀', desc: '+30% luck',            buff: { luck: 1.3 } },
  Swift:  { name: 'Swift',  emoji: '⚡', desc: '+25% lure speed',       buff: { lure: 1.25 } },
  Mystic: { name: 'Mystic', emoji: '🔮', desc: '+20% XP, +10% luck',    buff: { xp: 1.2, luck: 1.1 } },
  Heavy:  { name: 'Heavy',  emoji: '⚖️', desc: '+25% weight',           buff: { weight: 1.25 } },

  Golden: {
  name: 'Golden',
  emoji: '🌟',
  desc: '+50% sell price, +0.1% chance for Midas mutation',
  buff: { money: 1.5, midasChance: 0.001 },
},
  Empyrean: {
    name: 'Empyrean', emoji: '☀️',
    desc: '25% chance to duplicate caught fish with Empyrean, +1.3 progress speed, + 5% Shiny/Sparkling chance',
    buff: { progress: 1.3, duplicateChance: 0.25, shinyChance: 0.05, duplicateMutation: 'Empyrean' },
  },
  Clever: {
    name: 'Clever', emoji: '🧠',
    desc: 'All catches grant ×2.25 EXP',
    buff: { xp: 2.25 },
  },
  Ghastly: {
    name: 'Ghastly', emoji: '👻',
    desc: '100% chance for Translucent (1.3×), 10% chance to duplicate caught fish',
    buff: { forceMutation: 'Translucent', mutationMult: 1.3, duplicateChance: 0.10 },
  },
  Breezed: {
    name: 'Breezed', emoji: '💨',
    desc: '+50% Luck, +20% Lure Speed, +10% Progress Speed (doubled during Windy)',
    buff: { luck: 1.5, lure: 1.2, progress: 1.1, weatherBoost: 'Windy' },
  },
  Storming: {
    name: 'Storming', emoji: '⛈️',
    desc: '+50% Luck, +25% Lure Speed, 25% Electric chance (higher in Rain/Stormy)',
    buff: { luck: 1.5, lure: 1.25, electricChance: 0.25, weatherBoost: 'Rain' },
  },
  Blessed: {
    name: 'Blessed', emoji: '✨',
    desc: '+5% Shiny/Sparkling chance, +5% Lure Speed, +5% Progress Speed',
    buff: { lure: 1.05, progress: 1.05, shinyChance: 0.05 },
  },
  Abyssal: {
    name: 'Abyssal', emoji: '🌊',
    desc: '10% chance to reel fish with Abyssal Mutation (3.5× value), 80% chance 1.3× weight, 20% chance 0.8× weight',
    buff: { abyssalChance: 0.10, weightMult: 1.3 },
  },
  Scavenger: {
    name: 'Scavenger', emoji: '🔍',
    desc: '3× higher chance to catch Enchant Relics, Nukes, Treasure Maps, Threads',
    buff: { relicChance: 3.0 },
  },
  'Sea King': {
    name: 'Sea King', emoji: '👑',
    desc: '+30% Fish Weight',
    buff: { weight: 1.3 },
  },
  Venomous: {
    name: 'Venomous', emoji: '☠️',
    desc: '15% chance to apply Venomous mutation (2.2x value), +10% luck',
    buff: { luck: 1.1, eventMutationChance: 0.15, eventMutations: ['Venomous'] },
  },
  Infernal: {
    name: 'Infernal', emoji: '🔥',
    desc: '10% chance to apply Infernal mutation (3.8x value), +15% progress speed',
    buff: { progress: 1.15, eventMutationChance: 0.10, eventMutations: ['Infernal'] },
  },
  Lunar: {
    name: 'Lunar', emoji: '🌙',
    desc: '+20% luck at night vibes, +10% XP',
    buff: { luck: 1.2, xp: 1.1 },
  },
  Crystalized: {
    name: 'Crystalized', emoji: '💎',
    desc: '+15% lure speed, +15% luck, +5% shiny/sparkling chance',
    buff: { lure: 1.15, luck: 1.15, shinyChance: 0.05 },
  },
  Prosperous: {
    name: 'Prosperous', emoji: '💰',
    desc: '+35% sell price and +10% luck',
    buff: { money: 1.35, luck: 1.1 },
  },
  Precise: {
    name: 'Precise', emoji: '🎯',
    desc: '+20% progress speed and +10% lure speed',
    buff: { progress: 1.2, lure: 1.1 },
  },
};
const ROD_ENCHANT_LIST = Object.values(ROD_ENCHANTS);

// ─── Погода ─────────────────────────────────────────────────────────────────
const WEATHERS = [
  { name: 'Clear',           emoji: '☀️', rarityBoost: 0,  weightBoost: 0,    desc: 'Normal conditions.' },
  { name: 'Foggy',           emoji: '🌫️', rarityBoost: 3,  weightBoost: 0,    desc: 'Slightly better luck.' },
  { name: 'Windy',           emoji: '💨', rarityBoost: 5,  weightBoost: 0.05, desc: 'A bit more weight.' },
  { name: 'Rain',            emoji: '🌧️', rarityBoost: 6,  weightBoost: 0.1,  desc: 'More Rare fish.' },
  { name: 'Stormy',          emoji: '⛈️', rarityBoost: 10,  weightBoost: 0.2,  desc: 'More Epic / Legendary.' },
  { name: 'Eclipse',         emoji: '🌑', rarityBoost: 25,  weightBoost: 0.25, desc: 'Rare fish appear more.' },
  { name: 'Aurora Borealis', emoji: '🌌', rarityBoost: 50,  weightBoost: 0.3,  desc: 'Legendary / Mythic boosted.' },
  { name: 'Rainbow',         emoji: '🌈', rarityBoost: 67, weightBoost: 0.5,  desc: 'Best luck weather.' },
  { name: 'Northstar Borealis', emoji: '🌟', rarityBoost: 80, weightBoost: 0.45, desc: 'Fischmas weather — rare fish are boosted and festive mutations appear far more often.' },
];

// ─── i18n (минимальная поддержка 4 языков) ──────────────────────────────────
const SUPPORTED_LANGS = ['en', 'ru', 'es', 'pt'];
const LANG_NAMES = { en: 'English', ru: 'Русский', es: 'Español', pt: 'Português' };

const I18N = {
  balance: {
    en: (m, p) => `💰 You have **$${m}** • 🍬 **${p}** Peppermints`,
    ru: (m, p) => `💰 У тебя **$${m}** • 🍬 **${p}** Мятных леденцов`,
    es: (m, p) => `💰 Tienes **$${m}** • 🍬 **${p}** Mentas`,
    pt: (m, p) => `💰 Você tem **$${m}** • 🍬 **${p}** Hortelãs`,
  },
  lang_set: {
    en: (name) => `✅ Language set to **${name}**.`,
    ru: (name) => `✅ Язык переключён на **${name}**.`,
    es: (name) => `✅ Idioma cambiado a **${name}**.`,
    pt: (name) => `✅ Idioma alterado para **${name}**.`,
  },
  lang_info: {
    en: (cur, list) => `🌐 Current language: **${cur}**\nAvailable: ${list}\nUse \`!lang <code>\` (e.g. \`!lang ru\`).`,
    ru: (cur, list) => `🌐 Текущий язык: **${cur}**\nДоступно: ${list}\nИспользуй \`!lang <код>\` (например \`!lang ru\`).`,
    es: (cur, list) => `🌐 Idioma actual: **${cur}**\nDisponibles: ${list}\nUsa \`!lang <código>\` (ej. \`!lang es\`).`,
    pt: (cur, list) => `🌐 Idioma atual: **${cur}**\nDisponíveis: ${list}\nUse \`!lang <código>\` (ex. \`!lang pt\`).`,
  },
  enchants_title: {
    en: (p, t) => `🔮 Rod Enchantments (${p}/${t})`,
    ru: (p, t) => `🔮 Зачарования удочек (${p}/${t})`,
    es: (p, t) => `🔮 Encantamientos de cañas (${p}/${t})`,
    pt: (p, t) => `🔮 Encantamentos de varas (${p}/${t})`,
  },
  enchants_footer: {
    en: 'Use ◀ / ▶ to browse • !enchant <rod> to apply (needs Enchant Relic)',
    ru: 'Используй ◀ / ▶ для листания • !enchant <rod> чтобы зачаровать (нужен Enchant Relic)',
    es: 'Usa ◀ / ▶ para navegar • !enchant <rod> para aplicar (necesita Enchant Relic)',
    pt: 'Use ◀ / ▶ para navegar • !enchant <rod> para aplicar (precisa de Enchant Relic)',
  },
  reminder_prefix: {
    en: '💡 Tip:',
    ru: '💡 Совет:',
    es: '💡 Consejo:',
    pt: '💡 Dica:',
  },
};

function t(user, key, ...args) {
  const lang = (user && user.lang) || 'en';
  const entry = I18N[key];
  if (!entry) return '';
  const fn = entry[lang] || entry.en;
  return typeof fn === 'function' ? fn(...args) : fn;
}

const REMINDERS = [
  { en: 'You can travel to other islands with `!islands` and `!travel <island>` — new islands mean new fish!', ru: 'Ты можешь путешествовать на другие острова через `!islands` и `!travel <остров>` — новые острова = новые рыбы!', es: 'Puedes viajar a otras islas con `!islands` y `!travel <isla>` — ¡nuevas islas significan nuevos peces!', pt: 'Você pode viajar para outras ilhas com `!islands` e `!travel <ilha>` — novas ilhas significam novos peixes!' },
  { en: 'Visit **Fischmas Village** (`!travel Fischmas Village`) to catch all event fish and earn 🍬 Peppermints!', ru: 'Загляни в **Fischmas Village** (`!travel Fischmas Village`), чтобы ловить ивентовых рыб и зарабатывать 🍬 Peppermints!', es: '¡Visita **Fischmas Village** (`!travel Fischmas Village`) para pescar peces del evento y ganar 🍬 Mentas!', pt: 'Visite **Fischmas Village** (`!travel Fischmas Village`) para pescar peixes do evento e ganhar 🍬 Hortelãs!' },
  { en: 'Merlin on **Sunstone Island** sells Luck Potions and Enchant Relics — use `!merlin` there.', ru: 'Мерлин на **Sunstone Island** продаёт зелья удачи и Enchant Relic — используй `!merlin` там.', es: 'Merlin en **Sunstone Island** vende Pociones de Suerte y Reliquias de Encantamiento — usa `!merlin` allí.', pt: 'Merlin em **Sunstone Island** vende Poções de Sorte e Relíquias de Encantamento — use `!merlin` lá.' },
  { en: 'Got an Enchant Relic? Use `!enchant <rod>` to roll a powerful rod enchant. See them all with `!enchants`.', ru: 'Есть Enchant Relic? Используй `!enchant <rod>`, чтобы получить зачарование. Все зачарования — `!enchants`.', es: '¿Tienes una Reliquia de Encantamiento? Usa `!enchant <rod>`. Mira todas con `!enchants`.', pt: 'Tem uma Relíquia de Encantamento? Use `!enchant <rod>`. Veja todas com `!enchants`.' },
  { en: 'Spend your 🍬 Peppermints in the `!pepshop` — you can buy Fischmas rods and the North-Star Rod!', ru: 'Трать 🍬 Peppermints в `!pepshop` — там можно купить ивентовые удочки и North-Star Rod!', es: 'Gasta tus 🍬 Mentas en `!pepshop` — ¡puedes comprar cañas de Fischmas y la North-Star Rod!', pt: 'Gaste suas 🍬 Hortelãs na `!pepshop` — você pode comprar varas de Fischmas e a North-Star Rod!' },
  { en: 'Don\'t forget your daily reward: `!daily` and the Advent calendar: `!advent`.', ru: 'Не забывай про ежедневную награду: `!daily` и адвент-календарь: `!advent`.', es: 'No olvides tu recompensa diaria: `!daily` y el calendario de Adviento: `!advent`.', pt: 'Não esqueça sua recompensa diária: `!daily` e o calendário do Advento: `!advent`.' },
  { en: 'Use `!quests` and `!quest` on each island to unlock powerful rods and rewards.', ru: 'Используй `!quests` и `!quest` на каждом острове, чтобы получать мощные удочки и награды.', es: 'Usa `!quests` y `!quest` en cada isla para desbloquear cañas poderosas y recompensas.', pt: 'Use `!quests` e `!quest` em cada ilha para desbloquear varas poderosas e recompensas.' },
  { en: 'Check the weather with `!weather` — some weather boosts rare fish and mutations!', ru: 'Проверяй погоду через `!weather` — иногда она повышает шанс редких рыб и мутаций!', es: 'Revisa el clima con `!weather` — ¡algunos climas aumentan peces raros y mutaciones!', pt: 'Confira o clima com `!weather` — alguns climas aumentam peixes raros e mutações!' },
];

let lastActiveChannelId = null;
let lastActiveUserId = null;
let reminderLoopStarted = false;
let lastReminderAt = 0;

function getReminderIntervalMs(user) {
  // New player (< 2 hours total playtime) => every 1 minute; otherwise every 15 minutes.
  const play = (user && typeof user.playTimeMs === 'number') ? user.playTimeMs : 0;
  const TWO_HOURS = 2 * 60 * 60 * 1000;
  return play < TWO_HOURS ? 60 * 1000 : 15 * 60 * 1000;
}

function startReminderLoop() {
  if (reminderLoopStarted) return;
  reminderLoopStarted = true;
  setInterval(() => {
    const channelId = lastActiveChannelId || weatherChannelId;
    if (!channelId) return;
    const channel = client.channels.cache.get(channelId);
    if (!channel) return;
    const activeUser = lastActiveUserId ? getUser(lastActiveUserId) : null;
    if (activeUser && activeUser.tipsEnabled === false) return;
    const interval = getReminderIntervalMs(activeUser);
    const now = Date.now();
    if (now - lastReminderAt < interval) return;
    lastReminderAt = now;
    const tip = REMINDERS[Math.floor(Math.random() * REMINDERS.length)];
    const lang = (activeUser && activeUser.lang) || 'en';
    const secondary = lang === 'en' ? 'ru' : 'en';
    const prefix = I18N.reminder_prefix[lang] || I18N.reminder_prefix.en;
    const prefix2 = I18N.reminder_prefix[secondary] || I18N.reminder_prefix.en;
    const text = `${prefix} ${tip[lang] || tip.en}\n${prefix2} ${tip[secondary] || tip.en}`;
    channel.send({ embeds: [new EmbedBuilder().setColor(0xFFD166).setDescription(text)] }).catch(() => {});
  }, 30 * 1000); // tick every 30s, actual send is interval-gated
}

let currentWeather = WEATHERS[0];
let weatherChannelId = null;
let weatherUntil = 0;
let weatherLoopStarted = false;

// ─── Мировое время (день/ночь) ───────────────────────────────────────────────
let worldTime = { isDay: true, changedAt: Date.now() };

function getWorldTime() { return worldTime.isDay ? 'Day' : 'Night'; }
function toggleWorldTime() { worldTime.isDay = !worldTime.isDay; worldTime.changedAt = Date.now(); return getWorldTime(); }

function weatherEmoji(w) {
  const map = { Clear:'☀️', Windy:'💨', Rain:'🌧️', Stormy:'⛈️', Eclipse:'🌑', 'Aurora Borealis':'🌌', Rainbow:'🌈', 'Northstar Borealis':'🌟' };
  return map[w] || '🌤️';
}

// ─── Тотемы ─────────────────────────────────────────────────────────────────
const TOTEMS = {
  'Totem of Day':     { name: 'Totem of Day', emoji: '☀️', desc: 'Switch world time to Day.', kind: 'time', value: 'Day' },
  'Totem of Night':   { name: 'Totem of Night', emoji: '🌙', desc: 'Switch world time to Night.', kind: 'time', value: 'Night' },
  'Totem of Luck':    { name: 'Totem of Luck', emoji: '🍀', desc: '+50% luck for 10 minutes.', kind: 'buff', buff: 'luck', minutes: 10 },
  'Totem of Lure':    { name: 'Totem of Lure', emoji: '⚡', desc: '+30% lure speed for 10 minutes.', kind: 'buff', buff: 'lure', minutes: 10 },
  'Totem of Progress':{ name: 'Totem of Progress', emoji: '📈', desc: '+25% progress for 10 minutes.', kind: 'buff', buff: 'progress', minutes: 10 },
};
for (const w of WEATHERS) {
  TOTEMS[`Totem of ${w.name}`] = { name: `Totem of ${w.name}`, emoji: w.emoji, desc: `Set weather to ${w.name} for 10 minutes.`, kind: 'weather', weather: w.name, minutes: 10 };
}

function getTotem(name) {
  if (!name) return null;
  const raw = String(name).toLowerCase().replace(/[^a-z0-9]/g,'');
  return Object.values(TOTEMS).find(t => t.name.toLowerCase().replace(/[^a-z0-9]/g,'') === raw)
    || Object.values(TOTEMS).find(t => t.name.toLowerCase().replace(/[^a-z0-9]/g,'').includes(raw));
}

function createTotemItem(name) {
  const t = TOTEMS[name];
  if (!t) return null;
  return { id: ++itemCounter, type: 'totem', name: t.name, emoji: t.emoji, desc: t.desc, uses: 1, value: 1000, rarity: 'Rare' };
}

const TOTEM_SHOP_BY_ISLAND = {
  'Moosewood': [{ name: 'Totem of Luck', price: 5000 }],
  'Ocean': [{ name: 'Totem of Lure', price: 5000 }],
  'Sunstone Island': [{ name: 'Totem of Day', price: 4000 }, { name: 'Totem of Night', price: 4000 }],
  'Roslit Bay': [{ name: 'Totem of Clear', price: 6000 }],
  'Mushgrove Swamp': [{ name: 'Totem of Progress', price: 7000 }],
  'Snowcap Island': [{ name: 'Totem of Aurora Borealis', price: 15000 }],
  'Forsaken Shores': [{ name: 'Totem of Stormy', price: 8000 }],
  'Terrapin Island': [{ name: 'Totem of Windy', price: 6000 }],
  'Ancient Isle': [{ name: 'Totem of Eclipse', price: 12000 }],
  'The Depths': [{ name: 'Totem of Rain', price: 7000 }],
  'Desolate Deep': [{ name: 'Totem of Rain', price: 7000 }],
  'Keepers Altar': [{ name: 'Totem of Rainbow', price: 25000 }],
  'Atlantis': [{ name: 'Totem of Luck', price: 8000 }],
  'Nevermoor': [{ name: 'Totem of Progress', price: 9000 }],
  'Grand Reef': [{ name: 'Totem of Rainbow', price: 18000 }],
  'Volcanic Vents': [{ name: 'Totem of Eclipse', price: 15000 }],
  'Verdant Shoals': [{ name: 'Totem of Luck', price: 7000 }],
  'The Archives': [{ name: 'Totem of Aurora Borealis', price: 20000 }],
  'Fischmas Village': [{ name: 'Totem of Northstar Borealis', price: 20000 }],
};
function rollRandomTotemItem() {
  const names = Object.keys(TOTEMS);
  const name = names[Math.floor(Math.random() * names.length)];
  return createTotemItem(name);
}

function tryDropTotem(user, source = 'find') {
  // small chance
  const chance = source === 'fish' ? 0.01 : 0.03; // 1% fish, 3% find
  if (Math.random() > chance) return null;
  const item = rollRandomTotemItem();
  if (!item) return null;
  user.items.push(item);
  return item;
}

function activateTotem(user, item) {
  const t = TOTEMS[item.name] || getTotem(item.name);
  if (!t) return { ok: false, message: 'Unknown totem.' };
  if (t.kind === 'time') {
    worldTime.isDay = (t.value === 'Day');
    worldTime.changedAt = Date.now();
    return { ok: true, message: `${t.emoji} World time changed to **${getWorldTime()}**.` };
  }
  if (t.kind === 'weather') {
    const w = WEATHERS.find(x => x.name === t.weather);
    if (!w) return { ok: false, message: 'Unknown weather.' };
    currentWeather = w;
    weatherUntil = Date.now() + (t.minutes || 10) * 60 * 1000;
    return { ok: true, message: `${t.emoji} Weather changed to **${w.name}** for ${t.minutes || 10} minutes.` };
  }
  if (t.kind === 'buff') {
    addActiveEffect(user, t.buff, t.minutes || 10);
    return { ok: true, message: `${t.emoji} Activated **${t.name}**: ${t.desc}` };
  }
  return { ok: false, message: 'Totem cannot be activated.' };
}

// ─── Случайные мировые события (Megalodon Hunt и т.д.) ─────────────────────
let worldEvent = { type: null, name: null, until: 0, startedAt: 0 };

function isMegalodonHuntActive() {
  return worldEvent.type === 'megalodon_hunt' && Date.now() < worldEvent.until;
}

function getWorldEventStatus() {
  if (worldEvent.type && Date.now() < worldEvent.until) {
    return { active: true, type: worldEvent.type, name: worldEvent.name, msLeft: worldEvent.until - Date.now() };
  }
  return { active: false, type: null, name: null, msLeft: 0 };
}

function startWorldEvent(type, name, durationMs) {
  worldEvent = { type, name, until: Date.now() + durationMs, startedAt: Date.now() };
  const channelId = lastActiveChannelId || weatherChannelId;
  if (channelId) {
    const ch = client.channels.cache.get(channelId);
    if (ch) {
      ch.send({ embeds: [new EmbedBuilder()
        .setTitle('🦈 World Event Started!')
        .setColor(0xFF4444)
        .setDescription(`**${name}** is now active for **${Math.round(durationMs/60000)} minutes**!\n\nDuring this event you can catch **Megalodon** and **Ancient Megalodon** at Ancient Isle!`)
      ] }).catch(() => {});
    }
  }
}

function endWorldEvent() {
  if (!worldEvent.type) return;
  const name = worldEvent.name;
  worldEvent = { type: null, name: null, until: 0, startedAt: 0 };
  const channelId = lastActiveChannelId || weatherChannelId;
  if (channelId) {
    const ch = client.channels.cache.get(channelId);
    if (ch) {
      ch.send({ embeds: [new EmbedBuilder()
        .setTitle('🌊 World Event Ended')
        .setColor(0x888888)
        .setDescription(`**${name}** has ended. Megalodon and Ancient Megalodon are no longer catchable until the next hunt.`)
      ] }).catch(() => {});
    }
  }
}

function rollWorldEvent() {
  const now = Date.now();
  if (worldEvent.type && now < worldEvent.until) return; // still active
  if (worldEvent.type && now >= worldEvent.until) { endWorldEvent(); return; }
  // random chance to start
  if (Math.random() < 0.12) { // ~12% each check
    startWorldEvent('megalodon_hunt', 'Megalodon Hunt', 10 * 60 * 1000);
  }
}

function rollWeather() {
  const r = Math.random();
  if (r < 0.25) return WEATHERS[0];
  if (r < 0.45) return WEATHERS[1];
  if (r < 0.62) return WEATHERS[2];
  if (r < 0.79) return WEATHERS[3];
  if (r < 0.90) return WEATHERS[4];
  if (r < 0.95) return WEATHERS[5];
  if (r < 0.97) return WEATHERS[6];
  if (r < 0.985) return WEATHERS[8]; // Northstar Borealis
  return WEATHERS[7];                // Rainbow
}

function broadcastWeather(prev, next) {
  const embed = new EmbedBuilder()
    .setTitle('🌦️ Weather Changed!')
    .setColor(0x00AAFF)
    .setDescription(
      `**${prev.emoji} ${prev.name}** → **${next.emoji} ${next.name}**\n` +
      `Rarity boost: **+${next.rarityBoost}**\n` +
      `Weight boost: **+${Math.round(next.weightBoost * 100)}%**\n` +
      `*${next.desc}*`
    )
    .setTimestamp();

  if (weatherChannelId) {
    const ch = client.channels.cache.get(weatherChannelId);
    if (ch) ch.send({ embeds: [embed] }).catch(() => {});
  }

  for (const userId in privateData) {
    const cid = privateData[userId];
    if (!cid) continue;
    const ch = client.channels.cache.get(cid);
    if (ch) ch.send({ embeds: [embed] }).catch(() => {});
  }
}

function getWeather() {
  if (Date.now() > weatherUntil) {
    const prev = currentWeather;
    currentWeather = rollWeather();
    weatherUntil = Date.now() + 10 * 60 * 1000;
    if (prev.name !== currentWeather.name) {
      broadcastWeather(prev, currentWeather);
    }
  }
  return currentWeather;
}

function startWeatherLoop() {
  if (weatherLoopStarted) return;
  weatherLoopStarted = true;
  setInterval(() => {
    getWeather();
    rollWorldEvent();
  }, 60 * 1000);
}

// ─── Зимний ивент «Fischmas» ─────────────────────────────────────────────────
// Эльфы, пряничные человечки и Санта со своими квестами. Все ивентовые рыбы живут
// на отдельном острове Fischmas Village (ISLANDS), новогодние мутации добавляются
// ивентовыми роллами, пассивками ивентовых удочек и зачарованиями (Holiday, Northstar, Ribboned, Santa...).
const WINTER_EVENT = {
  name: 'Fischmas',
  hub: 'Fischmas Village',
  island: 'Fischmas Village',
  naturalMutationChance: 0.08, // шанс естественной новогодней мутации на улов
  stormMutationChanceMult: 2.5,
  fishNames: FISH.filter(f => f.event).map(f => f.name),
  groups: {
    elves: { name: 'Elf NPCs', emoji: '🧝', desc: 'Elves of the North Pole and the Northstar Express.' },
    gingerbread: { name: 'Gingerbread Folk', emoji: '🍪', desc: 'Citizens of Gingerbread Town.' },
    others: { name: 'Fischmas Regulars', emoji: '🎁', desc: 'Other festive faces around Fischmas Village.' },
    santa: { name: 'Santa', emoji: '🎅', desc: 'Santa Claus himself — the final Fischmas questline.' },
  },
  quests: [
    // ── Эльфы ──
    {
      id: 'tom_elf', npc: 'Tom Elf', group: 'elves', npcImage: IMG.TomElf,
      name: 'Fischmas Countdown',
      dialogue: 'Oh! A fischer! Perfect timing — the countdown to Fischmas has officially begun. Help me get the Northstar Express ready!',
      stages: [
        { name: 'Advent Preparations', requirements: [
          { fish: 'Mistletoe Minnow', count: 3 },
          { fish: 'Frozen Pike', count: 2 },
        ] },
        { name: 'Northstar Express', requirements: [
          { fish: 'Candy Cane Carp', count: 2 },
          { fish: 'Snowfish', count: 1 },
        ] },
      ],
      rewardMoney: 5000, rewardXP: 3000, rewardPeppermints: 100, rewardRod: 'Candy Cane Rod', rewardItems: [],
    },
    {
      id: 'ben_elf', npc: 'Ben Elf', group: 'elves', npcImage: IMG.BenElf,
      name: 'Deck the Docks',
      dialogue: 'Fischmas is here! I stayed up all night decorating the docks. Bring me something shiny for the tree!',
      stages: [
        { name: 'Shiny for the Tree', requirements: [
          { fish: 'Ornament Fish', count: 1 },
          { fish: 'Mistletoe Minnow', count: 2 },
        ] },
      ],
      rewardMoney: 3000, rewardXP: 2500, rewardPeppermints: 75, rewardRod: null, rewardItems: [{ name: 'Enchant Relic', count: 1 }],
    },
    {
      id: 'station_elf', npc: 'Station Elf', group: 'elves', npcImage: IMG.StationElf,
      name: 'Some Assembly Required',
      dialogue: 'Gingerbread Town Station — elves only, I\'m afraid. It\'s a height thing. Bring the supplies and I\'ll stamp your ticket!',
      stages: [
        { name: 'Ticket to Gingerbread Town', requirements: [
          { fish: 'Mistletoe Minnow', count: 2 },
          { fish: 'Ornament Fish', count: 2 },
        ] },
        { name: 'Hot Cocoa Run', requirements: [
          { fish: 'Candy Cane Carp', count: 3 },
          { fish: 'Santa Salmon', count: 1 },
        ] },
      ],
      rewardMoney: 8000, rewardXP: 4000, rewardPeppermints: 150, rewardRod: 'Antler Rod', rewardItems: [],
    },
    {
      id: 'cargo_elf', npc: 'Cargo Elf', group: 'elves', npcImage: IMG.CargoElf,
      name: 'Special Delivery',
      dialogue: 'Cargo only past this point! Unless you\'re cargo. Are you cargo? Then help me load this present — it\'s heavier than it looks.',
      stages: [
        { name: 'Heavy Cargo', requirements: [
          { fish: 'Santa Pufferfish', count: 1 },
          { fish: 'Frozen Pike', count: 3 },
        ] },
      ],
      rewardMoney: 5000, rewardXP: 3000, rewardPeppermints: 100, rewardRod: null, rewardItems: [{ name: 'Enchant Relic', count: 2 }],
    },

    // ── Пряничные человечки (Gingerbread Town) ──
    {
      id: 'crumbs_mcgee', npc: 'Crumbs McGee', group: 'gingerbread', npcImage: IMG.CrumbsMcGee,
      name: 'A Small Problem',
      dialogue: 'Welcome to Gingerbread Town! Please don\'t lean on the walls. We have a crumbly little problem — and only fresh Fischmas fish can fix it.',
      stages: [
        { name: 'Cookie Foundations', requirements: [
          { fish: 'Mistletoe Mullet', count: 2 },
          { fish: 'Mistletoe Minnow', count: 3 },
        ] },
        { name: 'Sweet Repairs', requirements: [
          { fish: 'Ornament Fish', count: 2 },
          { fish: 'Candy Cane Carp', count: 2 },
        ] },
      ],
      rewardMoney: 10000, rewardXP: 5000, rewardPeppermints: 150, rewardRod: 'Gingerbread Rod', rewardItems: [],
    },
    {
      id: 'cinnamon_cindy', npc: 'Cinnamon Cindy', group: 'gingerbread', npcImage: IMG.CinnamonCindy,
      name: 'Spice Rush',
      dialogue: 'I run the spice stall and I\'m out of the only spice anyone here buys. Fish, quickly — before the lunch rush!',
      stages: [
        { name: 'Lunch Rush', requirements: [
          { fish: 'Candy Cane Carp', count: 3 },
        ] },
        { name: 'Five-Star Spice', requirements: [
          { fish: 'Mistletoe Mullet', count: 2 },
          { fish: 'Santa Salmon', count: 1 },
        ] },
      ],
      rewardMoney: 6000, rewardXP: 3000, rewardPeppermints: 120, rewardRod: 'Peppermint Rod', rewardItems: [],
    },
    {
      id: 'molasses_molly', npc: 'Molasses Molly', group: 'gingerbread', npcImage: IMG.MolassesMolly,
      name: 'Slow and Sweet',
      dialogue: 'Welcome to Gingerbread Town! I move slowly, but I get there. Could you fetch something warm from the freezing waters?',
      stages: [
        { name: 'Something Warm', requirements: [
          { fish: 'Snowfish', count: 2 },
          { fish: 'Frozen Pike', count: 1 },
        ] },
      ],
      rewardMoney: 2500, rewardXP: 1500, rewardPeppermints: 60, rewardRod: null, rewardItems: [{ name: 'XP Potion', count: 1 }],
    },
    {
      id: 'gingerbread_man', npc: 'Gingerbread Man', group: 'gingerbread', npcImage: IMG.GingerbreadMan,
      name: 'A Present for My Boy',
      dialogue: 'The large red present on my porch? My son wished for it all year. If you want it opened, you make it right — bring what the town needs.',
      stages: [
        { name: 'The Red Present', requirements: [
          { fish: 'Santa Pufferfish', count: 1 },
          { fish: 'Olmdeer', count: 1 },
        ] },
      ],
      rewardMoney: 12000, rewardXP: 6000, rewardPeppermints: 200, rewardRod: null, rewardItems: [{ name: 'Enchant Relic', count: 2 }],
    },
    {
      id: 'mayor_molasses', npc: 'Mayor Molasses', group: 'gingerbread', npcImage: IMG.MayorMolasses,
      name: 'Town Feast',
      dialogue: 'Welcome to Gingerbread Town. As mayor, I move slowly, but I get there. Our town feast needs stocking — bring 15 Fischmas fish, any kind!',
      stages: [
        { name: 'Stock the Feast', requirements: [
          { eventAny: true, count: 15 },
        ] },
      ],
      rewardMoney: 20000, rewardXP: 10000, rewardPeppermints: 300, rewardRod: null, rewardItems: [{ name: 'Enchant Relic', count: 3 }],
    },

    // ── Другие жители ──
    {
      id: 'mistletoe_max', npc: 'Mistletoe Max', group: 'others', npcImage: IMG.MistletoeMax,
      name: 'Mistletoe Romance',
      dialogue: 'I\'m Mistletoe Max, and I have a bit of a... romantic situation that needs resolving. A Mistletoe Minnow would add that special touch!',
      stages: [
        { name: 'Romantic Catch', requirements: [
          { fish: 'Mistletoe Minnow', count: 1 },
        ] },
      ],
      rewardMoney: 1500, rewardXP: 1000, rewardPeppermints: 40, rewardRod: null, rewardItems: [],
    },
    {
      id: 'mrs_mittens', npc: 'Mrs. Mittens', group: 'others', npcImage: IMG.MrsMittens,
      name: 'Cocoa Run',
      dialogue: 'The night shift elves are freezing out there, poor dears. Bring three Candy Cane Carp for them and one Santa Salmon for me — I\'ve earned it.',
      stages: [
        { name: 'Night Shift Cocoa', requirements: [
          { fish: 'Candy Cane Carp', count: 3 },
          { fish: 'Santa Salmon', count: 1 },
        ] },
      ],
      rewardMoney: 4000, rewardXP: 2500, rewardPeppermints: 80, rewardRod: null, rewardItems: [{ name: 'Enchant Relic', count: 1 }],
    },

    // ── Санта ──
    {
      id: 'santa', npc: 'Santa', group: 'santa', npcImage: IMG.SantaNpc,
      name: 'Trouble at the North Pole',
      dialogue: 'Ho ho ho... or rather, oh no no no. Everyone at the North Pole is worried, and my elves are too small to fix it. Will you help me save Fischmas?',
      stages: [
        { name: 'Trouble at the North Pole', requirements: [
          { fish: 'Snowfish', count: 3 },
          { fish: 'Frozen Pike', count: 2 },
        ] },
        { name: 'Minor Issues', requirements: [
          { fish: 'Ornament Fish', count: 2 },
          { fish: 'Mistletoe Mullet', count: 2 },
        ] },
        { name: 'Fischmas Spirit', requirements: [
          { fish: 'Santa Salmon', count: 2 },
          { fish: 'Santa Pufferfish', count: 1 },
          { fish: 'Olmdeer', count: 1 },
        ] },
      ],
      rewardMoney: 25000, rewardXP: 12000, rewardPeppermints: 400, rewardRod: 'Christmas Tree Rod', rewardItems: [{ name: 'Enchant Relic', count: 1 }],
    },
  ],
};

function isWinterEventActive() {
  return true; // Fischmas Village is always open in the bot
}

function getEventQuestState(user, questId) {
  if (!user.eventQuests) user.eventQuests = {};
  const q = WINTER_EVENT.quests.find(x => x.id === questId);
  const total = q ? q.stages.length : 0;
  const cur = user.eventQuests[questId];
  const state = {
    stage: Number.isInteger(cur && cur.stage) ? Math.max(0, cur.stage) : 0,
    completed: !!(cur && cur.completed),
    claimed: !!(cur && cur.claimed),
  };
  if (total > 0 && state.stage >= total) state.completed = true;
  if (state.claimed) state.completed = true;
  user.eventQuests[questId] = state;
  return state;
}

function countEventRequirement(user, req) {
  if (!req) return 0;
  if (req.eventAny) {
    return (user.inventory || []).filter(f => f && WINTER_EVENT.fishNames.includes(f.name)).length;
  }
  return countFishInInventory(user, req.fish, req.mutation);
}

function consumeEventRequirement(user, req) {
  if (!req || !Array.isArray(user.inventory)) return 0;
  if (req.eventAny) {
    let left = req.count || 0;
    for (let i = user.inventory.length - 1; i >= 0 && left > 0; i--) {
      const f = user.inventory[i];
      if (f && WINTER_EVENT.fishNames.includes(f.name) && !f.mutation) {
        user.inventory.splice(i, 1);
        left--;
      }
    }
    for (let i = user.inventory.length - 1; i >= 0 && left > 0; i--) {
      const f = user.inventory[i];
      if (f && WINTER_EVENT.fishNames.includes(f.name)) {
        user.inventory.splice(i, 1);
        left--;
      }
    }
    return (req.count || 0) - left;
  }
  return consumeFishFromInventory(user, req.fish, req.mutation, req.count || 0);
}

function createEventRewardItem(name) {
  return createItemByName(name) || createItemByName('Enchant Relic');
}

// Выбор ивентовой рыбы (используется в pickFish)
function pickEventFish(luckMult) {
  const pool = FISH.filter(f => f.event);
  if (pool.length === 0) return null;
  const luckBonus = Math.min(Math.floor(((luckMult || 1) - 1) * 100), 320);
  const lb = luckBonus;
  const weighted = [];
  for (const f of pool) {
    let w = RARITY_WEIGHT[f.rarity] || 1;
    if (f.rarity === 'Common')    w *= Math.max(0.06, 1 - lb / 220);
    if (f.rarity === 'Uncommon')  w *= Math.max(0.22, 1 - lb / 420);
    if (f.rarity === 'Rare')      w *= (1 + lb / 140);
    if (f.rarity === 'Epic')      w *= (1 + lb / 85);
    if (f.rarity === 'Legendary') w *= (1 + lb / 55);
    if (f.rarity === 'Mythic')    w *= (1 + lb / 42);
    if (f.rarity === 'Divine')    w *= (1 + lb / 32);
    if (f.rarity === 'Exotic')    w *= (1 + lb / 26);
    if (f.rarity === 'Secret')    w *= (1 + lb / 22);
    const count = Math.max(1, Math.round(w));
    for (let i = 0; i < count; i++) weighted.push(f);
  }
  return weighted[Math.floor(Math.random() * weighted.length)];
}

// ─── Лавка Мерлина (Sunstone Island) ─────────────────────────────────────────
// Мерлин продаёт зелья удачи и реликвии зачарования. Цены на реликвии — как в Fisch
// (1 — $11,000, 2 — $20,000, 5 — $48,000, 10 — $94,000, 25 — $225,000, 50 — $440,000).
const MERLIN_SHOP = {
  island: 'Sunstone Island',
  npcImage: 'https://static.wikitide.net/fischwiki/thumb/2/2c/Merlin_NPC.png/200px-Merlin_NPC.png',
  wares: [
    {
      key: 'luck', name: 'Luck Potion', emoji: '🍀',
      desc: '+50% luck for 3 min per use',
      bundles: [
        { count: 1, price: 1500 },
        { count: 3, price: 4000 },
        { count: 10, price: 12000 },
      ],
    },
    {
      key: 'relic', name: 'Enchant Relic', emoji: '🔮',
      desc: 'Used to enchant or re-enchant a rod',
      bundles: [
        { count: 1, price: 11000 },
        { count: 2, price: 20000 },
        { count: 5, price: 48000 },
        { count: 10, price: 94000 },
        { count: 25, price: 225000 },
        { count: 50, price: 440000 },
      ],
    },
  ],
};

function getMerlinWare(key) {
  const raw = String(key || '').toLowerCase().replace(/[^a-z]/g, '');
  if (raw === 'luck' || raw === 'luckpotion' || raw === 'luckypotion' || raw === 'potion') return MERLIN_SHOP.wares[0];
  if (raw === 'relic' || raw === 'relics' || raw === 'enchantrelic' || raw === 'enchant') return MERLIN_SHOP.wares[1];
  return null;
}

// Самая выгодная цена за count предметов по таблице наборов
function getMerlinPrice(ware, count) {
  count = Math.max(1, Math.floor(count));
  const bundles = [...ware.bundles].sort((a, b) => b.count - a.count);
  let left = count, total = 0;
  for (const b of bundles) {
    while (left >= b.count) { total += b.price; left -= b.count; }
  }
  return total;
}

function buyFromMerlin(user, ware, count) {
  count = Math.max(1, Math.min(100, Math.floor(count || 1)));
  const price = getMerlinPrice(ware, count);
  if (user.money < price) return { ok: false, price, count };
  user.money -= price;
  for (let i = 0; i < count; i++) user.items.push(createItemByName(ware.name));
  saveData();
  return { ok: true, price, count };
}

function grantCatchPeppermints(user, fish) {
  if (!fish) return 0;
  const base = FISH.find(x => x.name === fish.name);
  if (!base || !base.event) return 0;
  const n = 2 + Math.floor(Math.random() * 4); // 2-5
  user.peppermints = (user.peppermints || 0) + n;
  return n;
}

function eventQuestStatus(user, q) {
  const st = getEventQuestState(user, q.id);
  if (st.claimed) return '✅ Claimed';
  if (st.completed) return '🎁 Ready to claim';
  const total = q.stages.length;
  if (!st.stage) return `📜 Available (${total} stage${total > 1 ? 's' : ''})`;
  return `🎣 In progress — Stage ${Math.min(st.stage + 1, total)}/${total}`;
}

function eventRequirementLabel(r) {
  return r.eventAny ? 'Any Fischmas fish' : `${r.mutation ? `${r.mutation} ` : ''}${r.fish}`;
}

function eventRewardText(q) {
  let txt = `$${q.rewardMoney || 0}, ${q.rewardXP || 0} XP`;
  if (q.rewardPeppermints) txt += `, 🍬 ${q.rewardPeppermints} Peppermints`;
  if (q.rewardRod) txt += `, **${q.rewardRod}**`;
  if (q.rewardItems && q.rewardItems.length) txt += ', ' + q.rewardItems.map(i => `${i.name} ×${i.count}`).join(', ');
  return txt;
}

function runEventQuest(user, q, label) {
  const st = getEventQuestState(user, q.id);
  const total = q.stages.length;
  const npcThumb = q.npcImage || null;

  if (st.claimed) {
    return {
      embeds: [new EmbedBuilder()
        .setTitle(`✅ ${q.npc}'s Fischmas quest is complete`)
        .setColor(0x00FF00)
        .setDescription(`You already finished **${q.name}** and claimed your reward.`)
        .setThumbnail(npcThumb)]
    };
  }

  // Сдаём текущий этап, если всё есть
  if (!st.completed && st.stage < total) {
    const stage = q.stages[st.stage];
    const reqs = stage.requirements || [];
    const allMet = reqs.length > 0 && reqs.every(r => countEventRequirement(user, r) >= (r.count || 1));

    if (allMet) {
      for (const r of reqs) consumeEventRequirement(user, r);
      st.stage += 1;
      if (st.stage >= total) st.completed = true;
      user.eventQuests[q.id] = st;

      if (!st.completed) {
        saveData();
        const next = q.stages[st.stage];
        const nextReqs = (next.requirements || []).map(r => `• ${eventRequirementLabel(r)} ×${r.count || 1}`).join('\n');
        return {
          embeds: [new EmbedBuilder()
            .setTitle(`✅ Stage ${st.stage}/${total} Complete — ${q.name}`)
            .setColor(0x00FF00)
            .setDescription(
              `You handed over the offerings to **${q.npc}**.\n\n` +
              `**Next — Stage ${st.stage + 1}/${total}: ${next.name || ''}**\n${nextReqs}\n\n` +
              `Use \`${label}\` again when you have everything.`
            )
            .setThumbnail(npcThumb)]
        };
      }
    } else {
      user.eventQuests[q.id] = st;
      saveData();
      const reqLines = reqs.map(r => {
        const have = countEventRequirement(user, r);
        const need = r.count || 1;
        const done = have >= need ? '✅' : '▫️';
        return `${done} ${eventRequirementLabel(r)} — **${have}/${need}**`;
      }).join('\n');

      const intro = st.stage === 0
        ? `**${q.npc}:** *${q.dialogue}*`
        : `**${q.npc}** is still waiting for the goods.`;
      const title = st.stage === 0
        ? `🎄 Fischmas Quest: ${q.npc} — ${q.name}`
        : `🎄 ${q.name} — Stage ${st.stage + 1}/${total}`;
      return {
        embeds: [new EmbedBuilder()
          .setTitle(title)
          .setColor(0x00AAFF)
          .setDescription(
            `${intro}\n\n` +
            `**${stage.name || `Stage ${st.stage + 1}`}** (${st.stage + 1}/${total})\n${reqLines}\n\n` +
            `Reward: ${eventRewardText(q)}\n\n` +
            `Catch the fish and use \`${label}\` again to hand them in.`
          )
          .setThumbnail(npcThumb)]
      };
    }
  }

  // Все этапы сданы — выдаём награду
  user.money += q.rewardMoney || 0;
  user.peppermints = (user.peppermints || 0) + (q.rewardPeppermints || 0);
  if (q.rewardRod && !user.rods.includes(q.rewardRod)) user.rods.push(q.rewardRod);
  for (const it of (q.rewardItems || [])) {
    for (let i = 0; i < (it.count || 1); i++) user.items.push(createEventRewardItem(it.name));
  }
  if (q.rewardXP) addXP(user, q.rewardXP);
  st.completed = true;
  st.claimed = true;
  user.eventQuests[q.id] = st;
  user.stats.questsDone = (user.stats.questsDone || 0) + 1;
  saveData();

  return {
    embeds: [new EmbedBuilder()
      .setTitle(`🎁 Fischmas Quest Complete — ${q.name}`)
      .setColor(0x00FF00)
      .setDescription(
        `You completed **${q.npc}**'s quest!\n\n` +
        `Reward: ${eventRewardText(q)}` +
        (q.rewardRod ? `\n\n🎣 **${q.rewardRod}** has been added to your rods — equip it with \`!equip ${q.rewardRod}\`.` : '')
      )
      .setThumbnail(npcThumb)]
  };
}

// ─── Квесты ─────────────────────────────────────────────────────────────────
const QUESTS = {
  q1: { id: 'q1', name: 'First Catch',       desc: 'Catch 10 fish',             target: 10,  type: 'caught',         rewardMoney: 100,   rewardXP: 50,   rewardRod: null },
  q2: { id: 'q2', name: 'Rare Hunter',       desc: 'Catch 5 Rare+ fish',        target: 5,   type: 'rare_plus',      rewardMoney: 500,   rewardXP: 200,  rewardRod: 'Lucky Rod' },
  q3: { id: 'q3', name: 'Deep Diver',        desc: 'Catch 25 fish',             target: 25,  type: 'caught',         rewardMoney: 1000,  rewardXP: 300,  rewardRod: null },
  q4: { id: 'q4', name: 'Trident Quest',     desc: 'Catch 3 Legendary+ fish',   target: 3,   type: 'legendary_plus', rewardMoney: 5000,  rewardXP: 1000, rewardRod: 'Trident Rod' },
  q5: { id: 'q5', name: 'Mythic Master',     desc: 'Catch 5 Mythic+ fish',      target: 5,   type: 'mythic_plus',    rewardMoney: 25000, rewardXP: 3000, rewardRod: 'Kraken Rod' },
  q6: { id: 'q6', name: 'Island Hopper',     desc: 'Visit 3 different islands', target: 3,   type: 'islands',        rewardMoney: 2000,  rewardXP: 500,  rewardRod: 'Magma Rod' },
  q7: { id: 'q7', name: 'Enchant Collector', desc: 'Find 2 Enchant Relics',     target: 2,   type: 'relics',         rewardMoney: 3000,  rewardXP: 800,  rewardRod: 'Fungal Rod' },
  q8: { id: 'q8', name: 'Master Angler',     desc: 'Catch 100 fish',            target: 100, type: 'caught',         rewardMoney: 10000, rewardXP: 2000, rewardRod: 'Stone Rod' },
  q9:  { id: 'q9',  name: 'Rapid Angler',   desc: 'Catch 10 Rare+ fish on Roslit Bay', target: 10, type: 'rare_plus', rewardMoney: 15000, rewardXP: 3000, rewardRod: 'Rapid Rod' },
  q10: { id: 'q10', name: 'Depths Explorer', desc: 'Catch 10 Epic+ fish in The Depths',   target: 10,  type: 'epic_plus',  rewardMoney: 50000, rewardXP: 10000, rewardRod: 'Rod Of The Depths' },

  // ─── Многоэтапные квесты (награда — удочка, сдаются через !quest на острове) ───
  q11: {
    id: 'q11', name: 'Trials of the Castbound', desc: 'Complete three trials for the Castbound Keeper on Keepers Altar.',
    type: 'multistage',
    stages: [
      { name: 'Trial of the Keepers', requirements: [
        { fish: 'Pale Tang', count: 3 },
        { fish: 'Bluefish', count: 3 },
        { fish: 'Keepers Guardian', count: 2 },
      ] },
      { name: 'Trial of the Abyss', requirements: [
        { fish: 'Lapisjack', count: 2 },
        { fish: 'Umbral Shark', count: 2 },
        { fish: 'Keeper Fish', count: 1 },
      ] },
      { name: 'Trial of the Divine', requirements: [
        { fish: 'Sacred Koi', count: 1 },
        { fish: 'Seraph of the Sea', count: 1 },
        { fish: 'Aether Fish', count: 1 },
      ] },
    ],
    finalCost: 10000000, rewardMoney: 0, rewardXP: 5000, rewardRod: 'Castbound Rod',
  },
  q12: {
    id: 'q12', name: 'Nate\'s Questline', desc: 'Rebuild Nates Blade with Miso on Sunstone Island.',
    type: 'multistage',
    stages: [
      { name: 'The Hidden Symbols', requirements: [
        { fish: 'Glassfish', count: 3 },
        { fish: 'Sweetfish', count: 3 },
        { fish: 'Chinfish', mutation: 'Shiny', count: 1 },
      ] },
      { name: 'The Crimson Centerpiece', requirements: [
        { fish: 'Mahi Mahi', count: 2 },
        { fish: 'Napoleonfish', count: 1 },
      ] },
      { name: 'The Broken Blade', requirements: [
        { fish: 'Sunfish', count: 1 },
        { fish: 'Wiifish', count: 1 },
        { fish: 'Voltfish', count: 1 },
      ] },
      { name: 'The Final Showdown', requirements: [
        { fish: 'Tartaruga', count: 1 },
        { fish: 'Speed Core', count: 1 },
        { fish: 'Crustal Colossus', count: 1 },
      ] },
    ],
    finalCost: 25000, rewardMoney: 0, rewardXP: 5000, rewardRod: 'Nates Blade',
  },
  q13: {
    id: 'q13', name: 'The Sunken Trial', desc: 'Pass the three trials of the Sunken Depths on Atlantis.',
    type: 'multistage',
    stages: [
      { name: 'Trial of Tides', requirements: [
        { fish: 'Aqua Scribe', count: 3 },
        { fish: 'Atlantean Anchovy', mutation: 'Silver', count: 2 },
        { fish: 'Static Ray', count: 2 },
      ] },
      { name: 'Trial of Storms', requirements: [
        { fish: 'Temple Drifter', count: 2 },
        { fish: 'Storm Eel', count: 2 },
        { fish: 'Thunder Bass', count: 2 },
        { fish: 'Titan Tuna', count: 1 },
      ] },
      { name: 'Trial of the Deep', requirements: [
        { fish: 'Deep Emperor', count: 1 },
        { fish: 'Abyssal Devourer', count: 1 },
        { fish: 'Celestial Koi', count: 1 },
        { fish: 'Void Emperor', count: 1 },
      ] },
    ],
    finalCost: 100000, rewardMoney: 0, rewardXP: 4000, rewardRod: 'Tempest Rod',
  },
  q14: {
    id: 'q14', name: 'Poseidon\'s Trial', desc: 'Bring the offerings of the deep to Poseidon in Atlantis.',
    type: 'multistage',
    stages: [
      { name: 'Offerings of the Sea', requirements: [
        { fish: 'Triton\'s Herald', count: 2 },
        { fish: 'Deep One', count: 2 },
        { fish: 'Deep Emperor', count: 1 },
      ] },
      { name: 'The Deep Behemoth', requirements: [
        { fish: 'Abyssal Goliath', count: 1 },
        { fish: 'Deep Behemoth', count: 1 },
        { fish: 'King Jellyfish', count: 1 },
      ] },
      { name: 'Wrath of the Kraken', requirements: [
        { fish: 'Ancient Kraken', count: 1 },
        { fish: 'The Kraken', count: 1 },
        { fish: 'Thunder Serpent', count: 1 },
        { fish: 'Abyssal King', count: 1 },
      ] },
    ],
    finalCost: 450000, rewardMoney: 0, rewardXP: 8000, rewardRod: 'Poseidon Rod',
  },
  q15: {
    id: 'q15', name: 'The Zeus Trial', desc: 'Survive the trials of Zeus\'s temple in Atlantis.',
    type: 'multistage',
    stages: [
      { name: 'Red Light, Green Light', requirements: [
        { fish: 'Marble Maiden', count: 3 },
        { fish: 'Atlantean Anchovy', count: 3 },
        { fish: 'Poseidon\'s Perch', count: 2 },
      ] },
      { name: 'Skipping Stones', requirements: [
        { fish: 'Marble Maiden', mutation: 'Shiny', count: 1 },
        { fish: 'Thunder Bass', count: 2 },
        { fish: 'Lightning Pike', count: 2 },
      ] },
      { name: 'Heart of the Storm', requirements: [
        { fish: 'Storm Eel', count: 2 },
        { fish: 'Stormcloud Angelfish', count: 2 },
        { fish: 'Thunder Serpent', count: 1 },
        { fish: 'Abyssal Goliath', count: 1 },
      ] },
    ],
    finalCost: 850000, rewardMoney: 0, rewardXP: 7000, rewardRod: 'Zeus Rod',
  },
  q16: {
    id: 'q16', name: 'Yorick\'s Trials', desc: 'Complete the five trials of Yorick in Nevermoor.',
    type: 'multistage',
    stages: [
      { name: 'Dead at Night', requirements: [
        { fish: 'Brown Trout', count: 3 },
        { fish: 'Brook Trout', count: 3 },
        { fish: 'Crappie', count: 2 },
      ] },
      { name: 'Art Imitates Art', requirements: [
        { fish: 'Channel Catfish', count: 2 },
        { fish: 'Icebreaker Haddock', count: 2 },
        { fish: 'Frozen Walnut', count: 1 },
      ] },
      { name: 'The Light That Seeps Through', requirements: [
        { fish: 'Frostjaw Cod', count: 2 },
        { fish: 'Aurora Trout', mutation: 'Silver', count: 1 },
        { fish: 'Borealis Snapper', count: 1 },
      ] },
      { name: 'Orchestra of Hierarchy', requirements: [
        { fish: 'Glass Diamond', count: 2 },
        { fish: 'Icebeard Shark', count: 1 },
        { fish: 'Furred Salmon', count: 1 },
      ] },
      { name: 'Layers Beneath', requirements: [
        { fish: 'Nevermoor Chunk', count: 2 },
        { fish: 'Permafrost Hydra', count: 1 },
      ] },
    ],
    finalCost: 3000000, rewardMoney: 0, rewardXP: 15000, rewardRod: 'Rod of Nevermoor',
  },
};

// ─── Хелперы многоэтапных квестов ───────────────────────────────────────────
function getMultistageState(user, questId) {
  if (!user.quests) user.quests = {};
  const cur = user.quests[questId];
  const state = {
    stage: Number.isInteger(cur && cur.stage) ? Math.max(0, cur.stage) : 0,
    completed: !!(cur && cur.completed),
    claimed: !!(cur && cur.claimed),
  };
  user.quests[questId] = state;
  return state;
}

function matchesMutation(fish, mutation) {
  if (!mutation) return true;
  const have = String((fish && fish.mutation) || '').toLowerCase().split(/\s+/).filter(Boolean);
  const need = String(mutation).toLowerCase().split(/\s+/).filter(Boolean);
  return need.every(m => have.includes(m));
}

function countFishInInventory(user, fishName, mutation) {
  if (!user || !Array.isArray(user.inventory)) return 0;
  const target = String(fishName || '').toLowerCase();
  return user.inventory.filter(f =>
    f && String(f.name || '').toLowerCase() === target && matchesMutation(f, mutation)
  ).length;
}

function consumeFishFromInventory(user, fishName, mutation, count) {
  if (!user || !Array.isArray(user.inventory) || count <= 0) return 0;
  const target = String(fishName || '').toLowerCase();
  const candidates = [];
  for (let i = 0; i < user.inventory.length; i++) {
    const f = user.inventory[i];
    if (!f || String(f.name || '').toLowerCase() !== target) continue;
    if (!matchesMutation(f, mutation)) continue;
    candidates.push(i);
  }
  if (candidates.length === 0) return 0;
  // Без требования мутации сначала сдаём обычную рыбу, потом уже мутированную
  if (!mutation) {
    candidates.sort((a, b) => {
      const am = user.inventory[a].mutation ? 1 : 0;
      const bm = user.inventory[b].mutation ? 1 : 0;
      return am - bm || a - b;
    });
  }
  const take = candidates.slice(0, count).sort((a, b) => b - a);
  for (const i of take) user.inventory.splice(i, 1);
  return take.length;
}

function claimMultistageReward(user, msQuest, msState) {
  user.money -= msQuest.finalCost || 0;
  if (msQuest.rewardRod && !user.rods.includes(msQuest.rewardRod)) {
    user.rods.push(msQuest.rewardRod);
  }
  if (msQuest.rewardXP) addXP(user, msQuest.rewardXP);
  msState.completed = true;
  msState.claimed = true;
  user.stats.questsDone = (user.stats.questsDone || 0) + 1;
  saveData();
}

function questProgress(user, fish) {
  if (!user.quests) user.quests = {};
  for (const q of Object.values(QUESTS)) {
    if (q.type === 'islands' || q.type === 'relics' || q.type === 'multistage' || Array.isArray(q.stages)) continue;
    const state = user.quests[q.id] || { progress: 0, completed: false, claimed: false };
    if (state.completed) continue;

    let inc = false;
    if (q.type === 'caught') inc = true;
    if (q.type === 'rare_plus' && RARITY_ORDER[fish.rarity] >= 3) inc = true;
    if (q.type === 'epic_plus' && RARITY_ORDER[fish.rarity] >= 4) inc = true;
    if (q.type === 'legendary_plus' && RARITY_ORDER[fish.rarity] >= 5) inc = true;
    if (q.type === 'mythic_plus' && RARITY_ORDER[fish.rarity] >= 6) inc = true;

    if (inc) {
      state.progress = Math.min(q.target, (state.progress || 0) + 1);
      if (state.progress >= q.target) state.completed = true;
      user.quests[q.id] = state;
    }
  }
  saveData();
}

function markIslandVisited(user, island) {
  if (!user.stats.islandsVisited) user.stats.islandsVisited = [];
  if (!user.stats.islandsVisited.includes(island)) {
    user.stats.islandsVisited.push(island);
    const q6 = user.quests.q6 || { progress: 0, completed: false, claimed: false };
    q6.progress = Math.min(3, (q6.progress || 0) + 1);
    if (q6.progress >= 3) q6.completed = true;
    user.quests.q6 = q6;
    saveData();
  }
}

function getFishingIsland(user) {
  if (user && user.travelUntil > Date.now()) return 'Ocean';
  return (user && user.currentIsland) || 'Moosewood';
}

// ─── Сессии рыбалки ─────────────────────────────────────────────────────────
const sessions = new Map();

function createSession(userId, channelId) {
  const key = `${userId}:${channelId}`;
  if (sessions.has(key)) return null;
  const session = {
    key, userId, channelId,
    stage: 'idle',
    fish: null,
    timers: [],
    activeItem: null,
    shakeLeft: 0,
    reelProgress: 0,
    reelClicksLeft: 0,
  };
  sessions.set(key, session);
  return session;
}

function clearSession(session) {
  if (!session) return;
  for (const t of session.timers) clearTimeout(t);
  sessions.delete(session.key);
}

function stopAutofind(userId, reason) {
  const timer = autofindTimers.get(userId);
  if (timer) {
    clearInterval(timer);
    autofindTimers.delete(userId);
  }
  const user = getUser(userId);
  if (user.autofind) {
    const stats = user.autofind;
    user.lastAutofindStats = { ...stats, endedAt: Date.now(), reason };
    user.autofind = null;
    saveData();

    if (reason === 'expired' || reason === 'cancelled') {
      return { searches: stats.searches, found: stats.found, reason };
    }
  }
  return null;
}

function startAutofind(userId, channel) {
  const user = getUser(userId);
  const now = Date.now();
  const COST = 10000;
  const DURATION = 10 * 60 * 60 * 1000;

  if (user.money < COST) {
    return { error: `❌ Not enough money. Need $${COST}, you have $${user.money}.` };
  }

  user.money -= COST;
  user.autofind = { startedAt: now, endsAt: now + DURATION, searches: 0, found: 0 };
  saveData();

  const interval = setInterval(async () => {
    try {
      const u = getUser(userId);
      if (!u.autofind || Date.now() > u.autofind.endsAt) {
        const stats = stopAutofind(userId, 'expired');
        if (stats) {
          channel.send({
            embeds: [
              new EmbedBuilder()
                .setTitle('🔍 Autofind Finished')
                .setColor(0x00AAFF)
                .setDescription(
                  `Autofind ended for <@${userId}>.\n\n` +
                  `• Searches: **${stats.searches}**\n` +
                  `• Items found: **${stats.found}**`
                )
                .setTimestamp()
            ]
          }).catch(() => {});
        }
        return;
      }

      u.autofind.searches += 1;
      const item = rollItem();
      if (item) {
        u.items.push(item);
        u.stats.itemsFound = (u.stats.itemsFound || 0) + 1;
        u.autofind.found += 1;
      }
      saveData();
    } catch (e) {
      console.error('[Autofind] error:', e);
    }
  }, 5000);

  autofindTimers.set(userId, interval);
  return { ok: true };
}

// ─── Autocast ───────────────────────────────────────────────────────────────
const autocastTimers = new Map();
const autofindTimers = new Map();

function stopAutocast(userId, reason) {
  const timer = autocastTimers.get(userId);
  if (timer) {
    clearInterval(timer);
    autocastTimers.delete(userId);
  }
  const user = getUser(userId);
  if (user.autocast) {
    const stats = user.autocast;
    user.lastAutocastStats = { ...stats, endedAt: Date.now(), reason };
    user.autocast = null;
    saveData();

    if (reason === 'expired' || reason === 'cancelled') {
      return { casts: stats.casts, caught: stats.caught, xp: stats.xp, money: stats.money, reason };
    }
  }
  return null;
}

function startAutocast(userId, channel) {
  const user = getUser(userId);
  const now = Date.now();
  const COST = 30000;
  const DURATION = 10 * 60 * 60 * 1000;

  if (user.money < COST) {
    return { error: `❌ Not enough money. Need $${COST}, you have $${user.money}.` };
  }

  user.money -= COST;
  user.autocast = { startedAt: now, endsAt: now + DURATION, casts: 0, caught: 0, xp: 0, money: 0 };
  saveData();

  const interval = setInterval(async () => {
    try {
      const u = getUser(userId);
      if (!u.autocast || Date.now() > u.autocast.endsAt) {
        const stats = stopAutocast(userId, 'expired');
        if (stats) await sendAutocastSummary(channel, userId, stats);
        return;
      }

      const effect = consumeItemForCast(u, getFishingIsland(u));
      const fish = makeFish(u.equippedRod, effect, getFishingIsland(u), u);
      if (!fish) return;

      u.inventory.push(fish);
      u.stats.caught += 1;
      u.fishbook[fish.name] = (u.fishbook[fish.name] || 0) + 1;
      if (fish.mutation) u.stats.mutations += 1;

      const leveled = addXP(u, fish.xp || 10);
      questProgress(u, fish);
      addRodMasteryCatch(u, u.equippedRod);
      progressContracts(u, fish, getFishingIsland(u));
      tryDropRelic(u);
      const gotPep = grantCatchPeppermints(u, fish);
      tryDropTotem(u, 'fish');

      u.autocast.casts += 1;
      u.autocast.caught += 1;
      u.autocast.xp += fish.xp || 10;
      u.autocast.money += fish.price;
      if (gotPep) u.autocast.peppermints = (u.autocast.peppermints || 0) + gotPep;
      saveData();

      if (leveled) await channel.send(`🎉 <@${userId}> leveled up to **${u.level}**!`);
    } catch (e) {
      console.error('[Autocast] error:', e);
    }
  }, 8000);

  autocastTimers.set(userId, interval);
  return { ok: true };
}

async function sendAutocastSummary(channel, userId, stats) {
  const user = getUser(userId);
  const embed = new EmbedBuilder()
    .setTitle('🎣 Autocast Finished')
    .setColor(0x00AAFF)
    .setDescription(
      `Autocast has ended for <@${userId}>.\n\n` +
      `**Stats:**\n` +
      `• Casts: **${stats.casts}**\n` +
      `• Fish caught: **${stats.caught}**\n` +
      `• XP gained: **${stats.xp}**\n` +
      `• Fish value: **$${stats.money}**\n` +
      `• Level: **${user.level}** (${user.xp}/${xpForLevel(user.level)} XP)\n` +
      `• Balance: **$${user.money}**`
    )
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(() => {});
}

// ─── Торговля ───────────────────────────────────────────────────────────────
const pendingTrades = new Map();

// ─── Эффекты и баффы ────────────────────────────────────────────────────────
function getActiveEffects(user) {
  if (!user.activeEffects) user.activeEffects = {};
  const now = Date.now();
  const out = { luck: 0, lure: 0, xp: 0, weight: 0, money: 0, progress: 0 };

  for (const [type, exp] of Object.entries(user.activeEffects)) {
    if (exp > now) out[type] = exp - now;
    else delete user.activeEffects[type];
  }
  saveData();
  return out;
}

function addActiveEffect(user, type, minutes) {
  if (!user.activeEffects) user.activeEffects = {};
  const now = Date.now();
  const cur = user.activeEffects[type] || 0;
  const base = Math.max(now, cur);
  const MAX = 24 * 60 * 60 * 1000;
  const newExp = Math.min(base + minutes * 60 * 1000, now + MAX);
  user.activeEffects[type] = newExp;
  saveData();
  return newExp - now;
}

// ─── Daily Contracts ─────────────────────────────────────────────────────────
function getDateKey() {
  return new Date().toISOString().slice(0, 10); // UTC YYYY-MM-DD
}

function seededRand(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return function () { h += 0x6D2B79F5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function buildContractTemplates() {
  const islands = Object.keys(ISLANDS);
  return [
    { type: 'catch_any',      make: (r) => { const n = 5 + Math.floor(r()*10); return { desc: `Catch ${n} fish (anywhere)`, need: n, rewardMoney: 500 + n*80, rewardPeppermints: 10 + n*2 }; } },
    { type: 'catch_rarity',   rarity: 'Rare',      make: (r) => { const n = 2 + Math.floor(r()*4); return { desc: `Catch ${n} Rare fish`, need: n, rewardMoney: 800 + n*200, rewardPeppermints: 20 + n*5 }; } },
    { type: 'catch_rarity',   rarity: 'Epic',      make: (r) => { const n = 1 + Math.floor(r()*3); return { desc: `Catch ${n} Epic fish`, need: n, rewardMoney: 1500 + n*400, rewardPeppermints: 40 + n*10 }; } },
    { type: 'catch_rarity',   rarity: 'Legendary', make: (r) => { const n = 1 + Math.floor(r()*2); return { desc: `Catch ${n} Legendary fish`, need: n, rewardMoney: 3000 + n*1000, rewardPeppermints: 80 + n*20 }; } },
    { type: 'catch_island',   island: 'Ocean',     make: (r) => { const n = 3 + Math.floor(r()*5); return { desc: `Catch ${n} fish in the Ocean`, need: n, rewardMoney: 700 + n*120, rewardPeppermints: 15 + n*4 }; } },
    { type: 'catch_event',    make: (r) => { const n = 2 + Math.floor(r()*4); return { desc: `Catch ${n} Fischmas event fish`, need: n, rewardMoney: 900 + n*180, rewardPeppermints: 30 + n*8 }; } },
    { type: 'catch_island',   island: 'Sunstone Island', make: (r) => { const n = 2 + Math.floor(r()*4); return { desc: `Catch ${n} fish at Sunstone Island`, need: n, rewardMoney: 700 + n*150, rewardPeppermints: 15 + n*4 }; } },
    { type: 'catch_island',   island: 'Roslit Bay', make: (r) => { const n = 3 + Math.floor(r()*4); return { desc: `Catch ${n} fish at Roslit Bay`, need: n, rewardMoney: 500 + n*100, rewardPeppermints: 10 + n*3 }; } },
  ];
}

function ensureContracts(user) {
  const dateKey = getDateKey();
  if (!user || typeof user !== 'object') return { dateKey, list: [], claimedDateKey: '' };
  if (!user.contracts || typeof user.contracts !== 'object') user.contracts = { dateKey: '', list: [], claimedDateKey: '' };
  if (user.contracts.dateKey === dateKey && Array.isArray(user.contracts.list) && user.contracts.list.length === 3) return user.contracts;
  const rand = seededRand(dateKey + '|' + (user.firstSeen || 0) + '|' + (user.level || 1));
  const templates = buildContractTemplates();
  // pick 3 different templates
  const picks = [];
  const used = new Set();
  while (picks.length < 3 && used.size < templates.length) {
    const idx = Math.floor(rand() * templates.length);
    if (used.has(idx)) continue;
    used.add(idx);
    picks.push(templates[idx]);
  }
  const list = picks.map((t, i) => {
    const base = t.make(rand);
    return {
      id: `c${i + 1}`,
      type: t.type,
      rarity: t.rarity || null,
      island: t.island || null,
      desc: base.desc,
      need: base.need,
      progress: 0,
      done: false,
      claimed: false,
      rewardMoney: base.rewardMoney,
      rewardPeppermints: base.rewardPeppermints,
    };
  });
  user.contracts = { dateKey, list, claimedDateKey: user.contracts.claimedDateKey || '' };
  return user.contracts;
}

function progressContracts(user, fish, island) {
  if (!user || typeof user !== 'object') return [];
  const contracts = ensureContracts(user);
  const doneNow = [];
  for (const c of contracts.list) {
    if (c.done) continue;
    let match = false;
    if (c.type === 'catch_any') match = true;
    else if (c.type === 'catch_rarity') match = fish.rarity === c.rarity;
    else if (c.type === 'catch_island') match = island === c.island;
    else if (c.type === 'catch_event') match = !!(FISH.find(x => x.name === fish.name && x.event));
    if (match) {
      c.progress = (c.progress || 0) + 1;
      if (c.progress >= c.need) { c.done = true; doneNow.push(c); }
    }
  }
  return doneNow;
}

// ─── Rod Mastery ────────────────────────────────────────────────────────────
const ROD_MASTERY_LEVELS = [
  { level: 1, catches: 10,   luck: 1.02, lure: 1.00, title: 'Trained' },
  { level: 2, catches: 50,   luck: 1.04, lure: 1.00, title: 'Skilled' },
  { level: 3, catches: 150,  luck: 1.06, lure: 1.02, title: 'Expert' },
  { level: 4, catches: 400,  luck: 1.08, lure: 1.04, title: 'Veteran' },
  { level: 5, catches: 1000, luck: 1.10, lure: 1.05, title: 'Mastered' },
];

function getRodMastery(user, rodName) {
  const name = rodName || (user && user.equippedRod) || 'Basic Rod';
  if (!user || typeof user !== 'object') return { catches: 0, level: 0, title: 'Untrained', luckMult: 1, lureMult: 1, next: ROD_MASTERY_LEVELS[0] || null };
  if (!user.rodMastery) user.rodMastery = {};
  const entry = user.rodMastery[name] || { catches: 0, level: 0 };
  const catches = entry.catches || 0;
  let level = 0;
  for (const l of ROD_MASTERY_LEVELS) if (catches >= l.catches) level = l.level;
  const cur = ROD_MASTERY_LEVELS.find(l => l.level === level) || null;
  const next = ROD_MASTERY_LEVELS.find(l => l.level === level + 1) || null;
  return {
    catches,
    level,
    title: cur ? cur.title : 'Untrained',
    luckMult: cur ? cur.luck : 1,
    lureMult: cur ? cur.lure : 1,
    next,
  };
}

function addRodMasteryCatch(user, rodName) {
  const name = rodName || (user && user.equippedRod) || 'Basic Rod';
  if (!user || typeof user !== 'object') return { leveledUp: false, before: 0, after: 0, catches: 0, title: 'Untrained' };
  if (!user.rodMastery) user.rodMastery = {};
  const entry = user.rodMastery[name] || { catches: 0, level: 0 };
  const before = getRodMastery(user, name).level;
  entry.catches = (entry.catches || 0) + 1;
  const afterInfo = (() => { const catches = entry.catches; let level = 0; for (const l of ROD_MASTERY_LEVELS) if (catches >= l.catches) level = l.level; return { level, catches }; })();
  entry.level = afterInfo.level;
  user.rodMastery[name] = entry;
  return { leveledUp: afterInfo.level > before, before, after: afterInfo.level, catches: entry.catches, title: (ROD_MASTERY_LEVELS.find(l=>l.level===afterInfo.level)||{}).title || 'Untrained' };
}

function getRodBuff(user) {
  const rodName = user.equippedRod;
  const enchantId = user.rodEnchants && user.rodEnchants[rodName];
  const enchant = enchantId ? ROD_ENCHANTS[enchantId] : null;
  const mastery = getRodMastery(user, rodName);
  const base = !enchant ? {
    luck: 1, lure: 1, xp: 1, weight: 1, money: 1, progress: 1,
    forceMutation: null, mutationMult: 1,
    duplicateChance: 0, duplicateMutation: null, duplicateMutationMult: 2.0,
    weatherBoost: null, electricChance: 0,
    abyssalChance: 0, relicChance: 1,
    shinyChance: 0,
    midasChance: 0,
    freezeChance: 0, eventMutationChance: 0, eventMutations: null,
  } : {
    luck: enchant.buff.luck || 1,
    lure: enchant.buff.lure || 1,
    xp: enchant.buff.xp || 1,
    weight: enchant.buff.weight || 1,
    money: enchant.buff.money || 1,
    progress: enchant.buff.progress || 1,
    forceMutation: enchant.buff.forceMutation || null,
    mutationMult: enchant.buff.mutationMult || 1,
    duplicateChance: enchant.buff.duplicateChance || 0,
    duplicateMutation: enchant.buff.duplicateMutation || null,
    duplicateMutationMult: enchant.buff.duplicateMutationMult || 2.0,
    weatherBoost: enchant.buff.weatherBoost || null,
    electricChance: enchant.buff.electricChance || 0,
    abyssalChance: enchant.buff.abyssalChance || 0,
    relicChance: enchant.buff.relicChance || 1,
    shinyChance: enchant.buff.shinyChance || 0,
    midasChance: enchant.buff.midasChance || 0,
    freezeChance: enchant.buff.freezeChance || 0,
    eventMutationChance: enchant.buff.eventMutationChance || 0,
    eventMutations: enchant.buff.eventMutations || null,
  };
  base.luck *= mastery.luckMult;
  base.lure *= mastery.lureMult;
  base.mastery = mastery;
  return base;
}

function consumeItemForCast(user, island) {
  const active = getActiveEffects(user);
  const rodBuff = getRodBuff(user);
  const bait = consumeBaitForCast(user, island || (user && user.currentIsland) || 'Moosewood');
  return {
    luckMult: (active.luck > 0 ? 1.5 : 1) * rodBuff.luck + (bait.luckAdd / 100),
    lureMult: (active.lure > 0 ? 1.3 : 1) * rodBuff.lure,
    xpMult: (active.xp > 0 ? 2 : 1) * rodBuff.xp,
    weightMult: (active.weight > 0 ? 1.2 : 1) * rodBuff.weight,
    moneyMult: (active.money > 0 ? 1.25 : 1) * rodBuff.money,
    baitUsed: bait.used,
    baitMutationBonus: bait.mutationBonus,
    baitFestBonus: bait.festBonus,
  };
}

function getTotalLuck(user) {
  const rod = RODS[user.equippedRod] || RODS['Basic Rod'];
  const weather = getWeather();
  const active = getActiveEffects(user);
  const rodBuff = getRodBuff(user);

  let luck = rod.luck + weather.rarityBoost;
  if (active.luck > 0) luck += 30;
  luck = Math.round(luck * rodBuff.luck);

  return {
    luck,
    rodLuck: rod.luck,
    weatherBoost: weather.rarityBoost,
    potionLuck: active.luck > 0 ? 30 : 0,
    enchantMult: rodBuff.luck,
  };
}

function useItem(user, itemId) {
  const it = user.items.find(i => i.id === itemId);
  if (!it) return false;
  if (it.uses <= 0) return false;
  it.uses -= 1;
  saveData();
  return true;
}

// ─── Рыба ───────────────────────────────────────────────────────────────────
function pickFish(rodName, luckMult, island) {
  const rod = RODS[rodName] || RODS['Basic Rod'];
  const weather = getWeather();

  // Ивентовые рыбы ловятся только на острове Fischmas Village
  // (в FISH у них island === WINTER_EVENT.island, поэтому обычный фильтр ниже сам их и выбирает).
  const rawLuck = rod.luck + weather.rarityBoost + Math.floor((luckMult - 1) * 100);
  const luckBonus = Math.min(rawLuck, 320);
  const lb = luckBonus;

  let available = FISH.filter(f => f.island === island);
  // Megalodon / Ancient Megalodon только во время ивента Megalodon Hunt
  if (!isMegalodonHuntActive()) {
    available = available.filter(f => f.name !== 'Megalodon' && f.name !== 'Ancient Megalodon');
  }
  if (available.length === 0) return null;

  const pool = [];
  for (const f of available) {
    let w = RARITY_WEIGHT[f.rarity] || 1;

    if (f.rarity === 'Rare')      w *= (1 + lb / 140);
    if (f.rarity === 'Epic')      w *= (1 + lb / 85);
    if (f.rarity === 'Legendary') w *= (1 + lb / 55);
    if (f.rarity === 'Mythic')    w *= (1 + lb / 42);
    if (f.rarity === 'Divine')    w *= (1 + lb / 32);
    if (f.rarity === 'Exotic')    w *= (1 + lb / 26);
    if (f.rarity === 'Secret')    w *= (1 + lb / 22);

    if (f.rarity === 'Common') w *= Math.max(0.06, 1 - lb / 220);
    if (f.rarity === 'Uncommon') w *= Math.max(0.22, 1 - lb / 420);

    const count = Math.max(1, Math.round(w));
    for (let i = 0; i < count; i++) pool.push(f);
  }

  return pool[Math.floor(Math.random() * pool.length)];
}

function rollWeight(fish, weightMult) {
  const [min, max] = fish.weight;
  return +((Math.random() * (max - min) + min) * (weightMult || 1)).toFixed(2);
}

let fishCounter = 0;

function makeFish(rodName, effect, island, user) {
  effect = effect || { luckMult: 1, xpMult: 1, weightMult: 1, moneyMult: 1 };
  const base = pickFish(rodName, effect.luckMult, island || 'Moosewood');
  if (!base) return null;

  const weather = getWeather();
  const w = rollWeight(base, (effect.weightMult || 1) + weather.weightBoost);

  const rod = RODS[rodName] || RODS['Basic Rod'];
  const rodBuff = getRodBuff(user || { equippedRod: rodName, rodEnchants: {} });

  let mutations = rollMutation(rodBuff.midasChance || 0);
  const addMutation = (name, multFallback) => {
    if (!name || mutations.some(m => m.name === name)) return;
    const def = getMutation(name);
    mutations.push(def ? { name: def.name, mult: def.mult } : { name, mult: multFallback || 1 });
  };

  if (rodBuff.forceMutation) {
    mutations.push({ name: rodBuff.forceMutation, mult: rodBuff.mutationMult || 1.3 });
  }

  if (rodBuff.abyssalChance > 0 && Math.random() < rodBuff.abyssalChance) {
    mutations.push({ name: 'Abyssal', mult: 3.5 });
  }

  if (rodBuff.electricChance > 0) {
    let chance = rodBuff.electricChance;
    if (weather.name === 'Rain') chance *= 2;
    if (weather.name === 'Stormy') chance *= 3;
    if (Math.random() < chance) {
      mutations.push({ name: 'Electric', mult: 1.45 });
    }
  }

  // Бонус к Shiny / Sparkling от зачарований (Empyrean, Blessed, Northstar, Frostbite...)
  if (rodBuff.shinyChance > 0) {
    if (Math.random() < rodBuff.shinyChance) addMutation('Shiny');
    if (Math.random() < rodBuff.shinyChance) addMutation('Sparkling');
  }

  // Зачарование Sub-Zero: шанс заморозить улов (мутация Frozen)
  if (rodBuff.freezeChance > 0 && Math.random() < rodBuff.freezeChance) {
    addMutation('Frozen');
  }

  // Праздничные мутации от зачарований (Holiday, Ribboned, Santa, Frostbite...)
  if (rodBuff.eventMutationChance > 0 && Math.random() < rodBuff.eventMutationChance) {
    const em = rollEventMutation(rodBuff.eventMutations);
    if (em) addMutation(em.name);
  }

  // Зимний ивент: естественный ролл новогодней мутации (усиливается в Northstar Borealis / наживкой)
  if (isWinterEventActive()) {
    let evChance = WINTER_EVENT.naturalMutationChance;
    if (weather.name === 'Northstar Borealis') evChance *= WINTER_EVENT.stormMutationChanceMult;
    evChance += (effect.baitFestBonus || 0) + (effect.baitMutationBonus || 0);
    if (Math.random() < evChance) {
      const em = rollEventMutation();
      if (em) addMutation(em.name);
    }
  }

  // Родная пассивка ивентовой удочки (Candy Cane / Antler / Gingerbread / Peppermint / Christmas Tree)
  if (rod.eventMutation && Math.random() < (rod.eventMutationChance || 0)) {
    addMutation(rod.eventMutation);
  }

  const mult = mutations.reduce((acc, m) => acc * (m.mult || 1), 1);

  const price = Math.round(base.price * (w / ((base.weight[0] + base.weight[1]) / 2)) * 10 * mult) / 10;

  const mutationNames = mutations.length > 0 ? mutations.map(m => m.name).join(' ') : null;

  const fish = {
    id: ++fishCounter,
    name: base.name,
    rarity: base.rarity,
    weight: w,
    price: Math.max(1, Math.round(price * (effect.moneyMult || 1))),
    mutation: mutationNames || undefined,
    mutationMult: mult !== 1 ? mult : undefined,
  };

  const dupChance = rodBuff.duplicateChance || 0;
  if (dupChance > 0 && Math.random() < dupChance) {
    const dup = { ...fish, id: ++fishCounter };
    if (rodBuff.duplicateMutation) {
      const dupDef = getMutation(rodBuff.duplicateMutation);
      const dupMult = dupDef ? dupDef.mult : (rodBuff.duplicateMutationMult || 2.0);
      dup.mutation = rodBuff.duplicateMutation;
      dup.mutationMult = dupMult;
      dup.price = Math.round(dup.price * dupMult);
    }
    fish._duplicate = dup;
  }

  return fish;
}

// ─── Embed-хелперы ──────────────────────────────────────────────────────────
function castEmbed(session, user) {
  const weather = getWeather();
  const luckInfo = getTotalLuck(user);
  const travelActive = user.travelUntil > Date.now();
  const where = travelActive ? `Ocean (sailing to ${user.travelTarget || 'island'})` : user.currentIsland;

  return new EmbedBuilder()
    .setTitle('🎣 Fishing')
    .setColor(0x00AAFF)
    .setDescription(
      `**Stage: Cast**\n\n` +
      `Press **Cast** to throw your line.\n` +
      `Location: **${where}**\n` +
      (travelActive ? `⛵ You can fish in the Ocean while traveling!\n` : '') +
      `Weather: ${weather.emoji} **${weather.name}**\n` +
      `Luck: **${luckInfo.luck}** (rod ${luckInfo.rodLuck} + weather ${luckInfo.weatherBoost} + potion ${luckInfo.potionLuck}) ×${luckInfo.enchantMult}\n` +
      `Your buttons are personal — no one else can press them.`
    )
    .setFooter({ text: 'Fisch Bot · Stage 1/3' });
}

function shakeEmbed(left = 0) {
  return new EmbedBuilder()
    .setTitle('🎣 Fishing — Shake!')
    .setColor(0xFFAA00)
    .setDescription(
      `**Stage: Shake**\n\n` +
      `Something is nibbling... Press all **Shake** buttons (or type \`!shake\`).\n` +
      `Buttons left: **${left}**\n` +
      `⏱️ You have **10 seconds**.`
    )
    .setFooter({ text: 'Fisch Bot · Stage 2/3' });
}

function biteEmbed(fish, progress = 0, clicksNeeded = 5) {
  const rarity = fish && fish.rarity ? fish.rarity : null;
  const img = (rarity && EXCLAMATION_BY_RARITY[rarity]) || DEFAULT_EXCLAMATION;
  const pct = Math.round(progress * 100);
  const filled = Math.round(progress * 10);
  const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);

  return new EmbedBuilder()
    .setTitle('🎣 Fishing — Reel!')
    .setColor(0xFF0000)
    .setDescription(
      `**Stage: Reel**\n\n` +
      `A fish is on the line! Press **Reel** repeatedly!\n` +
      `Progress: ${bar} **${pct}%** (${clicksNeeded} clicks left)\n` +
      `⏱️ You have **5 seconds**.`
    )
    .setThumbnail(img)
    .setFooter({ text: 'Fisch Bot · Stage 3/3' });
}

// ANSI-цвета для Discord
const ANSI = {
  reset: '\u001b[0m',
  red: '\u001b[0;31m',
  green: '\u001b[0;32m',
  yellow: '\u001b[0;33m',
  blue: '\u001b[0;34m',
  magenta: '\u001b[0;35m',
  cyan: '\u001b[0;36m',
  white: '\u001b[0;37m',
  gray: '\u001b[0;30m',
  orange: '\u001b[0;33m',
  pink: '\u001b[0;35m',
};

// Цвет ANSI по редкости
const RARITY_ANSI = {
  Common: ANSI.gray,
  Uncommon: ANSI.green,
  Rare: ANSI.cyan,
  Epic: ANSI.magenta,
  Legendary: ANSI.orange,
  Mythic: ANSI.pink,
  Divine: ANSI.yellow,
  Secret: ANSI.white,
};

function caughtEmbed(fish, user) {
  const rarityEmoji = {
    Common: '⚪',
    Uncommon: '🟢',
    Rare: '🔵',
    Epic: '🟣',
    Legendary: '🟠',
    Mythic: '🟣',
    Divine: '🟡',
    Secret: '⚫',
  };

  const weightEmoji = fish.weight > 10000 ? '🔴' : '⚖️';

  const embed = new EmbedBuilder()
    .setTitle('🎉 Fish Caught!')
    .setColor(RARITY_COLOR[fish.rarity] || 0x00AAFF)
    .addFields(
      { name: 'Fish', value: `${rarityEmoji[fish.rarity] || '⚪'} **${fish.name}**${fish.mutation ? ` *(${fish.mutation})*` : ''}`, inline: true },
      { name: 'Rarity', value: `${rarityEmoji[fish.rarity] || '⚪'} ${fish.rarity}`, inline: true },
      { name: 'Weight', value: `${weightEmoji} ${fish.weight} kg`, inline: true },
      { name: 'Sell Price', value: `🟢 $${fish.price}`, inline: true },
      { name: 'XP', value: `🔵 +${fish.xp || 0}`, inline: true },
      { name: 'Island', value: `🟢 ${fish.island || '?'}`, inline: true },
      { name: 'Total Caught', value: String(user.stats.caught), inline: true },
      { name: 'Level', value: `🔵 ${user.level} (${user.xp}/${xpForLevel(user.level)} XP)`, inline: true },
    )
    .setFooter({ text: 'Added to your inventory' });

  const thumb = fish.image || (FISH.find(x => x.name === fish.name) || {}).image;
  if (thumb) embed.setThumbnail(thumb);
  return embed;
}

function failedEmbed(reason) {
  return new EmbedBuilder().setTitle('❌ Fish Escaped').setColor(0x888888).setDescription(reason);
}

function inventoryEmbed(user, sortBy, page = 1) {
  const PER_PAGE = 15;
  const sort = sortBy || 'new';
  const MAX_LEN = 1000;
  const cut = (s) => {
    if (!s) return '*(empty)*';
    return s.length > MAX_LEN ? s.slice(0, MAX_LEN - 20) + '\n...' : s;
  };

  let inv = [...user.inventory];
  if (sort === 'rarity') inv.sort((a, b) => RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity]);
  else if (sort === 'price') inv.sort((a, b) => b.price - a.price);
  else inv.reverse();

  const totalFish = inv.length;
  const totalPages = Math.max(1, Math.ceil(totalFish / PER_PAGE));
  page = Math.max(1, Math.min(page, totalPages));
  const start = (page - 1) * PER_PAGE;
  const slice = inv.slice(start, start + PER_PAGE);

  const fishList = slice.length === 0
    ? '*(empty)*'
    : slice.map((f, i) =>
        `${start + i + 1}. **${f.name}**${f.mutation ? ` *(${f.mutation})*` : ''} (${f.rarity}) — ${f.weight} kg — $${f.price}`
      ).join('\n');

  const totalValue = user.inventory.reduce((a, f) => a + f.price, 0);

  const itemStacks = {};
  for (const it of user.items) {
    if (!itemStacks[it.name]) itemStacks[it.name] = { ...it, uses: 0, count: 0 };
    itemStacks[it.name].uses += it.uses;
    itemStacks[it.name].count += 1;
  }

  const itemsList = Object.keys(itemStacks).length === 0
    ? '*(empty)*'
    : cut(Object.values(itemStacks).map(i =>
        `${i.emoji} **${i.name}** ×${i.uses}${i.count > 1 ? ` *(${i.count} stacks)*` : ''}`
      ).join('\n'));

  const baitEntries = Object.entries(user.bait || {}).filter(([, v]) => (v || 0) > 0);
  const baitList = baitEntries.length === 0
    ? '*(empty)*'
    : cut(baitEntries.map(([name, count]) => {
        const b = getBait(name);
        const eq = user.equippedBait === name ? ' ✅ equipped' : '';
        return `${b?.emoji || '🪱'} **${name}** x${count}${eq}`;
      }).join('\n'));

  const rodsList = user.rods.slice(0, 15).map(r => {
    const rod = RODS[r];
    const eq = user.equippedRod === r ? ' ✅' : '';
    return rod ? `• ${rod.name}${eq}` : `• ${r}`;
  }).join('\n') + (user.rods.length > 15 ? `\n...and ${user.rods.length - 15} more` : '');

  return new EmbedBuilder()
    .setTitle(`🎒 Inventory — page ${page}/${totalPages}${sortBy ? ` (sorted: ${sort})` : ''}`)
    .setColor(0x00AAFF)
    .addFields(
      { name: '💰 Money', value: `$${user.money}`, inline: true },
      { name: '🏝️ Island', value: user.currentIsland, inline: true },
      { name: '🎣 Rod', value: user.equippedRod || 'Basic Rod', inline: true },
      { name: '⭐ Level', value: `${user.level} (${user.xp}/${xpForLevel(user.level)})`, inline: true },
      { name: '🐟 Fish', value: `${totalFish} (page ${page}/${totalPages})`, inline: true },
      { name: '💵 Value', value: `$${totalValue}`, inline: true },
      { name: 'Rods', value: rodsList || 'Basic Rod' },
      { name: 'Items', value: itemsList || '*(empty)*' },
      { name: 'Baits', value: baitList || '*(empty)*' },
      { name: `Fish (page ${page}/${totalPages})`, value: fishList || '*(empty)*' },
    );
}

function inventoryButtons(userId, page, totalPages, sort) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`invpage:${userId}:prev:${sort}:${page}`)
      .setLabel('◀')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 1),
    new ButtonBuilder()
      .setCustomId(`invpage:${userId}:next:${sort}:${page}`)
      .setLabel('▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= totalPages),
  );
}

function rodsEmbed(user, page = 0) {
  const all = Object.values(RODS).filter(r => !QUEST_RODS.includes(r.name) || user.rods.includes(r.name));
  const totalPages = all.length;
  const rod = all[page % totalPages] || all[0];
  if (!rod) return null;

  const owned = new Set(user.rods);
  const isOwned = owned.has(rod.name);
  const isEquipped = user.equippedRod === rod.name;
  const enchId = user.rodEnchants && user.rodEnchants[rod.name];
  const ench = enchId ? ROD_ENCHANTS[enchId] : null;
  const enchStr = ench ? `${ench.emoji} *${ench.name}* — ${ench.desc}` : 'No enchant';

  const embed = new EmbedBuilder()
    .setTitle(`🎣 ${rod.name}`)
    .setColor(0x00AAFF)
    .setDescription(rod.desc)
    .addFields(
      { name: 'Price', value: isOwned ? 'Owned' : `$${rod.price}`, inline: true },
      { name: 'Lure', value: `${rod.lure}%`, inline: true },
      { name: 'Luck', value: `${rod.luck}%`, inline: true },
      { name: 'Progress', value: `×${rod.progress || 1}`, inline: true },
      { name: 'Max Weight', value: `${rod.weight} kg`, inline: true },
      { name: 'XP Mult', value: `×${rod.xpMult || 1}`, inline: true },
      { name: 'Enchant', value: enchStr, inline: true },
      { name: 'Status', value: (isEquipped ? '✅ Equipped' : isOwned ? 'Owned' : 'Not owned'), inline: true },
      { name: 'Page', value: `${page + 1}/${totalPages}`, inline: true },
    )
    .setFooter({ text: 'Use ◀ / ▶ to browse rods OR `!page <number>`' });

  if (rod.image) embed.setThumbnail(rod.image);
  return embed;
}

const RODBOOK_ALL_PER_PAGE = 5;

function getRodbookGroups() {
  const all = Object.values(RODS);
  const eventRods = all.filter(r => r.eventMutation);
  const regular = all.filter(r => !r.eventMutation);
  const starter = regular.filter(r => r.price < 5000);
  const mid = regular.filter(r => r.price >= 5000 && r.price <= 100000);
  const endgame = regular.filter(r => r.price > 100000);
  return [
    { name: 'Starter', rods: starter },
    { name: 'Mid', rods: mid },
    { name: 'Endgame', rods: endgame },
    { name: 'Fischmas Event', rods: eventRods },
  ].filter(g => g.rods.length > 0);
}

function rodbookEmbed(page = 1) {
  const groups = getRodbookGroups();
  const allRods = Object.values(RODS);
  const totalGroups = groups.length;
  const allPages = Math.max(1, Math.ceil(allRods.length / RODBOOK_ALL_PER_PAGE));
  const totalPages = totalGroups + allPages;

  page = Math.max(1, Math.min(page, totalPages));

  if (page <= totalGroups) {
    const g = groups[page - 1];
    const lines = g.rods.map(rod =>
      `**${rod.name}**\n` +
      `• Price: $${rod.price}\n` +
      `• Lure: ${rod.lure}% | Luck: ${rod.luck}% | Progress: ×${rod.progress || 1}\n` +
      `• Max Weight: ${rod.weight} kg | XP Mult: ×${rod.xpMult || 1}\n` +
      `*${rod.desc}*`
    ).join('\n\n');

    return new EmbedBuilder()
      .setTitle(`📚 Rodbook — ${g.name} (${page}/${totalPages})`)
      .setColor(0x00AAFF)
      .setDescription(lines || '*(empty)*')
      .setFooter({ text: 'Use ◀ / ▶ to browse rods' });
  }

  const allPage = page - totalGroups;
  const start = (allPage - 1) * RODBOOK_ALL_PER_PAGE;
  const slice = allRods.slice(start, start + RODBOOK_ALL_PER_PAGE);

  const lines = slice.map(rod =>
    `**${rod.name}**\n` +
    `• Price: $${rod.price}\n` +
    `• Lure: ${rod.lure}% | Luck: ${rod.luck}% | Progress: ×${rod.progress || 1}\n` +
    `• Max Weight: ${rod.weight} kg | XP Mult: ×${rod.xpMult || 1}\n` +
    `*${rod.desc}*`
  ).join('\n\n');

  return new EmbedBuilder()
    .setTitle(`📚 Rodbook — All ${allPage}/${allPages} (${page}/${totalPages})`)
    .setColor(0x00AAFF)
    .setDescription(lines || '*(empty)*')
    .setFooter({ text: 'Use ◀ / ▶ to browse rods' });
}

function rodbookButtons(userId, page, totalPages) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`rodbookpage:${userId}:prev:${page}`)
      .setLabel('◀')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 1),
    new ButtonBuilder()
      .setCustomId(`rodbookpage:${userId}:next:${page}`)
      .setLabel('▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= totalPages),
  );
}

function getRodbookTotalPages() {
  const groups = getRodbookGroups();
  const allPages = Math.max(1, Math.ceil(Object.keys(RODS).length / RODBOOK_ALL_PER_PAGE));
  return groups.length + allPages;
}

function questsEmbed(user) {
  const lines = Object.values(QUESTS).map(q => {
    if (q.type === 'multistage' || Array.isArray(q.stages)) {
      const s = user.quests[q.id] || { stage: 0, completed: false, claimed: false };
      const total = q.stages ? q.stages.length : 0;
      const stage = Math.min(s.stage || 0, total);
      const status = s.claimed
        ? '✅ Claimed'
        : s.completed
          ? '🎁 Ready to claim'
          : `Stage ${Math.min(stage + 1, total)}/${total}`;
      return `**${q.name}** — ${q.desc}\n` +
        `Status: ${status}\n` +
        `Reward: **${q.rewardRod}**${q.finalCost ? ` (final fee $${q.finalCost})` : ''} — claim at the island NPC with \`!quest\``;
    }
    const s = user.quests[q.id] || { progress: 0, completed: false, claimed: false };
    const status = s.claimed ? '✅ Claimed' : s.completed ? '🎁 Ready to claim' : `${s.progress || 0}/${q.target}`;
    return `**${q.name}** — ${q.desc}\n` +
      `Status: ${status}\n` +
      `Reward: $${q.rewardMoney}, ${q.rewardXP} XP${q.rewardRod ? `, **${q.rewardRod}**` : ''}`;
  }).join('\n\n');

  return new EmbedBuilder()
    .setTitle('📜 Quests')
    .setColor(0x00AAFF)
    .setDescription(lines)
    .setFooter({ text: 'Use `!claim <quest id>`, exp: `!claim q1`. Multi-stage quests: `!quest` on the island.' });
}

function infoEmbed() {
  return new EmbedBuilder()
    .setTitle('ℹ️ Fisch Bot — Info')
    .setColor(0x00AAFF)
    .setDescription(
      'A Discord fishing mini-game inspired by Roblox Fisch.\n\n' +
      '**Private Channel**\n' +
      '`!createprivate` — create private channel\n' +
      '`!deleteprivate` — delete it (needs `!confirm`)\n' +
      '`!confirm` — confirm action\n' +
      '`!cancel` — cancel action / fishing / autocast / autofind\n\n' +
      '**Fishing**\n' +
      '`!cast` / `!c` — start fishing\n' +
      '`!shake` / `!s` — set hook\n' +
      '`!reel` / `!r` — reel in\n' +
      '`!f` / `!focus` — resend current stage\n' +
      '`!autocast` — auto-fish 1h ($30,000)\n' +
      '`!caststats` — autocast stats\n' +
      '`!cooldown` — current cast cooldown\n\n' +
      '**Inventory & Money**\n' +
      '`!inventory [sort] [page]` — paginated inventory (sort: new/rarity/price)\n' +
      '`!balance` — money & Peppermints\n' +
      '`!sell` — sell a fish (menu)\n' +
      '`!sellall` — sell all fish (confirm)\n' +
      '`!items` — show items\n' +
      '`!useitem <name> [count]` — use potion/crate\n' +
      '`!useallitems [all|name]` — use all (confirm)\n' +
      '`!activepotions` — show active potion timers\n' +
      '`!bait` — view/craft/equip bait (`!bait craft <name> [count]`, `!bait use/none`)\n' +
      '`!buybaitcrate [count]` — buy Bait Crate ($350)\n' +
      '`!opencrate [count]` — open Bait Crates\n\n' +
      '**Rods**\n' +
      '`!rods` — view/buy/equip rods (paginated)\n' +
      '`!page <number>` — jump to rod page\n' +
      '`!equip <rod>` — equip owned rod\n' +
      '`!enchant <rod>` — enchant rod (needs Enchant Relic)\n' +
      '`!reenchant <rod>` — re-enchant rod (needs Enchant Relic)\n' +
      '`!enchants` — list all rod enchantments\n' +
      '`!mastery [rod]` — rod mastery progress & bonus\n\n' +
      '**Items**\n' +
      '`!finditem` — search item (5s cd)\n' +
      '`!autofinditems` — auto-find items 1h ($10,000)\n' +
      '`!totems` — view/use/buy totems (`!totem use <name>`, `!totem shop`, `!totem buy <name>`)\n\n' +
      '**Quests**\n' +
      '`!quests` — show global quests\n' +
      '`!claim <id>` — claim completed quest\n' +
      '`!quest` — list island quests\n' +
      '`!quest <number>` — accept/complete island quest\n\n' +
      '**Islands & Boats**\n' +
      '`!islands` — list islands (with travel menu)\n' +
      '`!unlock <island>` — unlock island for money\n' +
      '`!travel <island>` — travel to island\n' +
      '`!boats` — buy/equip boats\n' +
      '`!merlin` — Merlin\'s shop on Sunstone Island (Luck Potions & Enchant Relics)\n' +
      '`!merlin buy <luck|relic> [count]` — buy from Merlin\n\n' +
      '**Fischmas Winter Event**\n' +
      '`!event` — event hub, weather & quest list\n' +
      '`!event <number|npc>` — accept / hand in an event quest\n' +
      '`!elf [number]` — elf NPC quests (Tom, Ben, Station, Cargo)\n' +
      '`!gingerbread [number]` — Gingerbread Town quests\n' +
      '`!advent` — daily Advent Calendar gift (money, XP, Peppermints)\n' +
      '`!pepshop` — Peppermint Shop (buy rods for 🍬 Peppermints)\n' +
      '`!pepshop buy <number|name>` — buy from Peppermint Shop\n' +
      '`!event fish|mutations|rods|weather` — event info\n\n' +
      '**Extras**\n' +
      '`!daily` — daily reward\n' +
      '`!fishbook` — collection (paginated)\n' +
      '`!rodbook` — all rods with stats (paginated)\n' +
      '`!weather` — current weather\n' +
      '`!time` — world time (day/night)\n' +
      '`!aquarium` — aquarium\n' +
      '`!trade` — trade menu\n' +
      '`!accepttrade <id>` — accept trade\n' +
      '`!guild` — guild info/bank\n' +
      '`!craft` — craft rods\n' +
      '`!tournament` — 30-min tournament\n' +
      '`!menu` — quick command menu\n\n' +
      '**Leaderboard & Progress**\n' +
      '`!top [money|fish|earned|level]`\n' +
      '`!achievements` (`!ach`) — achievements & rewards (`!ach claim <id>` / `!ach claimall`)\n' +
      '`!contracts` — daily fishing contracts (`!contracts claim <1|2|3|all>`)\n\n' +
      '**Updates**\n' +
      '`!changelog` — update history (paginated)\n\n' +
      '**Settings**\n' +
      '`!lang [en|ru|es|pt]` — change language / сменить язык / cambiar idioma / mudar idioma\n' +
      '`!tip on/off` — enable/disable reminder tips'
    );
}

function topEmbed(sortBy) {
  const users = Object.entries(data.users);
  if (users.length === 0) {
    return new EmbedBuilder().setTitle('🏆 Leaderboard').setColor(0x00AAFF).setDescription('No players yet.');
  }

  let sorted, title;
  if (sortBy === 'fish') {
    sorted = users.sort((a, b) => (b[1].stats.caught || 0) - (a[1].stats.caught || 0));
    title = '🏆 Top — Fish Caught';
  } else if (sortBy === 'earned') {
    sorted = users.sort((a, b) => (b[1].stats.totalEarned || 0) - (a[1].stats.totalEarned || 0));
    title = '🏆 Top — Total Earned';
  } else if (sortBy === 'level') {
    sorted = users.sort((a, b) => (b[1].level || 1) - (a[1].level || 1));
    title = '🏆 Top — Level';
  } else {
    sorted = users.sort((a, b) => (b[1].money || 0) - (a[1].money || 0));
    title = '🏆 Top — Money';
  }

  const lines = sorted.slice(0, 10).map(([id, u], i) => {
    const name = `<@${id}>`;
    if (sortBy === 'fish') return `${i + 1}. ${name} — **${u.stats.caught || 0}** fish`;
    if (sortBy === 'earned') return `${i + 1}. ${name} — **$${u.stats.totalEarned || 0}** earned`;
    if (sortBy === 'level') return `${i + 1}. ${name} — **Lv. ${u.level || 1}**`;
    return `${i + 1}. ${name} — **$${u.money || 0}**`;
  }).join('\n');

  return new EmbedBuilder().setTitle(title).setColor(0x00AAFF).setDescription(lines || 'No data.');
}

const FISHBOOK_ALL_PER_PAGE = 15;

function getFishbookGroups() {
  const groups = [];
  for (const island of Object.keys(ISLANDS)) {
    const list = FISH.filter(f => f.island === island);
    if (list.length > 0) groups.push({ name: island, fish: list });
  }
  // Ocean — special location (fishing while traveling) (fallback if not in ISLANDS)
  if (!ISLANDS.Ocean) {
    const ocean = FISH.filter(f => f.island === 'Ocean');
    if (ocean.length > 0) groups.push({ name: 'Ocean', fish: ocean });
  }
  return groups;
}

function fishbookEmbed(user, page = 1) {
  const groups = getFishbookGroups();
  const allFish = FISH;
  const totalGroups = groups.length;

  // Страницы: 1..totalGroups — по островам, следующие — "All" по 15 рыб
  const allPages = Math.max(1, Math.ceil(allFish.length / FISHBOOK_ALL_PER_PAGE));
  const totalPages = totalGroups + allPages;

  page = Math.max(1, Math.min(page, totalPages));

  const caught = Object.keys(user.fishbook || {}).length;
  const total = FISH.length;

  if (page <= totalGroups) {
    const g = groups[page - 1];
    const lines = g.fish.map(f => {
      const c = (user.fishbook && user.fishbook[f.name]) || 0;
      return `${c > 0 ? '✅' : '❌'} **${f.name}** (${f.rarity}) — ×${c}`;
    }).join('\n');

    return new EmbedBuilder()
      .setTitle(`📖 Fishbook — ${g.name} (${page}/${totalPages})`)
      .setColor(0x00AAFF)
      .setDescription(`Collected **${caught}/${total}** fish.\n\n${lines}`)
      .setFooter({ text: 'Use ◀ / ▶ to browse fishbook' });
  }

  const allPage = page - totalGroups;
  const start = (allPage - 1) * FISHBOOK_ALL_PER_PAGE;
  const slice = allFish.slice(start, start + FISHBOOK_ALL_PER_PAGE);

  const lines = slice.map(f => {
    const c = (user.fishbook && user.fishbook[f.name]) || 0;
    return `${c > 0 ? '✅' : '❌'} **${f.name}** (${f.rarity}, ${f.island}) — ×${c}`;
  }).join('\n');

  return new EmbedBuilder()
    .setTitle(`📖 Fishbook — All ${allPage}/${allPages} (${page}/${totalPages})`)
    .setColor(0x00AAFF)
    .setDescription(`Collected **${caught}/${total}** fish.\n\n${lines}`)
    .setFooter({ text: 'Use ◀ / ▶ to browse fishbook' });
}

function fishbookButtons(userId, page, totalPages) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`fishbookpage:${userId}:prev:${page}`)
      .setLabel('◀')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 1),
    new ButtonBuilder()
      .setCustomId(`fishbookpage:${userId}:next:${page}`)
      .setLabel('▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= totalPages),
  );
}

function getFishbookTotalPages() {
  const groups = getFishbookGroups();
  const allPages = Math.max(1, Math.ceil(FISH.length / FISHBOOK_ALL_PER_PAGE));
  return groups.length + allPages;
}

// ─── Достижения ─────────────────────────────────────────────────────────────
function countCaughtByRarity(user, rarity) {
  let total = 0;
  for (const f of FISH) {
    if (f.rarity !== rarity) continue;
    total += (user.fishbook && user.fishbook[f.name]) || 0;
  }
  return total;
}

function islandBestiaryProgress(user, island) {
  const list = FISH.filter(f => f.island === island);
  const caught = list.filter(f => ((user.fishbook && user.fishbook[f.name]) || 0) > 0).length;
  return { caught, total: list.length, complete: list.length > 0 && caught === list.length };
}

function buildAchievements() {
  const list = [
    { id: 'secret_1',   name: 'Secret Hunter',    emoji: '🗝️', desc: 'Catch 1 Secret fish',   type: 'catch_rarity', rarity: 'Secret', count: 1,  rewardMoney: 5000,  rewardPeppermints: 100 },
    { id: 'secret_5',   name: 'Secret Collector', emoji: '🔱', desc: 'Catch 5 Secret fish',   type: 'catch_rarity', rarity: 'Secret', count: 5,  rewardMoney: 25000, rewardPeppermints: 300 },
    { id: 'mythic_1',   name: 'Mythic Moment',    emoji: '🌟', desc: 'Catch 1 Mythic fish',   type: 'catch_rarity', rarity: 'Mythic', count: 1,  rewardMoney: 3000,  rewardPeppermints: 50 },
    { id: 'mythic_10',  name: 'Mythic Hunter',    emoji: '✨', desc: 'Catch 10 Mythic fish',  type: 'catch_rarity', rarity: 'Mythic', count: 10, rewardMoney: 15000, rewardPeppermints: 200 },
    { id: 'mythic_50',  name: 'Mythic Master',    emoji: '💫', desc: 'Catch 50 Mythic fish',  type: 'catch_rarity', rarity: 'Mythic', count: 50, rewardMoney: 75000, rewardPeppermints: 800 },
    { id: 'legendary_10', name:'Legendary Angler', emoji:'🏆', desc:'Catch 10 Legendary fish', type:'catch_rarity', rarity:'Legendary', count:10, rewardMoney: 5000, rewardPeppermints: 80 },
    { id: 'legendary_50', name:'Legendary Master', emoji:'👑', desc:'Catch 50 Legendary fish', type:'catch_rarity', rarity:'Legendary', count:50, rewardMoney: 30000, rewardPeppermints: 400 },
  ];
  // Bestiary completion per island (including Ocean)
  const islands = [...Object.keys(ISLANDS), 'Ocean'];
  for (const isl of islands) {
    const total = FISH.filter(f => f.island === isl).length;
    if (total === 0) continue;
    const id = 'bestiary_' + isl.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    list.push({
      id,
      name: `${isl} Bestiary`,
      emoji: '📖',
      desc: `Catch every fish on ${isl} (${total} fish)`,
      type: 'bestiary',
      island: isl,
      count: total,
      rewardMoney: Math.max(2000, total * 400),
      rewardPeppermints: Math.max(30, total * 10),
    });
  }
  return list;
}

function getAchievementProgress(user, ach) {
  if (ach.type === 'catch_rarity') {
    const have = countCaughtByRarity(user, ach.rarity);
    return { have, need: ach.count, done: have >= ach.count };
  }
  if (ach.type === 'bestiary') {
    const p = islandBestiaryProgress(user, ach.island);
    return { have: p.caught, need: p.total, done: p.complete };
  }
  return { have: 0, need: ach.count || 1, done: false };
}

function achievementRewardText(ach) {
  const parts = [];
  if (ach.rewardMoney) parts.push(`$${ach.rewardMoney}`);
  if (ach.rewardPeppermints) parts.push(`🍬 ${ach.rewardPeppermints} Peppermints`);
  if (ach.rewardRod) parts.push(`🎣 ${ach.rewardRod}`);
  return parts.join(', ') || '—';
}

function achievementsEmbed(user, page = 1) {
  const all = buildAchievements();
  const perPage = 10;
  const totalPages = Math.max(1, Math.ceil(all.length / perPage));
  page = Math.max(1, Math.min(page, totalPages));
  const slice = all.slice((page - 1) * perPage, page * perPage);
  const lines = slice.map(ach => {
    const p = getAchievementProgress(user, ach);
    const claimed = !!(user.achievements && user.achievements.claimed && user.achievements.claimed[ach.id]);
    const status = claimed ? '✅ Claimed' : p.done ? '🎁 Ready' : `🔒 ${p.have}/${p.need}`;
    return `${ach.emoji} **${ach.name}** — ${ach.desc}\n${status} • Reward: ${achievementRewardText(ach)} • id: \`${ach.id}\``;
  }).join('\n\n');
  return new EmbedBuilder()
    .setTitle(`🏅 Achievements (${page}/${totalPages})`)
    .setColor(0xFFD166)
    .setDescription(lines + '\n\nUse `!ach claim <id>` to claim a reward, or `!ach claimall` for all ready rewards.')
    .setFooter({ text: 'Catch fish, complete bestiaries, earn rewards' });
}

// ─── Лавка за Peppermints (Fischmas) ─────────────────────────────────────────
const PEPPERMINT_SHOP = [
  { key: 'candycane',     name: 'Candy Cane Rod',    cost: 150,  type: 'rod',  desc: 'Festive (2.4×) passive rod.' },
  { key: 'antler',        name: 'Antler Rod',        cost: 300,  type: 'rod',  desc: 'Jolly (2.2×) passive rod.' },
  { key: 'gingerbread',   name: 'Gingerbread Rod',   cost: 600,  type: 'rod',  desc: 'Gingerbread (5×) passive rod.' },
  { key: 'peppermintrod', name: 'Peppermint Rod',    cost: 800,  type: 'rod',  desc: 'Peppermint (5×) passive rod.' },
  { key: 'christmastree', name: 'Christmas Tree Rod',cost: 1500, type: 'rod',  desc: 'Merry (5×) passive rod.' },
  { key: 'northstarrod',  name: 'North-Star Rod',    cost: 2500, type: 'rod',  desc: 'Premium Fischmas rod with Northstar (10×) passive.' },
];

function getPepShopItem(key) {
  const raw = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return PEPPERMINT_SHOP.find(i => i.key === raw || i.name.toLowerCase().replace(/[^a-z0-9]/g, '') === raw)
    || PEPPERMINT_SHOP.find(i => i.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(raw) || raw.includes(i.key));
}

function peppermintShopEmbed(user) {
  const lines = PEPPERMINT_SHOP.map((it, i) => {
    const owned = it.type === 'rod' && user.rods.includes(it.name) ? ' ✅ owned' : '';
    return `**${i + 1}.** ${it.name} — 🍬 **${it.cost}**${owned}\n*${it.desc}*`;
  }).join('\n\n');
  return new EmbedBuilder()
    .setTitle('🍬 Peppermint Shop (Fischmas)')
    .setColor(0xE63946)
    .setDescription(
      `Spend your **Peppermints** on Fischmas rods.\n\n` +
      `Balance: 🍬 **${user.peppermints || 0}** Peppermints\n\n` +
      `${lines}\n\n` +
      `Buy with \`!pepshop buy <number|name>\` or use the menu below.`
    )
    .setThumbnail(IMG.NorthStarRod);
}

function peppermintShopComponents(userId) {
  const options = PEPPERMINT_SHOP.map(it => ({
    label: `${it.name} — ${it.cost} Peppermints`,
    description: it.desc.slice(0, 100),
    value: it.key,
  }));
  return [new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pepshopbuy:${userId}`)
      .setPlaceholder('Buy with Peppermints...')
      .addOptions(options)
  )];
}

function buyPeppermintItem(user, item) {
  if (!item) return { ok: false, reason: 'Item not found.' };
  const cost = item.cost;
  const have = user.peppermints || 0;
  if (have < cost) return { ok: false, reason: `Not enough Peppermints. Need 🍬 **${cost}**, you have 🍬 **${have}**.` };
  if (item.type === 'rod') {
    if (user.rods.includes(item.name)) return { ok: false, reason: `You already own **${item.name}**.` };
    user.peppermints = have - cost;
    user.rods.push(item.name);
    saveData();
    return { ok: true, text: `Bought **${item.name}** for 🍬 **${cost}** Peppermints! (left: 🍬 **${user.peppermints}**)` };
  }
  return { ok: false, reason: 'Unsupported item.' };
}

// ─── Чейнджлог обновлений ────────────────────────────────────────────────────
const CHANGELOG = [
  {
    version: 'v2.6.0',
    date: '2026-12-30',
    title: 'Totems, Bait Crates, Megalodon Hunt & Exotic Balance',
    changes: [
      '🗿 **Totems:** find (rare), fish (very rare), or buy at island totem shops. Activate with `!totem use <name>`. Includes Day/Night totems, weather totems, and Luck/Lure/Progress totems. (`!totems`, `!totem shop/buy/use`)',
      '📦 **Bait Crates:** buy with `!buybaitcrate [count]` ($350) or find them; open with `!useitem baitcrate` for random bait.',
      '🦈 **Megalodon Hunt world event:** Megalodon & Ancient Megalodon are now catchable only during a random hunt event (announced in chat). Status shown in `!weather` / `!time`.',
      '🌊 **Ocean travel:** Ocean is now a selectable island (`!travel Ocean`) and still works for fishing while traveling.',
      '🔕 **Tip toggle:** `!tip on/off` to enable/disable reminder tips.',
      '✨ **New rarity: Exotic** + new Exotic fish added to endgame islands (Ocean, Ancient Isle, The Depths, Desolate Deep, Keepers Altar, Atlantis, Nevermoor).',
      '⚖️ **Luck balance:** high-luck rods now roll Epic/Legendary/Mythic/Divine/Exotic/Secret more consistently (less Rare-only spam at 300+ luck).',
    ],
  },
  {
    version: 'v2.5.0',
    date: '2026-12-30',
    title: 'Daily Contracts, Rod Mastery & Startup Notify',
    changes: [
      '📜 **Daily contracts (`!contracts`)** — 3 daily fishing contracts (catch fish/rarity/island/Ocean/Fischmas) with money + 🍬 Peppermints rewards. Claim with `!contracts claim <1|2|3|all>`.',
      '🎣 **Rod Mastery (`!mastery [rod]`)** — each rod gains mastery from catches (Lv1-Lv5: Trained→Mastered) with small luck/lure bonuses applied automatically.',
      '✅ **Startup notification** — on bot restart/startup it sends a "bot successfully launched" embed to the last active channel.',
      '🧩 Integrated mastery/contract progress into catches (including autocast).',
    ],
  },
  {
    version: 'v2.4.0',
    date: '2026-12-30',
    title: 'Ocean Travel Fishing, Bait, Achievements & Smart Reminders',
    changes: [
      '🌊 **Ocean + fishing while traveling:** during `!travel` you can now `!cast` and fish in the **Ocean** (free, always available). Added 12 Ocean fish (Cod, Haddock, Amberjack, Halibut, Sailfish, Flying Fish, Swordfish, Bluefin Tuna, Dolphin, Sawfish, Oarfish, Colossal Squid).',
      '🪱 **Bait system (idea implemented):** craft bait from fish (`!bait craft <name>`), equip it (`!bait use <name>`), and get a bonus on your next catch (luck / festive mutation chance). Recipes: Worm, Shrimp, Fish, Holy, Festive, Ocean bait.',
      '🏅 **Achievements:** `!achievements` / `!ach` — rewards for catching Secret/Mythic/Legendary fish (milestones) and for completing full island bestiaries (including Ocean). Claim with `!ach claim <id>` or `!ach claimall`.',
      '💡 **Smarter reminders:** new players (<2h playtime) get reminders every 1 minute, active players (2h+) every 15 minutes (channel reminder loop, interval-gated).',
      '📋 Updated `!info`/menu/islands text (Ocean note) and fishbook group for Ocean.',
    ],
  },
  {
    version: 'v2.3.0',
    date: '2026-12-30',
    title: 'Enchantments List, Reminders & Languages',
    changes: [
      '🔮 **`!enchants`** — shows every rod enchantment, its effect and emoji in one list.',
      '💡 **Periodic reminders** in chat (every 30 min) with helpful tips (travel, Fischmas Village, Merlin, enchants, Peppermint Shop, daily/advent, quests, weather).',
      '🌐 **Language setting:** `!lang [en|ru|es|pt]` — supports English, Русский, Español and Português (saved per player). Key commands/reminders are localized.',
      '📋 Menu/info updated with Enchants and Language.',
    ],
  },
  {
    version: 'v2.2.0',
    date: '2026-12-30',
    title: 'Peppermints Currency & Peppermint Shop',
    changes: [
      '🍬 **New currency: Peppermints** — a separate Fischmas currency (shown in `!balance`).',
      '🎣 **Peppermint Shop** (`!pepshop` / `!peppermintshop`, also menu): buy Fischmas rods for Peppermints — Candy Cane Rod (150), Antler Rod (300), Gingerbread Rod (600), Peppermint Rod (800), Christmas Tree Rod (1500) and the new **North-Star Rod** (2500, Northstar 10× passive).',
      '🎁 Earn Peppermints from: Fischmas NPC quest rewards, the daily `!advent` calendar (30–75), and catching Fischmas event fish on **Fischmas Village** (+2–5 per catch).',
      '🧭 New command: `!pepshop buy <number|name>` (or use the select menu).',
    ],
  },
  {
    version: 'v2.1.0',
    date: '2026-12-30',
    title: 'Fischmas Village, Merlin\'s Shop & Changelog',
    changes: [
      '🏝️ **New island: Fischmas Village** — a separate event island, free and already unlocked for everyone. Use `!travel Fischmas Village` (or pick it in `!islands`).',
      '🐟 **All 9 Fischmas fish now live on Fischmas Village** — Mistletoe Minnow, Frozen Pike, Candy Cane Carp, Snowfish, Ornament Fish, Mistletoe Mullet, Santa Pufferfish, Santa Salmon and Olmdeer. Regular islands are back to their normal fish pools.',
      '🎄 On Fischmas Village the `!quest` command points to the festive NPCs (`!event`, `!elf`, `!gingerbread`).',
      '🧙 **Merlin\'s Shop** on Sunstone Island: `!merlin` opens his shop with a buy menu. He sells 🍀 **Luck Potions** (×1 — $1,500, ×3 — $4,000, ×10 — $12,000) and 🔮 **Enchant Relics** (×1 — $11,000, ×2 — $20,000, ×5 — $48,000, ×10 — $94,000, ×25 — $225,000, ×50 — $440,000). Text shortcut: `!merlin buy <luck|relic> [count]`.',
      '📜 **`!changelog`** — paginated update history with ◀ / ▶ buttons.',
      '🌟 **Northstar Borealis** weather now boosts rare fish and festive mutation chance (event fish are tied to Fischmas Village, not the weather).',
    ],
  },
  {
    version: 'v2.0.0',
    date: '2026-12-30',
    title: 'Fischmas Winter Event',
    changes: [
      '🎄 **Fischmas event**: 12 NPC quests with dialogue and art — elves (Tom Elf, Ben Elf, Station Elf, Cargo Elf), Gingerbread Town (Crumbs McGee, Cinnamon Cindy, Molasses Molly, Gingerbread Man, Mayor Molasses), Mistletoe Max, Mrs. Mittens and Santa\'s 3-stage questline.',
      '🐟 9 event fish with wiki artwork; 🎣 5 event rods as quest rewards: Candy Cane Rod, Antler Rod, Gingerbread Rod, Peppermint Rod, Christmas Tree Rod.',
      '✨ 12 festive mutations: Frozen, Festive, Jolly, Gingerbread, Peppermint, Merry, Baubled, Ribboned, Holly, Holiday, Jingle Bell and Northstar.',
      '🔮 6 new enchantments: Sub-Zero, Holiday, Northstar, Ribboned, Santa and Frostbite. Fixed Empyrean\'s Shiny/Sparkling chance and added progress/duplicate-mutation support.',
      '🌟 New weather: Northstar Borealis. Commands: `!event [number|npc]`, `!event fish|mutations|rods|weather`, `!elf [n]`, `!gingerbread [n]`, `!advent` (daily gift).',
      '🖼️ Every fish and rod now has a working wiki image (225 verified URLs), including the previously missing fish and the Flimsy Rod render for Basic Rod.',
    ],
  },
  {
    version: 'v1.0.0',
    date: '2026-12-30',
    title: 'Islands & Quests Expansion',
    changes: [
      '🏝️ 3 new islands: **Sunstone Island** (Merlin, Nate\'s Cave), **Atlantis** (Poseidon\'s trials) and **Nevermoor** (Yorick\'s trials).',
      '🎣 5 new rods: Nates Blade, Tempest Rod, Poseidon Rod, Zeus Rod and Rod of Nevermoor.',
      '📜 10 new island quests, including 6 multi-stage questlines (q11–q16) with staged turn-ins and rod rewards.',
      '🧩 Multi-stage quest helper system, updated `!quest` / `!claim`, `!quests` embed, fishbook and rodbook groups for the new content.',
    ],
  },
];

function getChangelogTotalPages() {
  return Math.max(1, CHANGELOG.length);
}

function changelogEmbed(page = 1) {
  const total = CHANGELOG.length;
  page = Math.max(1, Math.min(page, total));
  const e = CHANGELOG[page - 1];
  return new EmbedBuilder()
    .setTitle(`📜 Changelog — ${e.version}: ${e.title} (${page}/${total})`)
    .setColor(0x9B59B6)
    .setDescription(`**${e.title}** • ${e.date}\n\n${e.changes.map(c => `• ${c}`).join('\n')}`)
    .setFooter({ text: 'Use ◀ / ▶ to browse updates' });
}

function changelogButtons(userId, page, totalPages) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`changelogpage:${userId}:prev:${page}`)
      .setLabel('◀')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 1),
    new ButtonBuilder()
      .setCustomId(`changelogpage:${userId}:next:${page}`)
      .setLabel('▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= totalPages),
  );
}

function aquariumEmbed(user) {
  const inv = user.inventory;
  if (inv.length === 0) {
    return new EmbedBuilder().setTitle('🐠 Aquarium').setColor(0x00AAFF).setDescription('Your aquarium is empty.');
  }
  const lines = inv.slice(0, 20).map(f =>
    `• **${f.name}**${f.mutation ? ` *(${f.mutation})*` : ''} — ${f.weight} kg — ${f.rarity}`
  ).join('\n');
  return new EmbedBuilder()
    .setTitle('🐠 Aquarium')
    .setColor(0x00AAFF)
    .setDescription(`You have **${inv.length}** fish:\n\n${lines}`);
}

function weatherEmbed() {
  const w = getWeather();
  const hunt = getWorldEventStatus();
  const huntLine = hunt.active
    ? `\n🦈 **Megalodon Hunt active!** (${Math.ceil(hunt.msLeft / 60000)} min left) — Megalodon & Ancient Megalodon can be caught at Ancient Isle.`
    : `\n🦈 Megalodon Hunt: not active (Megalodon/Ancient Megalodon only during the hunt).`;
  return new EmbedBuilder()
    .setTitle('🌦️ Weather & World')
    .setColor(0x00AAFF)
    .setDescription(
      `Current weather: ${w.emoji} **${w.name}**\n` +
      `• Rarity boost: **+${w.rarityBoost}**\n` +
      `• Weight boost: **+${Math.round(w.weightBoost * 100)}%**\n` +
      `• ${w.desc}\n\n` +
      `Time: **${getWorldTime() === 'Day' ? '☀️ Day' : '🌙 Night'}**` +
      huntLine
    );
}

// ─── Кнопки ─────────────────────────────────────────────────────────────────
function castButtons(userId, channelId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`cast:${userId}:${channelId}`).setLabel('Cast').setStyle(ButtonStyle.Primary).setEmoji('🎣'),
    new ButtonBuilder().setCustomId(`cancel:${userId}:${channelId}`).setLabel('Cancel').setStyle(ButtonStyle.Danger),
  );
}

function shakeButtons(userId, channelId, left) {
  const row = new ActionRowBuilder();
  const total = 5;
  for (let i = 0; i < total; i++) {
    if (i < left) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`shake:${userId}:${channelId}:${i}`)
          .setLabel(`Shake ${i + 1}`)
          .setStyle(ButtonStyle.Success)
          .setEmoji('⚡')
      );
    } else {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`shake_done:${userId}:${channelId}:${i}`)
          .setLabel(`✓ ${i + 1}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      );
    }
  }
  return row;
}

function reelButtons(userId, channelId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`reel:${userId}:${channelId}`)
      .setLabel('Reel')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('🪝')
  );
}

// ─── Взаимодействие с кнопками ──────────────────────────────────────────────
const rodPages = new Map();

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;

  const parts = interaction.customId.split(':');
  const action = parts[0];
  const userId = parts[1];

  if (action === 'invpage') {
    const subAction = parts[2];
    const sort = parts[3] || 'new';
    let page = parseInt(parts[4], 10) || 1;

    if (interaction.user.id !== userId) {
      return interaction.reply({ content: '❌ Not your menu.', flags: 64 });
    }

    const user = getUser(userId);
    const inv = [...user.inventory];
    const totalPages = Math.max(1, Math.ceil(inv.length / 15));

    if (subAction === 'prev') page = Math.max(1, page - 1);
    else if (subAction === 'next') page = Math.min(totalPages, page + 1);

    return interaction.update({
      embeds: [inventoryEmbed(user, sort, page)],
      components: [inventoryButtons(userId, page, totalPages, sort)],
    });
  }

    if (action === 'fishbookpage') {
    const subAction = parts[2];
    let page = parseInt(parts[3], 10) || 1;

    if (interaction.user.id !== userId) {
      return interaction.reply({ content: '❌ Not your menu.', flags: 64 });
    }

    const user = getUser(userId);
    const totalPages = getFishbookTotalPages();

    if (subAction === 'prev') page = Math.max(1, page - 1);
    else if (subAction === 'next') page = Math.min(totalPages, page + 1);

    return interaction.update({
      embeds: [fishbookEmbed(user, page)],
      components: [fishbookButtons(userId, page, totalPages)],
    });
  }

  if (action === 'rodbookpage') {
    const subAction = parts[2];
    let page = parseInt(parts[3], 10) || 1;

    if (interaction.user.id !== userId) {
      return interaction.reply({ content: '❌ Not your menu.', flags: 64 });
    }

    const totalPages = getRodbookTotalPages();

    if (subAction === 'prev') page = Math.max(1, page - 1);
    else if (subAction === 'next') page = Math.min(totalPages, page + 1);

    return interaction.update({
      embeds: [rodbookEmbed(page)],
      components: [rodbookButtons(userId, page, totalPages)],
    });
  }

  if (action === 'changelogpage') {
    const subAction = parts[2];
    let page = parseInt(parts[3], 10) || 1;

    if (interaction.user.id !== userId) {
      return interaction.reply({ content: '❌ Not your menu.', flags: 64 });
    }

    const totalPages = getChangelogTotalPages();

    if (subAction === 'prev') page = Math.max(1, page - 1);
    else if (subAction === 'next') page = Math.min(totalPages, page + 1);

    return interaction.update({
      embeds: [changelogEmbed(page)],
      components: [changelogButtons(userId, page, totalPages)],
    });
  }

  if (action === 'rodpage') {
    const subAction = parts[2];
    if (interaction.user.id !== userId) {
      return interaction.reply({ content: '❌ Not your menu.', flags: 64 });
    }

    const all = Object.values(RODS).filter(
      r => !QUEST_RODS.includes(r.name) || getUser(userId).rods.includes(r.name)
    );
    if (all.length === 0) {
      return interaction.reply({ content: '❌ No rods available.', flags: 64 });
    }

    let page = rodPages.get(userId) || 0;
    const user = getUser(userId);

    if (subAction === 'prev') page = (page - 1 + all.length) % all.length;
    else if (subAction === 'next') page = (page + 1) % all.length;
    else if (subAction === 'equip') {
      const rod = all[page % all.length];
      if (!user.rods.includes(rod.name)) {
        return interaction.reply({ content: `❌ You don't own **${rod.name}**.`, flags: 64 });
      }
      user.equippedRod = rod.name;
      saveData();
      return interaction.reply({ content: `🎣 Equipped **${rod.name}**.`, flags: 64 });
    } else if (subAction === 'buy') {
      const rod = all[page % all.length];
      if (QUEST_RODS.includes(rod.name)) {
        return interaction.reply({ content: '❌ This rod can only be obtained from a quest.', flags: 64 });
      }
      if (user.rods.includes(rod.name)) {
        return interaction.reply({ content: '❌ Already owned.', flags: 64 });
      }
      if (user.money < rod.price) {
        return interaction.reply({ content: `❌ Need $${rod.price}.`, flags: 64 });
      }
      user.money -= rod.price;
      user.rods.push(rod.name);
      saveData();
      return interaction.reply({ content: `🎣 Purchased **${rod.name}** for $${rod.price}.`, flags: 64 });
    } else if (subAction === 'enchant') {
      const rod = all[page % all.length];
      if (!user.rods.includes(rod.name)) {
        return interaction.reply({ content: `❌ You don't own **${rod.name}**.`, flags: 64 });
      }
      if (user.rodEnchants[rod.name]) {
        return interaction.reply({ content: `❌ **${rod.name}** is already enchanted.`, flags: 64 });
      }
      const relicIdx = user.items.findIndex(i => i.name === 'Enchant Relic');
      if (relicIdx === -1) {
        return interaction.reply({ content: '❌ You need an **Enchant Relic** (0.5% drop from fishing).', flags: 64 });
      }
      user.items.splice(relicIdx, 1);
      const enchant = ROD_ENCHANT_LIST[Math.floor(Math.random() * ROD_ENCHANT_LIST.length)];
      user.rodEnchants[rod.name] = enchant.name;
      saveData();
      return interaction.reply({
        content: `✨ Enchanted **${rod.name}** with ${enchant.emoji} **${enchant.name}** — ${enchant.desc}`,
        flags: 64
      });
    }

    page = page % all.length;
    rodPages.set(userId, page);
    const embed = rodsEmbed(user, page);

    const rod = all[page];
    const isOwned = user.rods.includes(rod.name);
    const isQuest = QUEST_RODS.includes(rod.name);

    const buttons = [
      new ButtonBuilder().setCustomId(`rodpage:${userId}:prev`).setLabel('◀').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`rodpage:${userId}:next`).setLabel('▶').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`rodpage:${userId}:equip`).setLabel('Equip').setStyle(ButtonStyle.Success),
    ];

    if (!isOwned && !isQuest) {
      buttons.push(
        new ButtonBuilder().setCustomId(`rodpage:${userId}:buy`).setLabel('Buy').setStyle(ButtonStyle.Primary)
      );
    }
    if (isOwned) {
      buttons.push(
        new ButtonBuilder().setCustomId(`rodpage:${userId}:enchant`).setLabel('Enchant').setStyle(ButtonStyle.Secondary)
      );
    }

    return interaction.update({
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(...buttons)],
    });
  }

  const channelId = parts[2];

  if (interaction.user.id !== userId) {
    return interaction.reply({ content: '❌ This is not your fishing session.', flags: 64 });
  }

  const session = sessions.get(`${userId}:${channelId}`);
  if (!session) {
    return interaction.reply({ content: '❌ No active fishing session.', flags: 64 });
  }

  if (action === 'cancel') {
    clearSession(session);
    return interaction.update({ embeds: [failedEmbed('Fishing cancelled.')], components: [] });
  }

  if (action === 'cast' && session.stage === 'idle') {
    const user = getUser(userId);
    const shakeCount = getShakeCount(user);

    if (shakeCount === 0) {
      session.stage = 'bite';
      const effect = consumeItemForCast(user, getFishingIsland(user));
      session.fish = makeFish(user.equippedRod, effect, getFishingIsland(user), user);
      if (!session.fish) {
        clearSession(session);
        return interaction.update({ embeds: [failedEmbed('No fish available at this island.')], components: [] });
      }
      session.reelProgress = 0;
      session.reelClicksLeft = getReelClicksNeeded(user);

      await interaction.update({
        embeds: [biteEmbed(session.fish, 0, session.reelClicksLeft)],
        components: [reelButtons(userId, channelId)],
      });

      const t = setTimeout(() => {
        if (session.stage === 'bite') {
          clearSession(session);
          interaction.followUp({ embeds: [failedEmbed('Missed the reel — fish escaped.')] }).catch(() => {});
        }
      }, 5000);
      session.timers.push(t);
      return;
    }

    session.stage = 'waiting_shake';
    session.shakeLeft = shakeCount;

    await interaction.update({
      embeds: [shakeEmbed(session.shakeLeft)],
      components: [shakeButtons(userId, channelId, session.shakeLeft)],
    });

    const t = setTimeout(() => {
      if (session.stage === 'waiting_shake') {
        clearSession(session);
        interaction.followUp({ embeds: [failedEmbed('Too slow to shake — fish got away.')] }).catch(() => {});
      }
    }, 10000);
    session.timers.push(t);
    return;
  }

  if (action === 'shake' && session.stage === 'waiting_shake') {
    if (session.shakeLeft <= 0) {
      return interaction.reply({ content: '⚠️ Already done.', flags: 64 });
    }

    session.shakeLeft -= 1;

    if (session.shakeLeft > 0) {
      return interaction.update({
        embeds: [shakeEmbed(session.shakeLeft)],
        components: [shakeButtons(userId, channelId, session.shakeLeft)],
      });
    }

    session.stage = 'bite';
    const user = getUser(userId);
    const effect = consumeItemForCast(user, getFishingIsland(user));
    session.fish = makeFish(user.equippedRod, effect, getFishingIsland(user), user);
    if (!session.fish) {
      clearSession(session);
      return interaction.update({ embeds: [failedEmbed('No fish available at this island.')], components: [] });
    }
    session.reelProgress = 0;
    session.reelClicksLeft = getReelClicksNeeded(user);

    await interaction.update({
      embeds: [biteEmbed(session.fish, 0, session.reelClicksLeft)],
      components: [reelButtons(userId, channelId)],
    });

    for (const t of session.timers) clearTimeout(t);
    session.timers = [];

    const t = setTimeout(() => {
      if (session.stage === 'bite') {
        clearSession(session);
        interaction.followUp({ embeds: [failedEmbed('Missed the reel — fish escaped.')] }).catch(() => {});
      }
    }, 5000);
    session.timers.push(t);
    return;
  }

  if (action === 'reel' && session.stage === 'bite') {
    await interaction.deferUpdate();

    const user = getUser(userId);
    const progressStep = 1 / Math.max(1, session.reelClicksLeft);
    session.reelProgress = Math.min(1, (session.reelProgress || 0) + progressStep);
    session.reelClicksLeft = Math.max(0, session.reelClicksLeft - 1);

    if (session.reelProgress < 1) {
      for (const t of session.timers) clearTimeout(t);
      session.timers = [];

      const t = setTimeout(() => {
        if (session.stage === 'bite') {
          clearSession(session);
          interaction.followUp({ embeds: [failedEmbed('Missed the reel — fish escaped.')] }).catch(() => {});
        }
      }, 5000);
      session.timers.push(t);

      return interaction.editReply({
        embeds: [biteEmbed(session.fish, session.reelProgress, session.reelClicksLeft)],
        components: [reelButtons(userId, channelId)],
      });
    }

    const fish = session.fish;
    const hadDuplicate = !!fish._duplicate;
    user.inventory.push(fish);
    if (fish._duplicate) {
      user.inventory.push(fish._duplicate);
      delete fish._duplicate;
    }
    user.stats.caught += 1;
    user.fishbook[fish.name] = (user.fishbook[fish.name] || 0) + 1;
    if (fish.mutation) user.stats.mutations += 1;
    const leveled = addXP(user, fish.xp || 10);
    questProgress(user, fish);
    const masteryUp = addRodMasteryCatch(user, user.equippedRod);
    const contractsDone = progressContracts(user, fish, getFishingIsland(user));
    const gotRelic = tryDropRelic(user);
    const gotPep = grantCatchPeppermints(user, fish);
    const gotTotem = tryDropTotem(user, 'fish');
    saveData();

    clearSession(session);
    const embed = caughtEmbed(fish, user);
    if (leveled) embed.addFields({ name: '🎉 LEVEL UP!', value: `You are now level **${user.level}**` });
    if (masteryUp && masteryUp.leveledUp) embed.addFields({ name: '🎣 Rod Mastery!', value: `**${user.equippedRod}** reached mastery **Lv.${masteryUp.after}** (${masteryUp.title})!` });
    if (gotRelic) embed.addFields({ name: '🔮 Enchant Relic!', value: 'You found an **Enchant Relic**!' });
    if (gotPep) embed.addFields({ name: '🍬 Peppermints!', value: `+**${gotPep}** Peppermints (total: **${user.peppermints}**)` });
    if (gotTotem) embed.addFields({ name: '🗿 Totem Found!', value: `${gotTotem.emoji} **${gotTotem.name}** — ${gotTotem.desc}` });
    if (contractsDone && contractsDone.length) embed.addFields({ name: '📜 Contract Complete!', value: contractsDone.map(c => `**${c.desc}**`).join('\n') });
    if (hadDuplicate) embed.addFields({ name: '✨ Caught Fish Duplicated!', value: 'Your catch was duplicated!' });

    return interaction.editReply({ embeds: [embed], components: [] });
  }

  return interaction.reply({ content: '⚠️ Wrong stage.', flags: 64 });
});

// ─── Хелперы приватных каналов ──────────────────────────────────────────────
async function getOrCreatePrivateCategory(guild) {
  let cat = guild.channels.cache.find(c => c.type === 4 && c.name === PRIVATE_CATEGORY_NAME);
  if (!cat) {
    cat = await guild.channels.create({
      name: PRIVATE_CATEGORY_NAME,
      type: 4,
      permissionOverwrites: [{ id: guild.id, deny: ['ViewChannel'] }],
    });
  }
  return cat;
}

async function createPrivateChannel(guild, member) {
  const cat = await getOrCreatePrivateCategory(guild);
  const safeName = member.user.username.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 20) || `user${member.id}`;
  const channelName = `fisch-${safeName}`;

  const existing = guild.channels.cache.find(c => c.name === channelName && c.type === 0);
  if (existing) {
    privateData[member.id] = existing.id;
    savePrivate();
    return existing;
  }

  const channel = await guild.channels.create({
    name: channelName,
    type: 0,
    parent: cat.id,
    topic: `Private fishing channel for ${member.user.tag}`,
    permissionOverwrites: [
      { id: guild.id, deny: ['ViewChannel'] },
      { id: member.id, allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'UseApplicationCommands'] },
      { id: client.user.id, allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'ManageMessages'] },
    ],
  });

  privateData[member.id] = channel.id;
  savePrivate();
  return channel;
}

async function deletePrivateChannel(guild, userId) {
  const channelId = privateData[userId];
  if (!channelId) return false;
  const channel = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);
  if (channel) await channel.delete().catch(() => {});
  delete privateData[userId];
  savePrivate();
  return true;
}

function isPrivateChannel(userId, channelId) {
  return privateData[userId] === channelId;
}

// ─── Команды ────────────────────────────────────────────────────────────────
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (!message.guild) return;
  if (!message.content.startsWith('!')) return;

  const args = message.content.slice(1).trim().split(/\s+/);
  const cmd = args.shift().toLowerCase();
  const user = getUser(message.author.id);
  lastActiveChannelId = message.channel.id;
  lastActiveUserId = message.author.id;
  if (data.lastChannelId !== message.channel.id) { data.lastChannelId = message.channel.id; }
  const nowSeen = Date.now();
  const delta = Math.max(0, nowSeen - (user.lastSeen || nowSeen));
  if (delta < 10 * 60 * 1000) user.playTimeMs = (user.playTimeMs || 0) + delta; // count only active gaps <10min
  user.lastSeen = nowSeen;

  // ─── Админ-команды ──────────────────────────────────────────────────────────
const ADMIN_ID = '501333586490949634';

if (message.author.id === ADMIN_ID) {
  // !admin — справка
  if (cmd === 'admin') {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🛠️ Admin Commands')
          .setColor(0xFFAA00)
          .setDescription(
            '`!agive <@user|id> <amount>` — выдать деньги\n' +
            '`!agivefish <@user|id> <fishname> [rarity] [weight] [mutation]` — выдать рыбу\n' +
            '`!agiveitem <@user|id> <itemname> [uses]` — выдать предмет\n' +
            '`!agiverod <@user|id> <rodname>` — выдать удочку\n' +
            '`!aweather <name>` — сменить погоду (Clear, Foggy, Windy, Rain, Stormy, Eclipse, Aurora Borealis, Rainbow)\n' +
            '`!aannounce <text>` — глобальный анонс во все каналы\n' +
            '`!astats <@user|id>` — статистика пользователя\n' +
            '`!areset <@user|id>` — сбросить пользователя'
          )
      ]
    });
  }

  // !agive <@user|id> <amount>
  if (cmd === 'agive') {
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    const amount = parseInt(args[1], 10);
    if (!targetId || isNaN(amount)) return message.reply('Usage: `!agive <@user|id> <amount>`');
    const target = getUser(targetId);
    target.money += amount;
    saveData();
    return message.reply(`💰 Выдано **$${amount}** пользователю <@${targetId}>. Баланс: **$${target.money}**.`);
  }

  // !agivefish <@user|id> <fishname> [rarity] [weight] [mutation]
  if (cmd === 'agivefish') {
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    const fishName = args.slice(1).join(' ');
    if (!targetId || !fishName) return message.reply('Usage: `!agivefish <@user|id> <fishname>`');

    const target = getUser(targetId);
    const base = FISH.find(f => f.name.toLowerCase() === fishName.toLowerCase());
    if (!base) return message.reply(`❌ Рыба **${fishName}** не найдена.`);

    const fish = {
      id: ++fishCounter,
      name: base.name,
      rarity: base.rarity,
      weight: rollWeight(base, 1),
      price: base.price,
    };

    target.inventory.push(fish);
    target.stats.caught += 1;
    target.fishbook[base.name] = (target.fishbook[base.name] || 0) + 1;
    saveData();

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🐟 Рыба выдана')
          .setColor(RARITY_COLOR[fish.rarity] || 0x00AAFF)
          .addFields(
            { name: 'Пользователь', value: `<@${targetId}>`, inline: true },
            { name: 'Рыба', value: fish.name, inline: true },
            { name: 'Редкость', value: fish.rarity, inline: true },
            { name: 'Вес', value: `${fish.weight} kg`, inline: true },
            { name: 'Цена', value: `$${fish.price}`, inline: true },
          )
      ]
    });
  }

  // !agiveitem <@user|id> <itemname> [uses]
  if (cmd === 'agiveitem') {
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    const rawName = (args[1] || '').toLowerCase().replace(/[^a-z]/g, '');
    const uses = parseInt(args[2], 10) || null;
    if (!targetId || !rawName) return message.reply('Usage: `!agiveitem <@user|id> <itemname> [uses]`');

    const target = getUser(targetId);
    const base = ITEMS.find(i => i.name.toLowerCase().replace(/[^a-z]/g, '') === rawName);
    if (!base) return message.reply(`❌ Предмет **${args[1]}** не найден.`);

    const item = {
      id: ++itemCounter,
      type: base.type,
      name: base.name,
      emoji: base.emoji,
      desc: base.desc,
      uses: uses || base.uses,
      value: base.value,
      rarity: ITEM_RARITY[base.name] || 'Common',
    };
    target.items.push(item);
    saveData();

    return message.reply(`🎁 Выдан **${item.emoji} ${item.name}** ×${item.uses} пользователю <@${targetId}>.`);
  }

  // !agiverod <@user|id> <rodname>
  if (cmd === 'agiverod') {
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    const rodName = args.slice(1).join(' ');
    if (!targetId || !rodName) return message.reply('Usage: `!agiverod <@user|id> <rodname>`');

    const target = getUser(targetId);
    const rod = RODS[rodName];
    if (!rod) return message.reply(`❌ Удочка **${rodName}** не найдена.`);

    if (!target.rods.includes(rodName)) target.rods.push(rodName);
    saveData();

    return message.reply(`🎣 Выдана удочка **${rodName}** пользователю <@${targetId}>.`);
  }

  // !aweather <name>
  if (cmd === 'aweather') {
    const name = args.join(' ');
    const w = WEATHERS.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!w) {
      return message.reply(`❌ Погода не найдена. Доступно: ${WEATHERS.map(x => x.name).join(', ')}`);
    }
    const prev = currentWeather;
    currentWeather = w;
    weatherUntil = Date.now() + 10 * 60 * 1000;
    broadcastWeather(prev, w);
    return message.reply(`🌦️ Погода изменена на **${w.name}**.`);
  }

  // !aannounce <text>
  if (cmd === 'aannounce') {
    const text = args.join(' ');
    if (!text) return message.reply('Usage: `!aannounce <text>`');

    const embed = new EmbedBuilder()
      .setTitle('📢 Announce from Owner')
      .setColor(0xFFAA00)
      .setDescription(text)
      .setTimestamp();

    let sent = 0;

    // Все каналы, где у бота есть доступ
const allowed = new Set(Object.values(privateData));
if (weatherChannelId) allowed.add(weatherChannelId);
for (const guild of client.guilds.cache.values()) {
  for (const channel of guild.channels.cache.values()) {
    if (!allowed.has(channel.id)) continue;
        if (!channel.permissionsFor(client.user)?.has('SendMessages')) continue;
        try {
          await channel.send({ embeds: [embed] });
          sent++;
        } catch (e) {}
      }
    }

    return message.reply(`📢 Анонс отправлен в **${sent}** каналов.`);
  }

  // !astats <@user|id>
  if (cmd === 'astats') {
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    if (!targetId) return message.reply('Usage: `!astats <@user|id>`');
    const target = getUser(targetId);
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`📊 Stats — <@${targetId}>`)
          .setColor(0x00AAFF)
          .addFields(
            { name: 'Money', value: `$${target.money}`, inline: true },
            { name: 'Level', value: `${target.level} (${target.xp}/${xpForLevel(target.level)} XP)`, inline: true },
            { name: 'Caught', value: String(target.stats.caught), inline: true },
            { name: 'Sold', value: String(target.stats.sold), inline: true },
            { name: 'Earned', value: `$${target.stats.totalEarned}`, inline: true },
            { name: 'Island', value: target.currentIsland, inline: true },
            { name: 'Rods', value: String(target.rods.length), inline: true },
            { name: 'Fish in inventory', value: String(target.inventory.length), inline: true },
            { name: 'Items', value: String(target.items.length), inline: true },
          )
      ]
    });
  }

  // !areset <@user|id>
  if (cmd === 'areset') {
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    if (!targetId) return message.reply('Usage: `!areset <@user|id>`');
    delete data.users[targetId];
    saveData();
    return message.reply(`♻️ Пользователь <@${targetId}> сброшен.`);
  }
}

if (cmd === 'rodbook') {
  const totalPages = getRodbookTotalPages();
  return message.reply({
    embeds: [rodbookEmbed(1)],
    components: [rodbookButtons(message.author.id, 1, totalPages)],
  });
}

  if (cmd === 'createprivate') {
    if (privateData[message.author.id]) {
      const existing = message.guild.channels.cache.get(privateData[message.author.id]);
      if (existing) return message.reply(`📁 You already have a private channel: <#${existing.id}>`);
    }

    try {
      const channel = await createPrivateChannel(message.guild, message.member);
      if (!sessions.has(`${message.author.id}:${channel.id}`)) {
        createSession(message.author.id, channel.id);
      }
      await channel.send({
        embeds: [
          new EmbedBuilder()
            .setTitle('🔒 Private Fishing Channel')
            .setColor(0x00AAFF)
            .setDescription(
              `This channel is only for you, <@${message.author.id}>.\n\n` +
              `**Commands:**\n` +
              '`!cast` / `!c` — start fishing\n' +
              '`!shake` / `!s` — set the hook\n' +
              '`!reel` / `!r` — reel in the fish\n' +
              '`!f` / `!focus` — resend current stage\n' +
              '`!cancel` — cancel current session / autocast\n' +
              '`!autocast` — auto-fish for 1 hour ($30,000)\n' +
              '`!islands` — list islands\n' +
              '`!travel <island>` — travel\n' +
              '`!boats` — buy/equip boats\n\n' +
              '`!deleteprivate` — delete this channel (needs `!confirm`)'
            ),
        ],
        components: [castButtons(message.author.id, channel.id)],
      });
      return message.reply(`✅ Created your private channel: <#${channel.id}>`);
    } catch (e) {
      return message.reply(`❌ Failed to create private channel: ${e.message}`);
    }
  }

  if (cmd === 'caststats') {
    const embeds = [];

    if (user.autocast) {
      const left = Math.max(0, Math.ceil((user.autocast.endsAt - Date.now()) / 60000));
      const elapsed = Math.floor((Date.now() - user.autocast.startedAt) / 60000);
      embeds.push(
        new EmbedBuilder()
          .setTitle('🎣 Autocast — Running')
          .setColor(0x00FF00)
          .addFields(
            { name: 'Time Left', value: `${left} min`, inline: true },
            { name: 'Elapsed', value: `${elapsed} min`, inline: true },
            { name: 'Casts', value: String(user.autocast.casts), inline: true },
            { name: 'Caught', value: String(user.autocast.caught), inline: true },
            { name: 'XP', value: String(user.autocast.xp), inline: true },
            { name: 'Fish Value', value: `$${user.autocast.money}`, inline: true },
          )
          .setTimestamp()
      );
    } else {
      embeds.push(
        new EmbedBuilder()
          .setTitle('🎣 Autocast — Not Running')
          .setColor(0x888888)
          .setDescription('No autocast is running right now. Use `!autocast` to start.')
      );
    }

    if (user.lastAutocastStats) {
      const s = user.lastAutocastStats;
      const reason = s.reason === 'expired' ? '⏰ Expired (1h)' : '❌ Cancelled';
      embeds.push(
        new EmbedBuilder()
          .setTitle('📊 Last Autocast')
          .setColor(0x00AAFF)
          .addFields(
            { name: 'Ended', value: reason, inline: true },
            { name: 'Casts', value: String(s.casts || 0), inline: true },
            { name: 'Caught', value: String(s.caught || 0), inline: true },
            { name: 'XP', value: String(s.xp || 0), inline: true },
            { name: 'Fish Value', value: `$${s.money || 0}`, inline: true },
          )
          .setTimestamp(s.endedAt || Date.now())
      );
    }

    return message.reply({ embeds });
  }

  if (cmd === 'deleteprivate') {
    const cid = privateData[message.author.id];
    if (!cid) return message.reply("❌ You don't have a private channel.");
    pendingDeletes.set(message.author.id, cid);
    return message.reply(`⚠️ Type \`!confirm\` to **delete** <#${cid}>.\nType anything else to abort.`);
  }

  if (cmd === 'confirm') {
    if (pendingDeletes.has(message.author.id)) {
      pendingDeletes.delete(message.author.id);
      const ok = await deletePrivateChannel(message.guild, message.author.id);
      return message.reply(ok ? '🗑️ Private channel deleted.' : '❌ Channel not found.');
    }

    if (user.pendingConfirm) {
      const pending = user.pendingConfirm;
      user.pendingConfirm = null;

      if (pending === 'sellall') {
        if (user.inventory.length === 0) {
          saveData();
          return message.reply('🎒 Your inventory is empty.');
        }
        const total = user.inventory.reduce((a, f) => a + f.price, 0);
        const count = user.inventory.length;
        user.money += total;
        user.stats.sold += count;
        user.stats.totalEarned += total;
        user.inventory = [];
        saveData();
        return message.reply(`💰 Sold **${count}** fish for **$${total}**. New balance: **$${user.money}**.`);
      }

      if (pending.startsWith('useallitems:')) {
        const target = pending.split(':')[1] || 'all';
        if (target === 'all') {
          if (user.items.length === 0) {
            saveData();
            return message.reply('🎒 You have no items.');
          }
          const lines = [];
          for (const it of user.items.slice()) {
            if (it.uses <= 0) continue;
            const leftMs = addActiveEffect(user, it.type, it.uses);
            const leftMin = Math.ceil(leftMs / 60000);
            lines.push(`${it.emoji} **${it.name}** ×${it.uses} → active for **${leftMin} min**`);
            it.uses = 0;
          }
          user.items = user.items.filter(i => i.uses > 0);
          saveData();
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setTitle('🧪 All Items Used')
                .setColor(0x00AAFF)
                .setDescription(lines.join('\n') || '*(nothing to use)*')
            ]
          });
        }

        const rawName = target.toLowerCase().replace(/[^a-z]/g, '');
        const matches = user.items.filter(it => it.name.toLowerCase().replace(/[^a-z]/g, '') === rawName && it.uses > 0);
        if (matches.length === 0) {
          saveData();
          return message.reply(`❌ No **${target}** to use.`);
        }

        const lines = [];
        for (const it of matches) {
          const leftMs = addActiveEffect(user, it.type, it.uses);
          const leftMin = Math.ceil(leftMs / 60000);
          lines.push(`${it.emoji} **${it.name}** ×${it.uses} → active for **${leftMin} min**`);
          it.uses = 0;
        }
        user.items = user.items.filter(i => i.uses > 0);
        saveData();
        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setTitle('🧪 Items Used')
              .setColor(0x00AAFF)
              .setDescription(lines.join('\n') || '*(nothing to use)*')
          ]
        });
      }
    }

    return message.reply('❌ Nothing to confirm.');
  }

  if (cmd === 'cancel') {
    if (pendingDeletes.has(message.author.id)) {
      pendingDeletes.delete(message.author.id);
      return message.reply('✅ Cancelled.');
    }
    if (user.pendingConfirm) {
      user.pendingConfirm = null;
      saveData();
      return message.reply('✅ Cancelled.');
    }
    if (user.autocast) {
      const stats = stopAutocast(message.author.id, 'cancelled');
      if (stats) await sendAutocastSummary(message.channel, message.author.id, stats);
      return;
    }

    if (user.autofind) {
      const stats = stopAutofind(message.author.id, 'cancelled');
      if (stats) {
        message.channel.send({
          embeds: [
            new EmbedBuilder()
              .setTitle('🔍 Autofind Cancelled')
              .setColor(0xFFAA00)
              .setDescription(
                `Autofind stopped for <@${message.author.id}>.\n\n` +
                `• Searches: **${stats.searches}**\n` +
                `• Items found: **${stats.found}**`
              )
          ]
        }).catch(() => {});
      }
      return;
    }
    const session = sessions.get(`${message.author.id}:${message.channel.id}`);
    if (session) {
      clearSession(session);
      return message.reply('❌ Fishing cancelled.');
    }
    return message.reply('Nothing to cancel.');
  }

  if (pendingDeletes.has(message.author.id)) pendingDeletes.delete(message.author.id);

  const fishingCmds = ['cast', 'c', 'shake', 's', 'reel', 'r', 'f', 'focus'];
  if (fishingCmds.includes(cmd)) {
    if (privateData[message.author.id] && !isPrivateChannel(message.author.id, message.channel.id)) {
      return message.reply(`🔒 Use your private channel: <#${privateData[message.author.id]}>`);
    }
  }

  if (cmd === 'menu') {
    const options = [
      { label: 'Cast', value: 'cast', description: 'Start fishing' },
      { label: 'Inventory', value: 'inventory', description: 'Show inventory' },
      { label: 'Sell All', value: 'sellall', description: 'Sell all fish' },
      { label: 'Rods', value: 'rods', description: 'View rods' },
      { label: 'Enchants', value: 'enchants', description: 'All rod enchantments' },
      { label: 'Bait', value: 'bait', description: 'Craft/equip bait' },
      { label: 'Mastery', value: 'mastery', description: 'Rod mastery progress' },
      { label: 'Quests', value: 'quests', description: 'Show quests' },
      { label: 'Contracts', value: 'contracts', description: 'Daily contracts' },
      { label: 'Achievements', value: 'achievements', description: 'Achievements & rewards' },
      { label: 'Islands', value: 'islands', description: 'List islands' },
      { label: 'Boats', value: 'boats', description: 'Buy/equip boats' },
      { label: 'Weather', value: 'weather', description: 'Current weather' },
      { label: 'Fischmas Event', value: 'event', description: 'Winter event hub & quests' },
      { label: 'Peppermint Shop', value: 'pepshop', description: 'Buy rods for Peppermints' },
      { label: 'Merlin Shop', value: 'merlin', description: 'Buy luck potions & relics (Sunstone)' },
      { label: 'Daily', value: 'daily', description: 'Daily reward' },
      { label: 'Fishbook', value: 'fishbook', description: 'Collection' },
      { label: 'Top', value: 'top', description: 'Leaderboard' },
      { label: 'Changelog', value: 'changelog', description: 'Update history' },
      { label: 'Info', value: 'info', description: 'All commands' },
    ];

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`menu:${message.author.id}`)
      .setPlaceholder('Select a command')
      .addOptions(options);

    return message.reply({
      embeds: [new EmbedBuilder().setTitle('📋 Quick Menu').setColor(0x00AAFF)],
      components: [new ActionRowBuilder().addComponents(menu)],
    });
  }

  if (cmd === 'autocast') {
    if (user.autocast) {
      const left = Math.ceil((user.autocast.endsAt - Date.now()) / 60000);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle('🎣 Autocast Running')
            .setColor(0x00AAFF)
            .setDescription(
              `Autocast is already active.\n` +
              `Time left: **${left} min**\n` +
              `Casts so far: **${user.autocast.casts}**\n` +
              `Use \`!cancel\` to stop early.`
            )
        ]
      });
    }

    const res = startAutocast(message.author.id, message.channel);
    if (res.error) return message.reply(res.error);

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🎣 Autocast Started!')
          .setColor(0x00FF00)
          .setDescription(
            `Autocast is running for **1 hour**.\n` +
            `Cost: **$30,000**\n` +
            `Fish will be caught automatically every ~8 seconds.\n\n` +
            `Use \`!cancel\` to stop and see stats.`
          )
      ]
    });
  }

  if (cmd === 'cast' || cmd === 'c') {
    weatherChannelId = message.channel.id;

    const now = Date.now();
    if (now - user.lastCast < 3000) {
      const wait = Math.ceil((3000 - (now - user.lastCast)) / 1000);
      return message.reply(`⏳ Cooldown: wait **${wait}s** before casting again.`);
    }
    user.lastCast = now;
    saveData();

    if (sessions.has(`${message.author.id}:${message.channel.id}`)) {
      return message.reply('🎣 You already have an active fishing session. Use `!f` or `!cancel`.');
    }
    const session = createSession(message.author.id, message.channel.id);
    return message.reply({
      embeds: [castEmbed(session, user)],
      components: [castButtons(message.author.id, message.channel.id)],
    });
  }

  if (cmd === 'shake' || cmd === 's') {
    const session = sessions.get(`${message.author.id}:${message.channel.id}`);
    if (!session) return message.reply('❌ No active fishing session.');
    if (session.stage !== 'waiting_shake') return message.reply('⚠️ Nothing to shake right now.');

    const shakeCount = getShakeCount(user);
    session.shakeLeft = shakeCount;

    if (shakeCount === 0) {
      session.stage = 'bite';
      const effect = consumeItemForCast(user, getFishingIsland(user));
      session.fish = makeFish(user.equippedRod, effect, getFishingIsland(user), user);
      if (!session.fish) {
        clearSession(session);
        return message.reply('❌ No fish available at this island.');
      }
      session.reelProgress = 0;
      session.reelClicksLeft = getReelClicksNeeded(user);
      await message.reply({
        embeds: [biteEmbed(session.fish, 0, session.reelClicksLeft)],
        components: [reelButtons(message.author.id, message.channel.id)],
      });

      const t = setTimeout(() => {
        if (session.stage === 'bite') {
          clearSession(session);
          message.channel.send({ embeds: [failedEmbed('Missed the reel — fish escaped.')] }).catch(() => {});
        }
      }, 5000);
      session.timers.push(t);
      return;
    }

    await message.reply({
      embeds: [shakeEmbed(session.shakeLeft)],
      components: [shakeButtons(message.author.id, message.channel.id, session.shakeLeft)],
    });

    const t = setTimeout(() => {
      if (session.stage === 'waiting_shake') {
        clearSession(session);
        message.channel.send({ embeds: [failedEmbed('Too slow to shake — fish got away.')] }).catch(() => {});
      }
    }, 10000);
    session.timers.push(t);
    return;
  }

  if (cmd === 'autofinditems') {
    if (user.autofind) {
      const left = Math.ceil((user.autofind.endsAt - Date.now()) / 60000);
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle('🔍 Autofind Running')
            .setColor(0x00AAFF)
            .setDescription(
              `Autofind is already active.\n` +
              `Time left: **${left} min**\n` +
              `Searches: **${user.autofind.searches}**\n` +
              `Found: **${user.autofind.found}**\n` +
              `Use \`!cancel\` to stop.`
            )
        ]
      });
    }

    const res = startAutofind(message.author.id, message.channel);
    if (res.error) return message.reply(res.error);

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🔍 Autofind Started!')
          .setColor(0x00FF00)
          .setDescription(
            `Autofind is running for **1 hour**.\n` +
            `Cost: **$10,000**\n` +
            `Every 5 seconds — a 30% chance to find an item.`
          )
      ]
    });
  }

  if (cmd === 'page') {
    const num = parseInt(args[0], 10);
    const all = Object.values(RODS).filter(r => !QUEST_RODS.includes(r.name) || user.rods.includes(r.name));
    if (!num || num < 1 || num > all.length) {
      return message.reply(`❌ Page must be 1..${all.length}.`);
    }

    rodPages.set(message.author.id, num - 1);
    const embed = rodsEmbed(user, num - 1);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:prev`).setLabel('◀').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:next`).setLabel('▶').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:equip`).setLabel('Equip').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:buy`).setLabel('Buy').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:enchant`).setLabel('Enchant').setStyle(ButtonStyle.Secondary),
    );
    return message.reply({ embeds: [embed], components: [row] });
  }

  if (cmd === 'reel' || cmd === 'r') {
    const session = sessions.get(`${message.author.id}:${message.channel.id}`);
    if (!session) return message.reply('❌ No active fishing session.');
    if (session.stage !== 'bite') return message.reply('⚠️ No fish on the line yet.');

    const progressStep = 1 / Math.max(1, session.reelClicksLeft);
    session.reelProgress = Math.min(1, (session.reelProgress || 0) + progressStep);
    session.reelClicksLeft = Math.max(0, session.reelClicksLeft - 1);

    if (session.reelProgress < 1) {
      for (const t of session.timers) clearTimeout(t);
      session.timers = [];
      const t = setTimeout(() => {
        if (session.stage === 'bite') {
          clearSession(session);
          message.channel.send({ embeds: [failedEmbed('Missed the reel — fish escaped.')] }).catch(() => {});
        }
      }, 5000);
      session.timers.push(t);

      return message.reply({
        embeds: [biteEmbed(session.fish, session.reelProgress, session.reelClicksLeft)],
        components: [reelButtons(message.author.id, message.channel.id)],
      });
    }

    const fish = session.fish;
    const hadDuplicate = !!fish._duplicate;
    user.inventory.push(fish);
    if (fish._duplicate) {
      user.inventory.push(fish._duplicate);
      delete fish._duplicate;
    }
    user.stats.caught += 1;
    user.fishbook[fish.name] = (user.fishbook[fish.name] || 0) + 1;
    if (fish.mutation) user.stats.mutations += 1;
    const leveled = addXP(user, fish.xp || 10);
    questProgress(user, fish);
    const masteryUp = addRodMasteryCatch(user, user.equippedRod);
    const contractsDone = progressContracts(user, fish, getFishingIsland(user));
    const gotRelic = tryDropRelic(user);
    const gotPep = grantCatchPeppermints(user, fish);
    const gotTotem = tryDropTotem(user, 'fish');
    saveData();

    clearSession(session);
    const embed = caughtEmbed(fish, user);
    if (leveled) embed.addFields({ name: '🎉 LEVEL UP!', value: `You are now level **${user.level}**` });
    if (masteryUp && masteryUp.leveledUp) embed.addFields({ name: '🎣 Rod Mastery!', value: `**${user.equippedRod}** reached mastery **Lv.${masteryUp.after}** (${masteryUp.title})!` });
    if (gotRelic) embed.addFields({ name: '🔮 Enchant Relic!', value: 'You found an **Enchant Relic**!' });
    if (gotPep) embed.addFields({ name: '🍬 Peppermints!', value: `+**${gotPep}** Peppermints (total: **${user.peppermints}**)` });
    if (gotTotem) embed.addFields({ name: '🗿 Totem Found!', value: `${gotTotem.emoji} **${gotTotem.name}** — ${gotTotem.desc}` });
    if (contractsDone && contractsDone.length) embed.addFields({ name: '📜 Contract Complete!', value: contractsDone.map(c => `**${c.desc}**`).join('\n') });
    if (hadDuplicate) embed.addFields({ name: '✨ Caught Fish Duplicated!', value: 'Your catch was duplicated!' });

    return message.reply({ embeds: [embed] });
  }

  if (cmd === 'f' || cmd === 'focus') {
    const session = sessions.get(`${message.author.id}:${message.channel.id}`);
    if (!session) return message.reply('❌ No active fishing session.');
    let embed, components;
    if (session.stage === 'idle') {
      embed = castEmbed(session, user);
      components = [castButtons(message.author.id, message.channel.id)];
    } else if (session.stage === 'waiting_shake') {
      embed = shakeEmbed(session.shakeLeft);
      components = [shakeButtons(message.author.id, message.channel.id, session.shakeLeft)];
    } else if (session.stage === 'bite') {
      embed = biteEmbed(session.fish, session.reelProgress, session.reelClicksLeft);
      components = [reelButtons(message.author.id, message.channel.id)];
    } else return message.reply('⚠️ Unknown stage.');
    return message.reply({ embeds: [embed], components });
  }

  if (cmd === 'inventory' || cmd === 'inv') {
    const sortBy = args[0] ? args[0].toLowerCase() : null;
    const page = parseInt(args[1], 10) || 1;
    const sort = sortBy || 'new';

    const inv = [...user.inventory];
    const totalPages = Math.max(1, Math.ceil(inv.length / 15));

    return message.reply({
      embeds: [inventoryEmbed(user, sort, page)],
      components: [inventoryButtons(message.author.id, page, totalPages, sort)],
    });
  }

  if (cmd === 'tip' || cmd === 'tips') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'off' || sub === 'disable' || sub === '0') {
      user.tipsEnabled = false;
      saveData();
      return message.reply('🔕 Tips/reminders disabled. Use `!tip on` to enable.');
    }
    if (sub === 'on' || sub === 'enable' || sub === '1') {
      user.tipsEnabled = true;
      saveData();
      return message.reply('🔔 Tips/reminders enabled. Use `!tip off` to disable.');
    }
    return message.reply(`Tips are currently **${user.tipsEnabled === false ? 'OFF' : 'ON'}**. Use \`!tip on\` / \`!tip off\`.`);
  }

  if (cmd === 'lang' || cmd === 'language') {
    const sub = (args[0] || '').toLowerCase();
    if (!sub) {
      const list = SUPPORTED_LANGS.map(c => `\`${c}\` ${LANG_NAMES[c]}`).join(', ');
      return message.reply(t(user, 'lang_info', LANG_NAMES[user.lang] || 'English', list));
    }
    if (!SUPPORTED_LANGS.includes(sub)) {
      return message.reply(`❌ Unsupported language. Use: ${SUPPORTED_LANGS.map(c => `\`${c}\``).join(', ')}`);
    }
    user.lang = sub;
    saveData();
    return message.reply(t(user, 'lang_set', LANG_NAMES[sub]));
  }

  if (cmd === 'enchants' || cmd === 'enchantments') {
    const list = Object.values(ROD_ENCHANTS);
    const lines = list.map(e => `${e.emoji} **${e.name}** — ${e.desc}`).join('\n');
    const titles = { en: '🔮 Rod Enchantments', ru: '🔮 Зачарования удочек', es: '🔮 Encantamientos de cañas', pt: '🔮 Encantamentos de varas' };
    const footers = {
      en: 'Use !enchant <rod> to roll (needs Enchant Relic) • !reenchant <rod> to reroll',
      ru: 'Используй !enchant <rod> для зачарования (нужен Enchant Relic) • !reenchant <rod> для переброса',
      es: 'Usa !enchant <rod> para encantar (necesita Enchant Relic) • !reenchant <rod> para cambiar',
      pt: 'Use !enchant <rod> para encantar (precisa de Enchant Relic) • !reenchant <rod> para rerolar',
    };
    const lang = user.lang || 'en';
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle(titles[lang] || titles.en)
        .setColor(0x9B59B6)
        .setDescription(lines)
        .setFooter({ text: footers[lang] || footers.en })]
    });
  }

  if (cmd === 'balance' || cmd === 'bal' || cmd === 'money') {
    return message.reply(t(user, 'balance', user.money, user.peppermints || 0));
  }

  if (cmd === 'sell') {
    if (user.inventory.length === 0) return message.reply('🎒 Your inventory is empty.');
    const options = user.inventory.slice(0, 25).map((f, i) => ({
      label: `${f.name}${f.mutation ? ` (${f.mutation})` : ''} (${f.rarity})`,
      description: `${f.weight} kg · $${f.price}`,
      value: String(i),
    }));
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`sell:${message.author.id}`)
      .setPlaceholder('Select a fish to sell')
      .addOptions(options);
    return message.reply({
      embeds: [new EmbedBuilder().setTitle('💵 Sell Fish').setColor(0x00AAFF).setDescription('Choose a fish, or use `!sellall`.')],
      components: [new ActionRowBuilder().addComponents(menu)],
    });
  }

  if (cmd === 'sellall') {
    if (user.inventory.length === 0) return message.reply('🎒 Your inventory is empty.');
    user.pendingConfirm = 'sellall';
    saveData();
    const total = user.inventory.reduce((a, f) => a + f.price, 0);
    return message.reply(`⚠️ Type \`!confirm\` to sell **${user.inventory.length}** fish for **$${total}**.`);
  }

  if (cmd === 'rods') {
    const page = 0;
    const embed = rodsEmbed(user, page);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:prev`).setLabel('◀').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:next`).setLabel('▶').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:equip`).setLabel('Equip').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`rodpage:${message.author.id}:buy`).setLabel('Buy').setStyle(ButtonStyle.Primary),
    );

    return message.reply({ embeds: [embed], components: [row] });
  }

  if (cmd === 'equip') {
    const rodName = args.join(' ');
    if (!rodName) return message.reply('Usage: `!equip <rod name>`');
    if (!user.rods.includes(rodName)) return message.reply(`❌ You don't own **${rodName}**.`);
    user.equippedRod = rodName;
    saveData();
    return message.reply(`🎣 Equipped **${rodName}**.`);
  }

  if (cmd === 'finditem') {
    const now = Date.now();
    if (now - user.lastFindItem < 5000) {
      const wait = Math.ceil((5000 - (now - user.lastFindItem)) / 1000);
      return message.reply(`⏳ Finditem cooldown: wait **${wait}s**.`);
    }
    user.lastFindItem = now;
    saveData();

    // small chance to find a totem
    const totemDrop = tryDropTotem(user, 'find');
    const item = rollItem();
    if (!item && !totemDrop) return message.reply('🔍 Nothing found this time.');
    if (item) {
      user.items.push(item);
      user.stats.itemsFound += 1;
    }
    if (totemDrop) user.stats.itemsFound = (user.stats.itemsFound || 0) + 1;
    saveData();

    const embed = new EmbedBuilder()
      .setTitle('🔍 Item Found!')
      .setColor(RARITY_COLOR[(item || totemDrop).rarity] || 0x00AAFF);
    if (item) {
      embed.addFields(
        { name: 'Item', value: `${item.emoji} ${item.name}`, inline: true },
        { name: 'Rarity', value: item.rarity, inline: true },
        { name: 'Uses', value: String(item.uses), inline: true },
        { name: 'Effect', value: item.desc },
      );
    }
    if (totemDrop) {
      embed.addFields({ name: '🗿 Totem Found!', value: `${totemDrop.emoji} **${totemDrop.name}** — ${totemDrop.desc}` });
    }
    return message.reply({ embeds: [embed] });
  }

  if (cmd === 'items') {
    if (user.items.length === 0) return message.reply('🎒 You have no items.');
    const lines = user.items.map(i => `${i.emoji} **${i.name}** ×${i.uses} — ${i.desc}`).join('\n');
    return message.reply({ embeds: [new EmbedBuilder().setTitle('🎒 Items').setColor(0x00AAFF).setDescription(lines.slice(0, 3900))] });
  }

  if (cmd === 'useitem') {
    const rawName = (args[0] || '').toLowerCase().replace(/[^a-z]/g, '');
    const count = Math.max(1, parseInt(args[1], 10) || 1);

    if (!rawName) {
      return message.reply('Usage: `!useitem <itemname> [count]` — e.g. `!useitem luckpotion 3`');
    }

    const match = user.items.find(it => it.name.toLowerCase().replace(/[^a-z]/g, '') === rawName);
    if (!match) return message.reply(`❌ You don't have **${args[0]}**.`);

    // Special: Bait Crate
    if (match.type === 'bait_crate' || match.name === 'Bait Crate') {
      const toOpen = Math.min(count, match.uses, 10);
      const allGot = [];
      for (let i = 0; i < toOpen; i++) allGot.push(...openBaitCrate(user));
      match.uses -= toOpen;
      if (match.uses <= 0) user.items = user.items.filter(i => i.id !== match.id);
      saveData();
      return message.reply({
        embeds: [new EmbedBuilder()
          .setTitle('📦 Bait Crate Opened!')
          .setColor(0x8D6E63)
          .setDescription(`Opened **${toOpen}x Bait Crate** and got:\n\n${allGot.map(x=>`• ${x}`).join('\n')}`)]
      });
    }

    // Special: Totem
    if (match.type === 'totem') {
      const toUse = Math.min(count, match.uses, 10);
      const results = [];
      for (let i = 0; i < toUse; i++) {
        const res = activateTotem(user, match);
        results.push(res.message || 'Activated.');
      }
      match.uses -= toUse;
      if (match.uses <= 0) user.items = user.items.filter(i => i.id !== match.id);
      saveData();
      return message.reply(results.join('\n'));
    }

    const toUse = Math.min(count, match.uses);
    if (toUse <= 0) return message.reply('❌ No uses left.');

    match.uses -= toUse;
    const leftMs = addActiveEffect(user, match.type, toUse);
    if (match.uses <= 0) user.items = user.items.filter(i => i.id !== match.id);
    saveData();

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🧪 Item Used')
          .setColor(0x00AAFF)
          .addFields(
            { name: 'Item', value: `${match.emoji} ${match.name}`, inline: true },
            { name: 'Used', value: `${toUse}`, inline: true },
            { name: 'Effect', value: match.desc },
            { name: 'Active For', value: `**${Math.ceil(leftMs / 60000)} min**`, inline: true },
          )
      ]
    });
  }

  if (cmd === 'useallitems') {
    if (user.items.length === 0) return message.reply('🎒 You have no items.');
    const target = (args[0] || 'all').toLowerCase();
    user.pendingConfirm = `useallitems:${target}`;
    saveData();
    return message.reply(`⚠️ Type \`!confirm\` to use **${target === 'all' ? 'ALL items' : target}**.`);
  }

  if (cmd === 'quests') {
    return message.reply({ embeds: [questsEmbed(user)] });
  }

  if (cmd === 'claim') {
    const qid = args[0];
    if (!qid) return message.reply('Usage: `!claim <quest id>` (e.g. `!claim q1`)');

    const q = QUESTS[qid];
    if (!q) return message.reply('❌ Quest not found.');
    if (q.type === 'multistage' || Array.isArray(q.stages)) {
      return message.reply('ℹ️ This is a multi-stage island quest. Travel to its island and use `!quest <number>` to hand in fish and claim the reward.');
    }

    const s = user.quests[qid] || { progress: 0, completed: false, claimed: false };
    if (s.claimed) return message.reply('❌ Quest already claimed.');
    if (!s.completed) return message.reply(`⚠️ Quest not completed yet (${s.progress || 0}/${q.target}).`);

    user.money += q.rewardMoney;
    addXP(user, q.rewardXP);
    if (q.rewardRod && !user.rods.includes(q.rewardRod)) user.rods.push(q.rewardRod);

    s.claimed = true;
    user.quests[qid] = s;
    user.stats.questsDone += 1;
    saveData();

    return message.reply(`🎁 Claimed **${q.name}**! +$${q.rewardMoney}, +${q.rewardXP} XP${q.rewardRod ? `, **${q.rewardRod}**` : ''}`);
  }

  if (cmd === 'activepotions') {
    const active = getActiveEffects(user);
    const lines = [];
    const names = {
      luck: '🍀 Luck Potion',
      lure: '⚡ Lure Potion',
      xp: '✨ XP Potion',
      weight: '⚖️ Weight Charm',
      money: '💰 Money Bag',
    };

    for (const [type, ms] of Object.entries(active)) {
      if (ms <= 0) continue;
      const totalSec = Math.ceil(ms / 1000);
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      const left = h > 0 ? `**${h}h ${m}m ${s}s**` : m > 0 ? `**${m}m ${s}s**` : `**${s}s**`;
      lines.push(`${names[type] || type} — ${left}`);
    }

    if (lines.length === 0) return message.reply('🧪 No active potions.');

    const desc = lines.join('\n');
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🧪 Active Potions')
          .setColor(0x00AAFF)
          .setDescription(desc.length > 4000 ? desc.slice(0, 3980) + '\n...' : desc)
      ]
    });
  }

  if (cmd === 'quest') {
    const island = user.currentIsland;
    const quests = ISLAND_QUESTS[island];

    if (!quests || quests.length === 0) {
      if (island === WINTER_EVENT.island) {
        return message.reply({
          embeds: [new EmbedBuilder()
            .setTitle(`📜 Quests — ${island}`)
            .setColor(0xE63946)
            .setDescription(
              'The folk of **Fischmas Village** have their own festive quests!\n\n' +
              'Use `!event` to see every NPC, `!elf` for elf quests and `!gingerbread` for Gingerbread Town quests.'
            )
            .setThumbnail(IMG.Fischmas)]
        });
      }
      return message.reply('❌ No quests available on this island.');
    }

    const numArg = args[0];

    // Без номера — список
    if (!numArg) {
      const lines = quests.map((q, i) => {
        const state = user.quests[q.id] || {};
        let status;
        if (q.type === 'multistage') {
          const msQuest = QUESTS[q.questId];
          const ms = getMultistageState(user, q.questId);
          const total = msQuest && Array.isArray(msQuest.stages) ? msQuest.stages.length : 0;
          status = ms.claimed
            ? '✅ Claimed'
            : !msQuest || total === 0
              ? '⚠️ Quest not configured'
              : ms.completed
                ? '🎁 Ready to claim'
                : `Stage ${Math.min(ms.stage + 1, total)}/${total}`;
        } else {
          status = state.completed
            ? '✅ Completed'
            : state.active
              ? `🎣 Active — need **${state.requiredFish || q.fish || '?'}**`
              : '📜 Available';
        }
        return `**${i + 1}.** ${q.npc} — ${q.dialogue}\nStatus: ${status}`;
      });

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`📜 Quests — ${island}`)
            .setColor(0x00AAFF)
            .setDescription(lines.join('\n\n') + '\n\nUse `!quest <number>` to accept/complete.')
        ]
      });
    }

    const idx = parseInt(numArg, 10) - 1;
    if (isNaN(idx) || idx < 0 || idx >= quests.length) {
      return message.reply(`❌ Quest number must be 1..${quests.length}.`);
    }

    const q = quests[idx];

    // ─── Многоэтапный квест ────────────────────────────────────────────────
    if (q.type === 'multistage') {
      const msQuest = QUESTS[q.questId];
      if (!msQuest || !Array.isArray(msQuest.stages) || msQuest.stages.length === 0) {
        return message.reply('❌ Quest error: multi-stage quest is not configured.');
      }

      const msState = getMultistageState(user, q.questId);
      const totalStages = msQuest.stages.length;

      if (msState.claimed) {
        return message.reply(`✅ You already completed **${q.npc}**'s quest.`);
      }

      // Текущий этап: проверяем рыбу и сдаём её
      if (!msState.completed) {
        const stageIndex = Math.min(msState.stage, totalStages - 1);
        const stage = msQuest.stages[stageIndex];
        const reqs = Array.isArray(stage.requirements) ? stage.requirements : [];
        const allMet = reqs.length > 0 && reqs.every(r => countFishInInventory(user, r.fish, r.mutation) >= r.count);

        if (!allMet) {
          const reqLines = reqs.map(r => {
            const have = countFishInInventory(user, r.fish, r.mutation);
            const done = have >= r.count ? '✅' : '▫️';
            return `${done} ${r.mutation ? `${r.mutation} ` : ''}${r.fish} — **${have}/${r.count}**`;
          }).join('\n');

          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setTitle(`📜 ${msQuest.name} — Stage ${stageIndex + 1}/${totalStages}`)
                .setColor(0x00AAFF)
                .setDescription(
                  `**Stage: ${stage.name || `Stage ${stageIndex + 1}`}**\n\n` +
                  `**${q.npc}** wants you to bring:\n\n${reqLines}\n\n` +
                  `After all stages, you'll need **$${msQuest.finalCost}** to obtain **${msQuest.rewardRod}**.`
                )
                .setThumbnail(q.npcImage || null)
            ]
          });
        }

        // Рыба есть — списываем её и продвигаем этап
        for (const r of reqs) consumeFishFromInventory(user, r.fish, r.mutation, r.count);
        msState.stage = stageIndex + 1;
        if (msState.stage >= totalStages) msState.completed = true;
        user.quests[q.questId] = msState;

        if (!msState.completed) {
          saveData();
          const nextStage = msQuest.stages[msState.stage];
          const nextReqs = (nextStage.requirements || []).map(r =>
            `• ${r.mutation ? `${r.mutation} ` : ''}${r.fish} ×${r.count}`
          ).join('\n');
          return message.reply({
            embeds: [
              new EmbedBuilder()
                .setTitle(`✅ Stage ${stageIndex + 1}/${totalStages} Complete!`)
                .setColor(0x00FF00)
                .setDescription(
                  `You handed over the offerings for **${stage.name || `Stage ${stageIndex + 1}`}**.\n\n` +
                  `**Next — Stage ${msState.stage + 1}/${totalStages}: ${nextStage.name || `Stage ${msState.stage + 1}`}**\n${nextReqs}\n\n` +
                  `Use \`!quest ${idx + 1}\` again when you have everything.`
                )
                .setThumbnail(q.npcImage || null)
            ]
          });
        }
      }

      // Все этапы пройдены — проверяем деньги и выдаём удочку
      if (user.money < msQuest.finalCost) {
        saveData();
        return message.reply(
          `🏁 All **${totalStages}** stages are complete! Bring **$${msQuest.finalCost}** to **${q.npc}** to get **${msQuest.rewardRod}** ` +
          `(you have **$${user.money}**). Use \`!quest ${idx + 1}\` again when you have enough.`
        );
      }

      claimMultistageReward(user, msQuest, msState);

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`🎁 ${msQuest.rewardRod} Obtained!`)
            .setColor(0x00FF00)
            .setDescription(
              `You completed all **${totalStages}** trials of **${msQuest.name}** and paid **$${msQuest.finalCost}**.\n\n` +
              `Reward: **${msQuest.rewardRod}**${msQuest.rewardXP ? `, +${msQuest.rewardXP} XP` : ''}`
            )
            .setThumbnail(q.npcImage || null)
        ]
      });
    }

    // ─── Обычный квест ─────────────────────────────────────────────────────
    const state = user.quests[q.id] || { progress: 0, completed: false, claimed: false, active: false };

    if (state.completed) {
      return message.reply(`✅ You already completed **${q.npc}**'s quest.`);
    }

    if (state.active) {
      const required = state.requiredFish || q.fish;
      if (!required) {
        return message.reply('❌ Quest error: no required fish set.');
      }

      const fishIdx = user.inventory.findIndex(
        f => f.name.toLowerCase() === required.toLowerCase()
      );

      if (fishIdx === -1) {
        return message.reply(`🎣 Quest active: catch **${required}** and use \`!quest ${idx + 1}\` again.`);
      }

      const fish = user.inventory[fishIdx];
      user.inventory.splice(fishIdx, 1);

      user.money += q.rewardMoney || 0;
      addXP(user, q.rewardXP || 0);
      if (q.rewardRod && !user.rods.includes(q.rewardRod)) {
        user.rods.push(q.rewardRod);
      }

      state.active = false;
      state.completed = true;
      state.claimed = true;
      user.quests[q.id] = state;
      user.stats.questsDone = (user.stats.questsDone || 0) + 1;
      saveData();

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle('🎁 Quest Complete!')
            .setColor(0x00FF00)
            .setDescription(
              `You gave **${fish.name}** to **${q.npc}**.\n\n` +
              `Reward: $${q.rewardMoney || 0}, ${q.rewardXP || 0} XP` +
              (q.rewardRod ? `, **${q.rewardRod}**` : '')
            )
            .setThumbnail(q.npcImage || null)
        ]
      });
    }

    let requiredFish = q.fish;
    if (!requiredFish && q.randomFromIsland) {
      const pool = FISH.filter(f => f.island === q.randomFromIsland);
      if (pool.length > 0) {
        const randomFish = pool[Math.floor(Math.random() * pool.length)];
        requiredFish = randomFish.name;
      }
    }

    if (!requiredFish) {
      return message.reply('❌ Quest error: no fish available for this island.');
    }

    state.active = true;
    state.requiredFish = requiredFish;
    state.progress = 0;
    state.completed = false;
    state.claimed = false;
    user.quests[q.id] = state;
    saveData();

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`📜 Quest: ${q.npc}`)
          .setColor(0x00AAFF)
          .setDescription(
            `Catch **${requiredFish}** on **${island}** and return to **${q.npc}**.\n\n` +
            `Use \`!quest ${idx + 1}\` again after catching it.`
          )
          .setThumbnail(q.npcImage || null)
      ]
    });
  }

  // ─── Зимний ивент «Fischmas» ────────────────────────────────────────────────
  if (cmd === 'event' || cmd === 'fischmas' || cmd === 'xmas') {
    const subRaw = (args[0] || '').toLowerCase();
    const sub = subRaw.replace(/\s+/g, '_');

    if (sub === 'fish') {
      const list = FISH.filter(f => f.event);
      const lines = list.map(f =>
        `**${f.name}** — ${f.rarity} • ${f.weight[0]}–${f.weight[1]} kg • $${f.price} • ${f.xp} XP`
      ).join('\n');
      return message.reply({
        embeds: [new EmbedBuilder()
          .setTitle('🐟 Fischmas Event Fish')
          .setColor(0xE63946)
          .setDescription(
            `All **Fischmas event fish** live on the 🏝️ **${WINTER_EVENT.island}** island — ` +
            `\`!unlock ${WINTER_EVENT.island}\` is free and \`!travel ${WINTER_EVENT.island}\` takes you there.\n\n${lines}`
          )
          .setThumbnail(IMG.Fischmas)]
      });
    }

    if (sub === 'mutations' || sub === 'muts') {
      const sources = {
        Frozen: 'Sub-Zero enchant (20%) • event rolls',
        Festive: 'Candy Cane Rod passive (10%) • event rolls',
        Jolly: 'Antler Rod passive (25%) • event rolls',
        Gingerbread: 'Gingerbread Rod passive (25%) • event rolls',
        Peppermint: 'Peppermint Rod passive (25%) • event rolls',
        Merry: 'Christmas Tree Rod passive (25%) • event rolls',
        Baubled: 'event rolls',
        Ribboned: 'Ribboned enchant (10%) • event rolls',
        Holly: 'Holiday enchant (20% Holiday/Holly) • event rolls',
        Holiday: 'Holiday enchant (20% Holiday/Holly) • event rolls',
        'Jingle Bell': 'Santa enchant (6%) • event rolls',
        Northstar: 'Northstar enchant duplicate (10%) • event rolls',
      };
      const lines = EVENT_MUTATION_POOL.map(m =>
        `**${m.name}** — ×${m.mult}${sources[m.name] ? ` — *${sources[m.name]}*` : ''}`
      ).join('\n');
      return message.reply({
        embeds: [new EmbedBuilder()
          .setTitle('✨ Fischmas Mutations')
          .setColor(0xE63946)
          .setDescription(
            `Every catch has a **${Math.round(WINTER_EVENT.naturalMutationChance * 100)}%** chance to roll a festive Fischmas mutation ` +
            `(×${WINTER_EVENT.stormMutationChanceMult} during 🌟 **Northstar Borealis**).\n\n${lines}\n\n` +
            `Festive-mutation enchants: 🎄 Holiday, 🌟 Northstar, 🎀 Ribboned, 🎅 Santa, ❄️ Frostbite — enchant rods with \`!enchant <rod>\`.`
          )
          .setThumbnail(IMG.Fischmas)]
      });
    }

    if (sub === 'rods') {
      const list = Object.values(RODS).filter(r => r.eventMutation);
      const lines = list.map(r =>
        `**${r.name}** — Lure ${r.lure}% • Luck ${r.luck}% • Progress ×${r.progress} • Max ${r.weight} kg • XP ×${r.xpMult}\n` +
        `*${r.desc}*`
      ).join('\n\n');
      return message.reply({
        embeds: [new EmbedBuilder()
          .setTitle('🎣 Fischmas Event Rods')
          .setColor(0xE63946)
          .setDescription(lines + '\n\nThese rods are only obtained from Fischmas NPC quests — use `!event` to see them.')
          .setThumbnail(IMG.ChristmasTreeRod)]
      });
    }

    if (sub === 'weather') {
      const weather = getWeather();
      const nsb = WEATHERS.find(w => w.name === 'Northstar Borealis');
      return message.reply({
        embeds: [new EmbedBuilder()
          .setTitle('🌟 Fischmas Weather')
          .setColor(0xE63946)
          .setDescription(
            `Current weather: ${weather.emoji} **${weather.name}**\n` +
            `Rarity boost: **+${weather.rarityBoost}** • Weight boost: **+${Math.round(weather.weightBoost * 100)}%**\n\n` +
            `**${nsb.emoji} ${nsb.name}**\nRarity boost: **+${nsb.rarityBoost}** • Weight boost: **+${Math.round(nsb.weightBoost * 100)}%**\n` +
            `While it is active: festive mutation chance ×${WINTER_EVENT.stormMutationChanceMult} on every catch.\n\n` +
            `*${nsb.desc}*`
          )]
      });
    }

    // Конкретный квест: !event <number> или !event <npc>
    let picked = null;
    if (/^\d+$/.test(subRaw)) {
      const idx = parseInt(subRaw, 10) - 1;
      picked = WINTER_EVENT.quests[idx] || null;
      if (!picked) {
        return message.reply(`❌ Event quest number must be 1..${WINTER_EVENT.quests.length}.`);
      }
    } else if (subRaw) {
      picked = WINTER_EVENT.quests.find(q => q.id === sub || q.npc.toLowerCase() === subRaw || q.npc.toLowerCase().replace(/\s+/g, '') === subRaw.replace(/\s+/g, ''))
        || WINTER_EVENT.quests.find(q => q.npc.toLowerCase().includes(subRaw) || q.id.includes(sub));
      if (!picked) {
        return message.reply('❌ Unknown Fischmas quest. Use `!event` to see all event quests.');
      }
    }

    if (picked) {
      const num = WINTER_EVENT.quests.indexOf(picked) + 1;
      return message.reply(runEventQuest(user, picked, `!event ${num}`));
    }

    // Обзор ивента + список квестов
    const weather = getWeather();
    const lines = WINTER_EVENT.quests.map((q, i) => {
      const g = WINTER_EVENT.groups[q.group];
      return `**${i + 1}.** ${g ? g.emoji : '🎁'} ${q.npc} — *${q.name}* — ${eventQuestStatus(user, q)}`;
    });
    const stormNote = weather.name === 'Northstar Borealis'
      ? `\n🌟 **Northstar Borealis** is active! Festive mutation chance ×${WINTER_EVENT.stormMutationChanceMult}.`
      : '';
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle('🎄 Fischmas Winter Event')
        .setColor(0xE63946)
        .setDescription(
          `The **Fischmas** season is here! Elves, gingerbread folk and Santa need your help — and all festive fish live on their own island.\n\n` +
          `🏝️ **Event island: ${WINTER_EVENT.island}** (free, already unlocked) — travel with \`!travel ${WINTER_EVENT.island}\` to catch every Fischmas fish.\n` +
          `Weather: ${weather.emoji} **${weather.name}**${stormNote}\n\n` +
          `**Fischmas Quests**\n${lines.join('\n')}\n\n` +
          `Use \`!event <number>\` or \`!event <npc>\` to accept / hand in a quest.\n` +
          `\`!elf\` — elf quests • \`!gingerbread\` — Gingerbread Town quests • \`!advent\` — daily Advent Calendar gift\n` +
          `\`!event fish\` • \`!event mutations\` • \`!event rods\` • \`!event weather\``
        )
        .setThumbnail(IMG.Fischmas)]
    });
  }

  if (cmd === 'elf' || cmd === 'elves') {
    const group = WINTER_EVENT.quests
      .map((q, i) => ({ q, n: i + 1 }))
      .filter(x => x.q.group === 'elves');
    if (args[0] && /^\d+$/.test(args[0])) {
      const pick = group[parseInt(args[0], 10) - 1];
      if (!pick) return message.reply(`❌ Elf quest number must be 1..${group.length}.`);
      return message.reply(runEventQuest(user, pick.q, `!elf ${parseInt(args[0], 10)}`));
    }
    const g = WINTER_EVENT.groups.elves;
    const lines = group.map((x, i) =>
      `**${i + 1}.** ${x.q.npc} — *${x.q.name}* — ${eventQuestStatus(user, x.q)}\n` +
      `> ${x.q.dialogue}\n` +
      `Reward: $${x.q.rewardMoney || 0}, ${x.q.rewardXP || 0} XP` +
      (x.q.rewardRod ? `, **${x.q.rewardRod}**` : '') +
      (x.q.rewardItems && x.q.rewardItems.length ? ', ' + x.q.rewardItems.map(it => `${it.name} ×${it.count}`).join(', ') : '')
    ).join('\n\n');
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle(`${g.emoji} ${g.name} — Fischmas Quests`)
        .setColor(0x2A9D8F)
        .setDescription(`${g.desc}\n\n${lines}\n\nUse \`!elf <number>\` to accept / hand in an elf quest.`)
        .setThumbnail(IMG.TomElf)]
    });
  }

  if (cmd === 'gingerbread' || cmd === 'ginger' || cmd === 'gingerbreadtown') {
    const group = WINTER_EVENT.quests
      .map((q, i) => ({ q, n: i + 1 }))
      .filter(x => x.q.group === 'gingerbread');
    if (args[0] && /^\d+$/.test(args[0])) {
      const pick = group[parseInt(args[0], 10) - 1];
      if (!pick) return message.reply(`❌ Gingerbread quest number must be 1..${group.length}.`);
      return message.reply(runEventQuest(user, pick.q, `!gingerbread ${parseInt(args[0], 10)}`));
    }
    const g = WINTER_EVENT.groups.gingerbread;
    const lines = group.map((x, i) =>
      `**${i + 1}.** ${x.q.npc} — *${x.q.name}* — ${eventQuestStatus(user, x.q)}\n` +
      `> ${x.q.dialogue}\n` +
      `Reward: $${x.q.rewardMoney || 0}, ${x.q.rewardXP || 0} XP` +
      (x.q.rewardRod ? `, **${x.q.rewardRod}**` : '') +
      (x.q.rewardItems && x.q.rewardItems.length ? ', ' + x.q.rewardItems.map(it => `${it.name} ×${it.count}`).join(', ') : '')
    ).join('\n\n');
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle(`${g.emoji} ${g.name} — Fischmas Quests`)
        .setColor(0xB5651D)
        .setDescription(`${g.desc}\n\n${lines}\n\nUse \`!gingerbread <number>\` to accept / hand in a Gingerbread Town quest.`)
        .setThumbnail(IMG.GingerbreadMan)]
    });
  }

  if (cmd === 'advent' || cmd === 'adventcalendar' || cmd === 'calendar') {
    const now = Date.now();
    const cooldown = 24 * 60 * 60 * 1000;
    const last = user.lastAdvent || 0;
    if (now - last < cooldown) {
      const left = cooldown - (now - last);
      const h = Math.floor(left / 3600000);
      const m = Math.floor((left % 3600000) / 60000);
      return message.reply(`⏳ Today's Advent Calendar door is already open. Next gift in **${h}h ${m}m**.`);
    }
    user.lastAdvent = now;
    const rewards = [];
    const money = 1000 + Math.floor(Math.random() * 2000);
    user.money += money;
    rewards.push(`$${money}`);
    const xp = 250 + Math.floor(Math.random() * 250);
    addXP(user, xp);
    rewards.push(`${xp} XP`);
    const peps = 30 + Math.floor(Math.random() * 46); // 30-75
    user.peppermints = (user.peppermints || 0) + peps;
    rewards.push(`🍬 ${peps} Peppermints`);
    const roll = Math.random();
    if (roll < 0.35) {
      user.items.push(createEventRewardItem('Enchant Relic'));
      rewards.push('🔮 Enchant Relic ×1');
    } else if (roll < 0.60) {
      user.items.push(createEventRewardItem('Luck Potion'));
      rewards.push('🍀 Luck Potion ×1');
    } else if (roll < 0.80) {
      user.items.push(createEventRewardItem('XP Potion'));
      rewards.push('✨ XP Potion ×1');
    } else {
      const ev = pickEventFish(1);
      if (ev) {
        const m = rollEventMutation();
        const fish = {
          id: ++fishCounter,
          name: ev.name,
          rarity: ev.rarity,
          weight: +((ev.weight[0] + Math.random() * (ev.weight[1] - ev.weight[0]))).toFixed(2),
          price: Math.round(ev.price * (m ? m.mult : 1)),
          mutation: m ? m.name : undefined,
          mutationMult: m ? m.mult : undefined,
        };
        user.inventory.push(fish);
        if (!user.fishbook) user.fishbook = {};
        user.fishbook[ev.name] = (user.fishbook[ev.name] || 0) + 1;
        rewards.push(`${m ? m.name + ' ' : ''}**${ev.name}** (${ev.rarity}${m ? `, ×${m.mult}` : ''})`);
      }
    }
    saveData();
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle(`🎁 Advent Calendar — Day ${new Date().getUTCDate()}`)
        .setColor(0xE63946)
        .setDescription(`You open today's Fischmas door and find:\n\n${rewards.map(r => `• ${r}`).join('\n')}\n\nCome back tomorrow for another gift!`)
        .setThumbnail(IMG.Fischmas)]
    });
  }

  // ─── Лавка Мерлина на Sunstone Island ───────────────────────────────────────
  if (cmd === 'pepshop' || cmd === 'peppermintshop' || cmd === 'xmasshop' || cmd === 'presents' || cmd === 'presentsshop') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'buy') {
      const key = args.slice(1).join(' ').trim();
      const item = getPepShopItem(key);
      if (!item) return message.reply('❌ Unknown item. Use `!pepshop` to see the Peppermint Shop.');
      const res = buyPeppermintItem(user, item);
      if (!res.ok) return message.reply(`❌ ${res.reason}`);
      return message.reply(`🍬 ${res.text}`);
    }
    // !pepshop <number>
    if (/^\d+$/.test(sub)) {
      const item = PEPPERMINT_SHOP[parseInt(sub, 10) - 1];
      if (!item) return message.reply(`❌ Item number must be 1..${PEPPERMINT_SHOP.length}.`);
      const res = buyPeppermintItem(user, item);
      if (!res.ok) return message.reply(`❌ ${res.reason}`);
      return message.reply(`🍬 ${res.text}`);
    }
    return message.reply({
      embeds: [peppermintShopEmbed(user)],
      components: peppermintShopComponents(message.author.id),
    });
  }

  if (cmd === 'merlin' || cmd === 'merlinshop') {
    if (user.currentIsland !== MERLIN_SHOP.island) {
      return message.reply({
        embeds: [new EmbedBuilder()
          .setTitle('🧙 Merlin\'s Shop')
          .setColor(0x9B59B6)
          .setDescription(`Merlin lives at the top of **${MERLIN_SHOP.island}**. Travel there with \`!travel ${MERLIN_SHOP.island}\` to visit his shop.`)
          .setThumbnail(MERLIN_SHOP.npcImage)]
      });
    }

    const sub = (args[0] || '').toLowerCase();
    if (['buy', 'luck', 'relic', 'relics', 'potion', 'luckpotion', 'luckypotion', 'enchantrelic'].includes(sub)) {
      const isBuyWord = sub === 'buy';
      const keyArg = isBuyWord ? args[1] : args[0];
      const countArg = isBuyWord ? args[2] : args[1];
      const ware = getMerlinWare(keyArg);
      if (!ware) {
        return message.reply('Usage: `!merlin buy <luck|relic> [count]` — e.g. `!merlin buy relic 2`');
      }
      const count = Math.max(1, Math.min(100, parseInt(countArg, 10) || 1));
      const res = buyFromMerlin(user, ware, count);
      if (!res.ok) {
        return message.reply(`❌ Not enough money! **${count}× ${ware.emoji} ${ware.name}** costs **$${res.price}**, you have **$${user.money}**.`);
      }
      return message.reply({
        embeds: [new EmbedBuilder()
          .setTitle('🧙 Merlin\'s Shop — Purchase Complete')
          .setColor(0x00FF00)
          .setDescription(
            `*"I was trying to recreate a Cosmic Relic... but for you, a fair trade."*\n\n` +
            `Bought **${count}× ${ware.emoji} ${ware.name}** for **$${res.price}**.\n` +
            `New balance: **$${user.money}**\n\n` +
            (ware.key === 'relic'
              ? 'Use `!enchant <rod>` or `!reenchant <rod>` to spend your relics.'
              : 'Use `!useitem luckpotion [count]` to drink a potion.')
          )
          .setThumbnail(MERLIN_SHOP.npcImage)]
      });
    }

    const lines = MERLIN_SHOP.wares.map(w => {
      const bundles = w.bundles.map(b => `×${b.count} — $${b.price.toLocaleString('en-US')}`).join(' • ');
      return `${w.emoji} **${w.name}** — *${w.desc}*\n${bundles}`;
    }).join('\n\n');
    const options = [];
    for (const w of MERLIN_SHOP.wares) {
      for (const b of w.bundles) {
        options.push({
          label: `${w.name} ×${b.count} — $${b.price.toLocaleString('en-US')}`,
          description: w.desc,
          value: `${w.key}:${b.count}`,
        });
      }
    }
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle('🧙 Merlin\'s Shop — Sunstone Island')
        .setColor(0x9B59B6)
        .setDescription(
          `*"I can grant you relics of power... and a little luck for the road."*\n\n${lines}\n\n` +
          `Select a bundle below to buy it, or use \`!merlin buy <luck|relic> [count]\`.\n` +
          `Balance: **$${user.money}**`
        )
        .setThumbnail(MERLIN_SHOP.npcImage)],
      components: [new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`merlinbuy:${message.author.id}`)
          .setPlaceholder('Buy from Merlin')
          .addOptions(options)
      )],
    });
  }

  if (cmd === 'mastery' || cmd === 'rodmastery') {
    const rodName = args.join(' ').trim() || user.equippedRod;
    const rod = RODS[rodName];
    if (!rod) return message.reply('❌ Unknown rod. Usage: `!mastery [rod name]`');
    const m = getRodMastery(user, rodName);
    const next = m.next ? `Next: Lv.${m.next.level} (${m.next.title}) at ${m.next.catches} catches` : 'MAX LEVEL';
    const barMax = m.next ? m.next.catches : ROD_MASTERY_LEVELS[ROD_MASTERY_LEVELS.length-1].catches;
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle(`🎣 Rod Mastery — ${rodName}`)
        .setColor(0x8E44AD)
        .setDescription(
          `Level: **Lv.${m.level}** (${m.title})\n` +
          `Catches: **${m.catches}**\n` +
          `Bonus: +${Math.round((m.luckMult - 1) * 100)}% luck, +${Math.round((m.lureMult - 1) * 100)}% lure\n` +
          `${next}`
        )
        .setFooter({ text: 'Mastery increases as you catch fish with this rod.' })]
    });
  }

  if (cmd === 'totem' || cmd === 'totems' || cmd === 'usetotem') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'use' || sub === 'activate' || cmd === 'usetotem') {
      const name = (cmd === 'usetotem' ? args.join(' ') : args.slice(1).join(' ')).trim();
      if (!name) return message.reply('Usage: `!totem use <totem name>`');
      const idx = user.items.findIndex(i => i.type === 'totem' && i.name.toLowerCase().replace(/[^a-z0-9]/g,'').includes(name.toLowerCase().replace(/[^a-z0-9]/g,'')));
      if (idx === -1) return message.reply(`❌ You don't have that totem. See your totems with \`!totems\`.`);
      const item = user.items[idx];
      item.uses -= 1;
      const res = activateTotem(user, item);
      if (item.uses <= 0) user.items.splice(idx, 1);
      saveData();
      return message.reply(res.message || 'Totem activated.');
    }
    if (sub === 'buy') {
      const name = args.slice(1).join(' ').trim();
      const shop = TOTEM_SHOP_BY_ISLAND[getFishingIsland(user)] || TOTEM_SHOP_BY_ISLAND[user.currentIsland] || [];
      const found = shop.find(s => s.name.toLowerCase().replace(/[^a-z0-9]/g,'').includes(name.toLowerCase().replace(/[^a-z0-9]/g,'')) || name.toLowerCase().replace(/[^a-z0-9]/g,'').includes(s.name.toLowerCase().replace(/[^a-z0-9]/g,'')));
      if (!found) return message.reply('❌ That totem is not sold here. Use `!totems shop` to see what is sold at this location.');
      if (user.money < found.price) return message.reply(`❌ Need **$${found.price}** (you have $${user.money}).`);
      user.money -= found.price;
      const item = createTotemItem(found.name);
      user.items.push(item);
      saveData();
      return message.reply(`${item.emoji} Bought **${item.name}** for **$${found.price}**. Activate with \`!totem use ${item.name}\`.`);
    }
    if (sub === 'shop' || sub === 'buylist' || sub === 'store') {
      const loc = getFishingIsland(user);
      const shop = TOTEM_SHOP_BY_ISLAND[loc] || TOTEM_SHOP_BY_ISLAND[user.currentIsland] || [];
      if (shop.length === 0) return message.reply(`No totems sold at **${user.currentIsland}**. Travel to another island and check \`!totems shop\`.`);
      const lines = shop.map(s => `${TOTEMS[s.name]?.emoji || '🗿'} **${s.name}** — $${s.price} — ${TOTEMS[s.name]?.desc || ''}`).join('\n');
      return message.reply({ embeds: [new EmbedBuilder().setTitle(`🗿 Totem Shop — ${user.currentIsland}`).setColor(0x6D4C41).setDescription(lines + '\n\nBuy with `!totem buy <name>`. You can also find/fish totems rarely.')] });
    }
    // list owned
    const owned = (user.items || []).filter(i => i.type === 'totem');
    const lines = owned.length ? owned.map(i => `${i.emoji} **${i.name}** x${i.uses} — ${i.desc}`).join('\n') : '*(none)*';
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle('🗿 Totems')
        .setColor(0x6D4C41)
        .setDescription(`**Your totems:**\n${lines}\n\nUse \`!totem use <name>\` to activate.\nUse \`!totem shop\` to see totems sold at your current location.\nBuy with \`!totem buy <name>\`.\n\nTotems can also be found (rare) and fished (very rare).`)]
    });
  }

  if (cmd === 'buybaitcrate' || cmd === 'buybait' || cmd === 'baitcrate') {
    const count = Math.max(1, Math.min(20, parseInt(args[0], 10) || 1));
    const price = 350 * count;
    if (user.money < price) return message.reply(`❌ Need **$${price}** for ${count}x Bait Crate (you have $${user.money}).`);
    user.money -= price;
    for (let i = 0; i < count; i++) {
      user.items.push({ id: ++itemCounter, type: 'bait_crate', name: 'Bait Crate', emoji: '📦', desc: 'Open to get random bait (1-3 types)', uses: 1, value: 250, rarity: 'Uncommon' });
    }
    saveData();
    return message.reply(`📦 Bought **${count}x Bait Crate** for **$${price}**. Open with \`!useitem baitcrate [count]\` or \`!opencrate [count]\`.`);
  }

  if (cmd === 'opencrate' || cmd === 'openbaitcrate' || cmd === 'opencrates') {
    const count = Math.max(1, Math.min(20, parseInt(args[0], 10) || 1));
    const crateIndexes = [];
    for (let i = 0; i < user.items.length; i++) {
      const it = user.items[i];
      if (it && (it.type === 'bait_crate' || it.name === 'Bait Crate') && (it.uses || 0) > 0) crateIndexes.push(i);
    }
    if (crateIndexes.length === 0) return message.reply('❌ You have no Bait Crates. Buy with `!buybaitcrate [count]`.');
    let remaining = count;
    const allGot = [];
    // consume from end
    for (let i = crateIndexes.length - 1; i >= 0 && remaining > 0; i--) {
      const it = user.items[crateIndexes[i]];
      while ((it.uses || 0) > 0 && remaining > 0) {
        allGot.push(...openBaitCrate(user));
        it.uses -= 1;
        remaining -= 1;
      }
    }
    user.items = user.items.filter(it => !((it.type === 'bait_crate' || it.name === 'Bait Crate') && (it.uses || 0) <= 0));
    saveData();
    const opened = count - remaining;
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle('📦 Bait Crates Opened!')
        .setColor(0x8D6E63)
        .setDescription(`Opened **${opened}x Bait Crate**${opened < count ? ` (you asked for ${count})` : ''} and got:\n\n${allGot.map(x=>`• ${x}`).join('\n')}`)]
    });
  }

  if (cmd === 'bait' || cmd === 'baits') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'use' || sub === 'equip') {
      const name = args.slice(1).join(' ');
      const b = getBait(name);
      if (!b) return message.reply('❌ Unknown bait. Use `!bait` to see baits.');
      if ((user.bait?.[b.name] || 0) <= 0) return message.reply(`❌ You don't have **${b.name}**. Craft it with \`!bait craft ${b.name}\`.`);
      user.equippedBait = b.name;
      saveData();
      return message.reply(`${b.emoji} Equipped **${b.name}** (x${user.bait[b.name]}). It will be consumed on your next catch.`);
    }
    if (sub === 'none' || sub === 'unequip') {
      user.equippedBait = null;
      saveData();
      return message.reply('✅ Bait unequipped.');
    }
    if (sub === 'craft') {
      let parts = args.slice(1);
      let craftCount = 1;
      if (parts.length > 1 && /^\d+$/.test(parts[parts.length - 1])) {
        craftCount = Math.max(1, Math.min(100, parseInt(parts.pop(), 10) || 1));
      } else if (parts.length > 1 && /^\d+$/.test(parts[0])) {
        craftCount = Math.max(1, Math.min(100, parseInt(parts.shift(), 10) || 1));
      }
      const name = parts.join(' ');
      const b = getBait(name);
      if (!b) return message.reply('❌ Unknown bait. Use `!bait` to see recipes. Usage: `!bait craft <name> [count]`');
      const inv = user.inventory || [];
      // find matching fish indexes
      const matches = [];
      for (let i = 0; i < inv.length; i++) {
        const f = inv[i];
        const base = FISH.find(x => x.name === f.name);
        if (!base) continue;
        if (b.craft.eventFish && base.event) matches.push(i);
        else if (b.craft.oceanFish && base.island === 'Ocean') matches.push(i);
        else if (b.craft.anyRarity && base.rarity === b.craft.anyRarity) matches.push(i);
      }
      const needPerCraft = b.craft.count;
      const possible = Math.floor(matches.length / needPerCraft);
      if (possible <= 0) {
        const need = b.craft.eventFish ? 'Fischmas event fish' : b.craft.oceanFish ? 'Ocean fish' : `${b.craft.anyRarity} fish`;
        return message.reply(`❌ Need **${needPerCraft} ${need}** in inventory to craft **${b.name}** (you have ${matches.length}).`);
      }
      const toCraft = Math.min(craftCount, possible);
      const totalNeed = toCraft * needPerCraft;
      // remove from end to keep indexes stable
      const toRemove = matches.slice(-totalNeed).sort((a,b)=>b-a);
      for (const idx of toRemove) inv.splice(idx, 1);
      if (!user.bait) user.bait = {};
      const gained = toCraft * (b.craft.gives || 1);
      user.bait[b.name] = (user.bait[b.name] || 0) + gained;
      saveData();
      const skipped = craftCount > toCraft ? ` (crafted ${toCraft}/${craftCount} due to materials)` : '';
      return message.reply(`${b.emoji} Crafted **${gained}x ${b.name}**${skipped}! You now have x${user.bait[b.name]}. Equip with \`!bait use ${b.name}\`.`);
    }
    // list
    const lines = Object.values(BAITS).map(b => {
      const owned = (user.bait && user.bait[b.name]) || 0;
      const eq = user.equippedBait === b.name ? ' ✅ equipped' : '';
      const need = b.craft.eventFish ? `${b.craft.count} Fischmas fish` : b.craft.oceanFish ? `${b.craft.count} Ocean fish` : `${b.craft.count} ${b.craft.anyRarity} fish`;
      return `${b.emoji} **${b.name}** — ${b.desc}\nCraft: ${need} → ${b.craft.gives} | You have: x${owned}${eq}`;
    }).join('\n\n');
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle('🪱 Bait')
        .setColor(0x8D6E63)
        .setDescription(`Craft bait from fish, equip it, and get a bonus on your next catch.\n\n${lines}\n\nCommands: \`!bait craft <name> [count]\`, \`!bait use <name>\`, \`!bait none\``)]
    });
  }

  if (cmd === 'contracts' || cmd === 'contract' || cmd === 'dailycontracts') {
    const sub = (args[0] || '').toLowerCase();
    const contracts = ensureContracts(user);
    if (sub === 'claim') {
      const which = (args[1] || '').toLowerCase();
      const targets = (which === 'all')
        ? contracts.list.filter(c => c.done && !c.claimed)
        : contracts.list.filter(c => (c.id === which || c.id === 'c' + which || String(contracts.list.indexOf(c) + 1) === which) && c.done && !c.claimed);
      if (targets.length === 0) return message.reply('❌ No completed contracts to claim. Use `!contracts` to see progress.');
      let money = 0, pep = 0;
      for (const c of targets) { c.claimed = true; money += c.rewardMoney || 0; pep += c.rewardPeppermints || 0; }
      user.money += money;
      user.peppermints = (user.peppermints || 0) + pep;
      saveData();
      return message.reply(`📜 Claimed ${targets.length} contract(s)! Reward: **$${money}**, 🍬 **${pep}** Peppermints.`);
    }
    const lines = contracts.list.map((c, i) => {
      const status = c.claimed ? '✅ Claimed' : c.done ? '🎁 Ready to claim' : `🔄 ${c.progress}/${c.need}`;
      return `**${i + 1}.** ${c.desc}\n${status} • Reward: $${c.rewardMoney}, 🍬 ${c.rewardPeppermints}`;
    }).join('\n\n');
    return message.reply({
      embeds: [new EmbedBuilder()
        .setTitle(`📜 Daily Contracts (${contracts.dateKey})`)
        .setColor(0x00B8D9)
        .setDescription(lines + '\n\nUse `!contracts claim <1|2|3|all>` to claim completed contracts. New contracts every day (UTC).')]
    });
  }

  if (cmd === 'achievements' || cmd === 'ach' || cmd === 'achievement') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'claim' || sub === 'claimall') {
      const want = (args[1] || '').toLowerCase();
      const all = buildAchievements();
      const toClaim = [];
      for (const ach of all) {
        const claimed = !!(user.achievements && user.achievements.claimed && user.achievements.claimed[ach.id]);
        if (claimed) continue;
        const p = getAchievementProgress(user, ach);
        if (!p.done) continue;
        if (sub === 'claimall' || want === 'all' || ach.id.toLowerCase() === want) toClaim.push(ach);
      }
      if (toClaim.length === 0) {
        return message.reply(sub === 'claimall' ? '❌ No ready achievements to claim.' : '❌ Nothing to claim. Use `!ach` to see achievement IDs and progress.');
      }
      let totalMoney = 0;
      let totalPep = 0;
      for (const ach of toClaim) {
        user.achievements.claimed[ach.id] = true;
        totalMoney += ach.rewardMoney || 0;
        totalPep += ach.rewardPeppermints || 0;
        if (ach.rewardRod && !user.rods.includes(ach.rewardRod)) user.rods.push(ach.rewardRod);
      }
      user.money += totalMoney;
      user.peppermints = (user.peppermints || 0) + totalPep;
      saveData();
      const names = toClaim.map(a => a.name).join(', ');
      return message.reply(`🏅 Claimed **${toClaim.length}** achievement(s): ${names}\nReward: $${totalMoney}, 🍬 ${totalPep} Peppermints`);
    }
    const page = Math.max(1, parseInt(args[0], 10) || 1);
    return message.reply({ embeds: [achievementsEmbed(user, page)] });
  }

  if (cmd === 'changelog' || cmd === 'changelogs' || cmd === 'updates') {
    const total = getChangelogTotalPages();
    return message.reply({
      embeds: [changelogEmbed(1)],
      components: [changelogButtons(message.author.id, 1, total)],
    });
  }

  if (cmd === 'top') {
    const sortBy = args[0] ? args[0].toLowerCase() : 'money';
    return message.reply({ embeds: [topEmbed(sortBy)] });
  }

  if (cmd === 'info' || cmd === 'help') return message.reply({ embeds: [infoEmbed()] });

  if (cmd === 'daily') {
    const now = Date.now();
    const cooldown = 24 * 60 * 60 * 1000;
    if (now - user.lastDaily < cooldown) {
      const left = cooldown - (now - user.lastDaily);
      const h = Math.floor(left / 3600000);
      const m = Math.floor((left % 3600000) / 60000);
      return message.reply(`⏳ Daily already claimed. Next in **${h}h ${m}m**.`);
    }
    user.lastDaily = now;
    user.money += 500;
    addXP(user, 100);
    const baseItem = rollItem() || ITEMS[Math.floor(Math.random() * ITEMS.length)];
    const newItem = {
      id: ++itemCounter,
      type: baseItem.type,
      name: baseItem.name,
      emoji: baseItem.emoji,
      desc: baseItem.desc,
      uses: baseItem.uses,
      value: baseItem.value,
      rarity: ITEM_RARITY[baseItem.name] || 'Common',
    };
    user.items.push(newItem);
    saveData();
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🎁 Daily Reward')
          .setColor(0x00FF00)
          .addFields(
            { name: 'Money', value: `+$500`, inline: true },
            { name: 'XP', value: `+100`, inline: true },
            { name: 'Item', value: `${newItem.emoji} ${newItem.name} ×${newItem.uses}`, inline: true },
          )
      ]
    });
  }

if (cmd === 'fishbook') {
  const totalPages = getFishbookTotalPages();
  return message.reply({
    embeds: [fishbookEmbed(user, 1)],
    components: [fishbookButtons(message.author.id, 1, totalPages)],
  });
}

  if (cmd === 'weather') {
    weatherChannelId = message.channel.id;
    return message.reply({ embeds: [weatherEmbed()] });
  }

  if (cmd === 'time' || cmd === 'worldtime') {
    const hunt = getWorldEventStatus();
    const huntText = hunt.active ? `🦈 Megalodon Hunt is **ACTIVE** (${Math.ceil(hunt.msLeft/60000)} min left).` : '🦈 Megalodon Hunt is not active.';
    return message.reply(`🕒 World time: **${getWorldTime() === 'Day' ? '☀️ Day' : '🌙 Night'}**\n${huntText}\nUse a totem (e.g. \`!totem use Totem of Day\`) to change time.`);
  }

  if (cmd === 'aquarium') return message.reply({ embeds: [aquariumEmbed(user)] });

  if (cmd === 'cooldown') {
    const now = Date.now();
    const left = Math.max(0, 3000 - (now - user.lastCast));
    return message.reply(`⏳ Cast cooldown: **${Math.ceil(left / 1000)}s** left.`);
  }

  if (cmd === 'islands') {
    const lines = Object.values(ISLANDS).map(i => {
      const t = i.travelTime === 0 ? 'start' : `${i.travelTime}s (Rowboat)`;
      const here = user.currentIsland === i.name ? ' 📍' : '';
      const locked = user.unlockedIslands.includes(i.name) ? '' : ` 🔒 $${i.price}`;
      return `**${i.name}**${here}${locked} — travel: ${t}\n*${i.desc}*`;
    });

    const options = Object.values(ISLANDS)
      .filter(i => i.name !== user.currentIsland)
      .map(i => ({
        label: i.name,
        description: i.desc.slice(0, 100),
        value: i.name,
      }));

    const components = [];
    if (options.length > 0) {
      components.push(new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`travelpick:${message.author.id}`)
          .setPlaceholder('Select an island to travel to')
          .addOptions(options)
      ));
    }

    return message.reply({
      embeds: [new EmbedBuilder().setTitle('🏝️ Islands').setColor(0x00AAFF).setDescription(
        lines.join('\n\n') +
        '\n\n🌊 **Ocean** — free, always available while traveling (`!travel <island>` then `!cast` during the trip).' +
        '\n\nSelect an island below or use `!travel <island>` \n\nor unlock an island with `!unlock <island>`.'
      )],
      components,
    });
  }

  if (cmd === 'unlock') {
    const target = args.join(' ');
    if (!target) return message.reply('Usage: `!unlock <island>`');
    if (!ISLANDS[target]) return message.reply(`❌ Unknown island. Available: ${Object.keys(ISLANDS).join(', ')}`);
    if (user.unlockedIslands.includes(target)) {
      return message.reply(`✅ **${target}** is already unlocked.`);
    }
    const price = ISLANDS[target].price;
    if (price === 0) {
      user.unlockedIslands.push(target);
      saveData();
      return message.reply(`✅ **${target}** unlocked for free.`);
    }
    if (user.money < price) {
      return message.reply(`❌ Need **$${price}**, you have **$${user.money}**.`);
    }
    user.money -= price;
    user.unlockedIslands.push(target);
    saveData();
    return message.reply(`✅ **${target}** unlocked for **$${price}**! Use \`!travel ${target}\`.`);
  }

  if (cmd === 'travel') {
    const target = args.join(' ');
    if (!target) return message.reply('Usage: `!travel <island>`');
    if (!ISLANDS[target]) return message.reply(`❌ Unknown island. Available: ${Object.keys(ISLANDS).join(', ')}`);
    if (user.travelUntil > Date.now()) return message.reply(`⛵ Already traveling to **${user.travelTarget}**.`);
    if (user.currentIsland === target) return message.reply('🏝️ You are already here.');

    if (!user.unlockedIslands.includes(target)) {
      const price = ISLANDS[target].price;
      return message.reply(`🔒 **${target}** is locked. Use \`!unlock ${target}\` to buy access for **$${price}**.`);
    }

    const boat = BOATS[user.equippedBoat] || BOATS.Rowboat;
    const baseTime = ISLANDS[target].travelTime;
    const time = Math.max(5, Math.round(baseTime / boat.speed));

    user.travelUntil = Date.now() + time * 1000;
    user.travelTarget = target;
    saveData();

    const embed = new EmbedBuilder()
      .setTitle('⛵ Traveling...')
      .setColor(0x00AAFF)
      .setDescription(`Sailing to **${target}** on **${user.equippedBoat}**.\nETA: **${time}s**`)
      .setImage(ISLAND_IMAGES[target] || null);

    await message.reply({ embeds: [embed] });

    setTimeout(async () => {
      try {
        const u = getUser(message.author.id);
        if (u.travelTarget !== target) return;

        u.currentIsland = target;
        u.travelTarget = null;
        u.travelUntil = 0;
        markIslandVisited(u, target);
        saveData();

        const iq = ISLAND_QUESTS[target];
        const embed = new EmbedBuilder()
          .setTitle(`🏝️ Arrived at ${target}!`)
          .setColor(0x00FF00)
          .setImage(ISLAND_IMAGES[target] || null);

        if (target === WINTER_EVENT.island) {
          embed.setDescription(
            `You have arrived at **${target}** — the heart of the Fischmas celebration!\n\n` +
            `🎣 Every **Fischmas event fish** lives in these waters — cast with \`!cast\`.\n` +
            `🎄 The elves, gingerbread folk and Santa have quests for you — use \`!event\`.\n` +
            `✨ Festive mutations can appear on any catch — see \`!event mutations\`.`
          );
          embed.setThumbnail(IMG.Fischmas);
        } else if (iq && iq.length) {
          embed.setDescription(
            `You have arrived at **${target}**.\n\n` +
            `**Quest available:** Talk to **${iq[0].npc}**\n` +
            `"${iq[0].dialogue}"\n\n` +
            `Use \`!quest\` to accept the quest.`
          );
          embed.setThumbnail(iq[0].npcImage || null);
        } else {
          embed.setDescription(`You have arrived at **${target}**.\nNow you can fish here with \`!cast\`.`);
        }

        message.channel.send({ embeds: [embed] }).catch(() => {});
      } catch (e) {}
    }, time * 1000);
    return;
  }

  if (cmd === 'boats') {
    const owned = new Set(user.ownedBoats);
    const buyOptions = Object.values(BOATS).filter(b => !owned.has(b.name)).slice(0, 25).map(b => ({
      label: `${b.name} — $${b.price}`,
      description: `Speed ×${b.speed} · ${b.desc}`,
      value: b.name,
    }));

    const components = [];
    if (buyOptions.length > 0) {
      components.push(new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId(`buyboat:${message.author.id}`).setPlaceholder('Buy a boat').addOptions(buyOptions)
      ));
    }

    const equipOptions = user.ownedBoats.map(b => ({
      label: b,
      description: BOATS[b] ? `Speed ×${BOATS[b].speed}` : 'Boat',
      value: b,
    }));
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`equipboat:${message.author.id}`).setPlaceholder('Equip a boat').addOptions(equipOptions)
    ));

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('⛵ Boats')
          .setColor(0x00AAFF)
          .setDescription(`Equipped: **${user.equippedBoat}**\nOwned: ${user.ownedBoats.join(', ')}\n\nUse the menu to buy/equip.`)
      ],
      components
    });
  }

  if (cmd === 'enchant') {
    const rodName = args.join(' ');
    if (!rodName) return message.reply('Usage: `!enchant <rod name>` (needs Enchant Relic)');
    if (!user.rods.includes(rodName)) return message.reply(`❌ You don't own **${rodName}**.`);
    if (user.rodEnchants[rodName]) return message.reply(`❌ **${rodName}** is already enchanted.`);
    if (!user.items.find(i => i.name === 'Enchant Relic')) return message.reply('❌ You need an **Enchant Relic** (0.175% drop from fishing).');

    const relicIdx = user.items.findIndex(i => i.name === 'Enchant Relic');
    if (relicIdx !== -1) user.items.splice(relicIdx, 1);
    const enchant = ROD_ENCHANT_LIST[Math.floor(Math.random() * ROD_ENCHANT_LIST.length)];
    user.rodEnchants[rodName] = enchant.name;
    saveData();

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('✨ Enchant Success!')
          .setColor(0x00AAFF)
          .addFields(
            { name: 'Rod', value: rodName, inline: true },
            { name: 'Enchant', value: `${enchant.emoji} ${enchant.name}`, inline: true },
            { name: 'Buff', value: enchant.desc },
          )
      ]
    });
  }

  if (cmd === 'reenchant') {
    const rodName = args.join(' ');
    if (!rodName) return message.reply('Usage: `!reenchant <rod name>` (needs Enchant Relic)');
    if (!user.rods.includes(rodName)) return message.reply(`❌ You don't own **${rodName}**.`);
    if (!user.items.find(i => i.name === 'Enchant Relic')) return message.reply('❌ You need an **Enchant Relic**.');

    const relicIdx = user.items.findIndex(i => i.name === 'Enchant Relic');
    if (relicIdx !== -1) user.items.splice(relicIdx, 1);
    delete user.rodEnchants[rodName];
    const enchant = ROD_ENCHANT_LIST[Math.floor(Math.random() * ROD_ENCHANT_LIST.length)];
    user.rodEnchants[rodName] = enchant.name;
    saveData();

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🔄 Re-enchant Success!')
          .setColor(0x00AAFF)
          .addFields(
            { name: 'Rod', value: rodName, inline: true },
            { name: 'New Enchant', value: `${enchant.emoji} ${enchant.name}`, inline: true },
            { name: 'Buff', value: enchant.desc },
          )
      ]
    });
  }

  if (cmd === 'trade') {
    if (user.inventory.length === 0 && user.items.length === 0) {
      return message.reply('🎒 You have nothing to trade.');
    }

    const members = message.guild.members.cache
      .filter(m => !m.user.bot && m.id !== message.author.id)
      .first(24);

    if (members.length === 0) return message.reply('❌ No other members on the server.');

    const options = members.map(m => ({
      label: `${m.user.username}`.slice(0, 25),
      description: `ID: ${m.id}`,
      value: m.id,
    }));

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`tradepick:${message.author.id}`)
      .setPlaceholder('Select a player to trade with')
      .addOptions(options);

    return message.reply({
      embeds: [new EmbedBuilder().setTitle('🤝 Trade').setColor(0x00AAFF).setDescription('Choose a player.')],
      components: [new ActionRowBuilder().addComponents(menu)],
    });
  }

  if (cmd === 'accepttrade') {
    const key = `${args[0]}:${message.author.id}`;
    const offer = pendingTrades.get(key);
    if (!offer) return message.reply('❌ No pending trade offer.');

    pendingTrades.delete(key);

    const fromUser = getUser(offer.from);
    const toUser = getUser(offer.to);

    let moved = null;
    if (offer.kind === 'fish') {
      const idx = fromUser.inventory.findIndex(f => f.id === offer.id);
      if (idx !== -1) {
        moved = fromUser.inventory.splice(idx, 1)[0];
        toUser.inventory.push(moved);
      }
    } else if (offer.kind === 'item') {
      const idx = fromUser.items.findIndex(i => i.id === offer.id);
      if (idx !== -1) {
        moved = fromUser.items.splice(idx, 1)[0];
        toUser.items.push(moved);
      }
    }

    if (!moved) return message.reply('❌ Offer no longer valid.');
    saveData();
    return message.reply(`✅ Trade accepted: **${moved.name}** moved to <@${message.author.id}>.`);
  }

  if (cmd === 'guild') {
    const sub = args[0] ? args[0].toLowerCase() : 'info';

    if (sub === 'create' && args[1]) {
      if (user.guild) return message.reply('❌ You are already in a guild.');
      const gid = args[1].toLowerCase();
      if (data.guilds[gid]) return message.reply('❌ Guild name taken.');
      data.guilds[gid] = { name: args[1], bank: 0, members: [message.author.id], xp: 0, level: 1 };
      user.guild = gid;
      saveData();
      return message.reply(`✅ Created guild **${args[1]}**!`);
    }
    if (sub === 'join' && args[1]) {
      const gid = args[1].toLowerCase();
      const g = data.guilds[gid];
      if (!g) return message.reply('❌ Guild not found.');
      if (user.guild) return message.reply('❌ Leave current guild first.');
      g.members.push(message.author.id);
      user.guild = gid;
      saveData();
      return message.reply(`✅ Joined guild **${g.name}**!`);
    }
    if (sub === 'leave') {
      if (!user.guild) return message.reply('❌ Not in a guild.');
      const g = data.guilds[user.guild];
      if (g) g.members = g.members.filter(id => id !== message.author.id);
      user.guild = null;
      saveData();
      return message.reply('✅ Left your guild.');
    }
    if (sub === 'deposit' && args[1]) {
      if (!user.guild) return message.reply('❌ Not in a guild.');
      const amt = parseInt(args[1], 10);
      if (!amt || amt <= 0) return message.reply('Usage: `!guild deposit <amount>`');
      if (user.money < amt) return message.reply('❌ Not enough money.');
      user.money -= amt;
      data.guilds[user.guild].bank += amt;
      saveData();
      return message.reply(`✅ Deposited **$${amt}** to guild bank.`);
    }
    if (!user.guild) return message.reply('❌ Not in a guild. Use `!guild create <name>` or `!guild join <name>`.');
    const g = data.guilds[user.guild];
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`🛡️ Guild — ${g.name}`)
          .setColor(0x00AAFF)
          .addFields(
            { name: 'Bank', value: `$${g.bank}`, inline: true },
            { name: 'Members', value: String(g.members.length), inline: true },
            { name: 'Level', value: String(g.level), inline: true },
          )
      ]
    });
  }

  if (cmd === 'craft') {
    const recipes = [
      { rod: 'Trident Rod', need: { 'Luck Potion': 3, 'Starfish': 1 } },
      { rod: 'Kraken Rod', need: { 'XP Potion': 3, 'Mythic Koi': 1 } },
      { rod: 'Seraphic Rod', need: { 'Money Bag': 2, 'Celestial Koi': 1 } },
    ];
    const lines = recipes.map(r => {
      const have = {};
      for (const [name, count] of Object.entries(r.need)) {
        let c = 0;
        if (name.endsWith('Potion') || name.endsWith('Charm') || name.endsWith('Bag')) {
          c = user.items.filter(i => i.name === name).length;
        } else {
          c = user.inventory.filter(f => f.name === name).length;
        }
        have[name] = `${c}/${count}`;
      }
      return `**${r.rod}**\n${Object.entries(have).map(([n, v]) => `• ${n}: ${v}`).join('\n')}`;
    }).join('\n\n');
    return message.reply({
      embeds: [new EmbedBuilder().setTitle('🔨 Crafting').setColor(0x00AAFF).setDescription(`${lines}\n\nUse \`!craft <rod>\` to craft.`)]
    });
  }

  if (cmd === 'tournament') {
    const gid = message.guild.id;
    const t = data.tournaments[gid];
    const now = Date.now();

    if (!t || now > t.endsAt) {
      data.tournaments[gid] = {
        startedAt: now,
        endsAt: now + 30 * 60 * 1000,
        entries: {},
        prize: 5000,
      };
      saveData();
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle('🏆 Tournament Started!')
            .setColor(0xFFAA00)
            .setDescription('**30 minutes** to catch the heaviest fish!\nPrize: **$5000** + **500 XP**')
        ]
      });
    }

    const left = Math.ceil((t.endsAt - now) / 60000);
    const entries = Object.entries(t.entries).sort((a, b) => b[1] - a[1]);
    const top = entries.slice(0, 5).map(([id, w], i) => `${i + 1}. <@${id}> — **${w} kg**`).join('\n') || '*(no entries yet)*';

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🏆 Tournament')
          .setColor(0xFFAA00)
          .setDescription(`Time left: **${left} min**\nPrize: **$${t.prize}** + 500 XP\n\n**Top 5:**\n${top}`)
      ]
    });
  }
});

// ─── Меню ───────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isStringSelectMenu()) return;
  const [action, userId, extra] = interaction.customId.split(':');
  if (interaction.user.id !== userId) return interaction.reply({ content: '❌ This is not your menu.', flags: 64 });

  if (action === 'menu') {
    const cmd = interaction.values[0];
    return interaction.update({ content: `Use \`!${cmd}\` in chat.`, embeds: [], components: [] });
  }

  if (action === 'merlinbuy') {
    const user = getUser(userId);
    if (user.currentIsland !== MERLIN_SHOP.island) {
      return interaction.reply({ content: `🧙 Merlin is on ${MERLIN_SHOP.island}. Travel there with \`!travel ${MERLIN_SHOP.island}\`.`, flags: 64 });
    }
    const [key, countStr] = String(interaction.values[0] || '').split(':');
    const ware = getMerlinWare(key);
    if (!ware) return interaction.reply({ content: '❌ Unknown item.', flags: 64 });
    const count = Math.max(1, Math.min(100, parseInt(countStr, 10) || 1));
    const res = buyFromMerlin(user, ware, count);
    if (!res.ok) {
      return interaction.reply({ content: `❌ Not enough money! **${count}× ${ware.name}** costs **$${res.price}**, you have **$${user.money}**.`, flags: 64 });
    }
    return interaction.update({
      embeds: [new EmbedBuilder()
        .setTitle('🧙 Merlin\'s Shop — Purchase Complete')
        .setColor(0x00FF00)
        .setDescription(
          `Bought **${count}× ${ware.emoji} ${ware.name}** for **$${res.price}**.\n` +
          `New balance: **$${user.money}**`
        )
        .setThumbnail(MERLIN_SHOP.npcImage)],
      components: [],
    });
  }

  if (action === 'pepshopbuy') {
    const user = getUser(userId);
    const key = String(interaction.values[0] || '');
    const item = getPepShopItem(key);
    const res = buyPeppermintItem(user, item);
    if (!res.ok) {
      return interaction.reply({ content: `❌ ${res.reason}`, flags: 64 });
    }
    return interaction.update({
      embeds: [new EmbedBuilder()
        .setTitle('🍬 Peppermint Shop — Purchase Complete')
        .setColor(0x00FF00)
        .setDescription(`${res.text}`)
        .setThumbnail(IMG.NorthStarRod)],
      components: [],
    });
  }

  if (action === 'sell') {
    const idx = parseInt(interaction.values[0], 10);
    const user = getUser(userId);
    if (isNaN(idx) || idx < 0 || idx >= user.inventory.length) {
      return interaction.reply({ content: '❌ Fish not found.', flags: 64 });
    }
    const fish = user.inventory[idx];
    user.inventory.splice(idx, 1);
    user.money += fish.price;
    user.stats.sold += 1;
    user.stats.totalEarned += fish.price;
    saveData();
    return interaction.update({
      embeds: [new EmbedBuilder().setTitle('💵 Sold!').setColor(RARITY_COLOR[fish.rarity] || 0x00AAFF)
        .addFields(
          { name: 'Fish', value: fish.name + (fish.mutation ? ` (${fish.mutation})` : ''), inline: true },
          { name: 'Rarity', value: fish.rarity, inline: true },
          { name: 'Weight', value: `${fish.weight} kg`, inline: true },
          { name: 'Sold For', value: `$${fish.price}`, inline: true },
          { name: 'New Balance', value: `$${user.money}`, inline: true },
        )],
      components: [],
    });
  }

  if (action === 'buyrod') {
    const rodName = interaction.values[0];
    const rod = RODS[rodName];
    if (!rod) return interaction.reply({ content: '❌ Rod not found.', flags: 64 });
    const user = getUser(userId);
    if (user.rods.includes(rodName)) return interaction.reply({ content: '❌ Already owned.', flags: 64 });
    if (user.money < rod.price) return interaction.reply({ content: `❌ Need $${rod.price}.`, flags: 64 });
    user.money -= rod.price;
    user.rods.push(rodName);
    saveData();
    return interaction.update({
      embeds: [new EmbedBuilder().setTitle('🎣 Rod Purchased!').setColor(0x00FF00)
        .addFields(
          { name: 'Rod', value: rod.name, inline: true },
          { name: 'Price', value: `$${rod.price}`, inline: true },
          { name: 'New Balance', value: `$${user.money}`, inline: true },
        )],
      components: [],
    });
  }

    if (action === 'fishbookpage') {
    const subAction = parts[2];
    let page = parseInt(parts[3], 10) || 1;

    if (interaction.user.id !== userId) {
      return interaction.reply({ content: '❌ Not your menu.', flags: 64 });
    }

    const user = getUser(userId);
    const totalPages = Math.max(1, Math.ceil(FISH.length / FISHBOOK_PER_PAGE));

    if (subAction === 'prev') page = Math.max(1, page - 1);
    else if (subAction === 'next') page = Math.min(totalPages, page + 1);

    return interaction.update({
      embeds: [fishbookEmbed(user, page)],
      components: [fishbookButtons(userId, page, totalPages)],
    });
  }

    if (action === 'rodbookpage') {
    const subAction = parts[2];
    let page = parseInt(parts[3], 10) || 1;

    if (interaction.user.id !== userId) {
      return interaction.reply({ content: '❌ Not your menu.', flags: 64 });
    }

    const totalPages = Math.max(1, Math.ceil(Object.keys(RODS).length / RODBOOK_PER_PAGE));

    if (subAction === 'prev') page = Math.max(1, page - 1);
    else if (subAction === 'next') page = Math.min(totalPages, page + 1);

    return interaction.update({
      embeds: [rodbookEmbed(page)],
      components: [rodbookButtons(userId, page, totalPages)],
    });
  }

  if (action === 'travelpick') {
    const target = interaction.values[0];
    const user = getUser(userId);

    if (!ISLANDS[target]) {
      return interaction.reply({ content: '❌ Unknown island.', flags: 64 });
    }
    if (!user.unlockedIslands.includes(target)) {
      return interaction.reply({ content: `🔒 **${target}** is locked. Use \`!unlock ${target}\`.`, flags: 64 });
    }
    if (user.travelUntil > Date.now()) {
      return interaction.reply({ content: `⛵ Already traveling to **${user.travelTarget}**.`, flags: 64 });
    }
    if (user.currentIsland === target) {
      return interaction.reply({ content: '🏝️ You are already here.', flags: 64 });
    }

    const boat = BOATS[user.equippedBoat] || BOATS.Rowboat;
    const baseTime = ISLANDS[target].travelTime;
    const time = Math.max(5, Math.round(baseTime / boat.speed));

    user.travelUntil = Date.now() + time * 1000;
    user.travelTarget = target;
    saveData();

    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setTitle('⛵ Traveling...')
          .setColor(0x00AAFF)
          .setDescription(`Sailing to **${target}** on **${user.equippedBoat}**.\nETA: **${time}s**`)
          .setImage(ISLAND_IMAGES[target] || null)
      ],
      components: [],
    });

    setTimeout(async () => {
      try {
        const u = getUser(userId);
        if (u.travelTarget !== target) return;

        u.currentIsland = target;
        u.travelTarget = null;
        u.travelUntil = 0;
        markIslandVisited(u, target);
        saveData();

        const iq = ISLAND_QUESTS[target];
        const embed = new EmbedBuilder()
          .setTitle(`🏝️ Arrived at ${target}!`)
          .setColor(0x00FF00)
          .setImage(ISLAND_IMAGES[target] || null);

        if (target === WINTER_EVENT.island) {
          embed.setDescription(
            `You have arrived at **${target}** — the heart of the Fischmas celebration!\n\n` +
            `🎣 Every **Fischmas event fish** lives in these waters — cast with \`!cast\`.\n` +
            `🎄 The elves, gingerbread folk and Santa have quests for you — use \`!event\`.\n` +
            `✨ Festive mutations can appear on any catch — see \`!event mutations\`.`
          );
          embed.setThumbnail(IMG.Fischmas);
        } else if (iq && iq.length) {
          embed.setDescription(
            `You have arrived at **${target}**.\n\n` +
            `**Quest available:** Talk to **${iq[0].npc}**\n` +
            `"${iq[0].dialogue}"\n\n` +
            `Use \`!quest\` to accept the quest.`
          );
          embed.setThumbnail(iq[0].npcImage || null);
        } else {
          embed.setDescription(`You have arrived at **${target}**.\nNow you can fish here with \`!cast\`.`);
        }

        interaction.channel.send({ embeds: [embed] }).catch(() => {});
      } catch (e) {}
    }, time * 1000);

    return;
  }

  if (action === 'equiprod') {
    const rodName = interaction.values[0];
    const user = getUser(userId);
    if (!user.rods.includes(rodName)) return interaction.reply({ content: '❌ Not owned.', flags: 64 });
    user.equippedRod = rodName;
    saveData();
    return interaction.update({
      embeds: [new EmbedBuilder().setTitle('🎣 Rod Equipped').setColor(0x00AAFF).setDescription(`Now using **${rodName}**.`)],
      components: [],
    });
  }

  if (action === 'useitem') {
    const idx = parseInt(interaction.values[0], 10);
    const user = getUser(userId);
    if (isNaN(idx) || idx < 0 || idx >= user.items.length) {
      return interaction.reply({ content: '❌ Item not found.', flags: 64 });
    }
    const it = user.items[idx];
    if (it.uses <= 0) return interaction.reply({ content: '❌ No uses left.', flags: 64 });
    if (it.type === 'bait_crate' || it.name === 'Bait Crate') {
      it.uses -= 1;
      const got = openBaitCrate(user);
      if (it.uses <= 0) user.items = user.items.filter(i => i.id !== it.id);
      saveData();
      return interaction.update({
        embeds: [new EmbedBuilder().setTitle('📦 Bait Crate Opened!').setColor(0x8D6E63)
          .setDescription(`You got:\n\n${got.map(x=>`• ${x}`).join('\n')}`)],
        components: [],
      });
    }
    if (it.type === 'totem') {
      it.uses -= 1;
      const res = activateTotem(user, it);
      if (it.uses <= 0) user.items = user.items.filter(i => i.id !== it.id);
      saveData();
      return interaction.update({
        embeds: [new EmbedBuilder().setTitle('🗿 Totem Activated').setColor(0x6D4C41).setDescription(res.message || 'Activated.')],
        components: [],
      });
    }
    it.uses -= 1;
    if (it.uses <= 0) user.items = user.items.filter(i => i.id !== it.id);
    addActiveEffect(user, it.type, 1);
    saveData();
    return interaction.update({
      embeds: [new EmbedBuilder().setTitle('🧪 Item Used').setColor(0x00AAFF)
        .addFields(
          { name: 'Item', value: `${it.emoji} ${it.name}`, inline: true },
          { name: 'Effect', value: it.desc },
          { name: 'Uses Left', value: String(it.uses), inline: true },
        )],
      components: [],
    });
  }

  if (action === 'tradepick') {
    const targetId = interaction.values[0];
    const user = getUser(userId);

    const options = [
      ...user.inventory.slice(0, 15).map((f, i) => ({
        label: `${f.name} (${f.rarity})`,
        description: `${f.weight} kg · $${f.price}`,
        value: `fish:${i}`,
      })),
      ...user.items.slice(0, 10).map((i, idx) => ({
        label: `${i.emoji} ${i.name} ×${i.uses}`,
        description: i.desc,
        value: `item:${idx}`,
      })),
    ];

    if (options.length === 0) return interaction.reply({ content: '❌ You have nothing to offer.', flags: 64 });

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`tradeoffer:${userId}:${targetId}`)
      .setPlaceholder('Select what to offer')
      .addOptions(options);

    return interaction.update({
      embeds: [new EmbedBuilder().setTitle('🤝 Select item to offer').setColor(0x00AAFF).setDescription(`Offering to <@${targetId}>`)],
      components: [new ActionRowBuilder().addComponents(menu)],
    });
  }

  if (action === 'tradeoffer') {
    const targetId = extra;
    const value = interaction.values[0];
    const user = getUser(userId);
    const [kind, idxStr] = value.split(':');
    const idx = parseInt(idxStr, 10);

    let item;
    if (kind === 'fish') item = user.inventory[idx];
    if (kind === 'item') item = user.items[idx];
    if (!item) return interaction.reply({ content: '❌ Offer not found.', flags: 64 });

    pendingTrades.set(`${userId}:${targetId}`, { from: userId, to: targetId, kind, id: item.id });
    return interaction.update({
      embeds: [
        new EmbedBuilder()
          .setTitle('🤝 Trade Offer Sent')
          .setColor(0x00AAFF)
          .setDescription(`<@${userId}> offers **${item.name}** to <@${targetId}>.\n\n<@${targetId}>, accept with \`!accepttrade ${userId}\`.`)
      ],
      components: [],
    });
  }

  if (action === 'buyboat') {
    const boatName = interaction.values[0];
    const boat = BOATS[boatName];
    if (!boat) return interaction.reply({ content: '❌ Boat not found.', flags: 64 });
    const user = getUser(userId);
    if (user.ownedBoats.includes(boatName)) return interaction.reply({ content: '❌ Already owned.', flags: 64 });
    if (user.money < boat.price) return interaction.reply({ content: `❌ Need $${boat.price}.`, flags: 64 });
    user.money -= boat.price;
    user.ownedBoats.push(boatName);
    saveData();
    return interaction.update({
      embeds: [new EmbedBuilder().setTitle('⛵ Boat Purchased!').setColor(0x00FF00)
        .addFields(
          { name: 'Boat', value: boat.name, inline: true },
          { name: 'Price', value: `$${boat.price}`, inline: true },
          { name: 'New Balance', value: `$${user.money}`, inline: true },
        )],
      components: [],
    });
  }

  if (action === 'equipboat') {
    const boatName = interaction.values[0];
    const user = getUser(userId);
    if (!user.ownedBoats.includes(boatName)) return interaction.reply({ content: '❌ Not owned.', flags: 64 });
    user.equippedBoat = boatName;
    saveData();
    return interaction.update({
      embeds: [new EmbedBuilder().setTitle('⛵ Boat Equipped').setColor(0x00AAFF).setDescription(`Now using **${boatName}**.`)],
      components: [],
    });
  }
});

// ─── Запуск ─────────────────────────────────────────────────────────────────
client.once('clientReady', async () => {
  console.log(`[Fisch Bot] Logged in as ${client.user.tag}`);
  await loadDataFromB2();
  await loadPrivateFromB2();
  if (!data.users) data.users = {};
  if (!data.guilds) data.guilds = {};
  if (!data.tournaments) data.tournaments = {};
  if (!data.settings) data.settings = {};
  saveData();
  savePrivate();
  startWeatherLoop();
  startReminderLoop();

  // Уведомление о перезапуске/запуске
  try {
    const notifyChannelId = data.lastChannelId || (data.settings && data.settings.notifyChannelId) || null;
    if (notifyChannelId) {
      const ch = await client.channels.fetch(notifyChannelId).catch(() => null);
      if (ch && typeof ch.send === 'function') {
        await ch.send({ embeds: [new EmbedBuilder()
          .setTitle('✅ Bot is online')
          .setColor(0x00FF88)
          .setDescription(`**fischscord** was succesful started / rebooted.\nTime: <t:${Math.floor(Date.now()/1000)}:F>`)
        ] }).catch(() => {});
      }
    }
  } catch (e) {
    console.error('[Startup notify] failed:', e?.message || e);
  }
});

client.login(process.env.DISCORD_TOKEN);
