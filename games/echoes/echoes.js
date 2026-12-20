/* echoes of the tide: leviathan's wake — the rules.
 *
 * Implements games/ECHOES-GDD.md. The constants named in the document are
 * the constants below, under the same names, so the two can be diffed by
 * eye. Content lives in games/echoes-data.js and is read only; the save
 * engine and the event bus live in games/echoes-core.js.
 *
 * Everything is deterministic from a single uint32 seed: the nemesis
 * roster, the dungeon graphs and the loot rolls all come off one xorshift
 * stream whose state is saved with the profile.
 */

(function () {
    'use strict';

    const D = window.ECHOES_DATA;

    // ---------- combat constants (GDD Module 2) ----------
    const ARMOR_K = 350;                 // 350 armour = 50% mitigation
    const BASE_HIT_CHANCE = 0.85;
    const GLANCING_WINDOW = 0.10;        // a miss by this much is a glancing blow
    const GLANCING_MULTIPLIER = 0.50;
    const VARIANCE = [0.95, 1.05];
    const CRIT_BASE_MULTIPLIER = 1.50;
    const HIT_FLOOR = 0.05, HIT_CEILING = 0.99;

    const HP_BASE = 100, HP_PER_LEVEL = 30;
    const STAMINA_BASE = 90, STAMINA_PER_LEVEL = 2;
    const SANITY_MAX = 100;
    const ATTR_PER_LEVEL = 3, SKILL_PER_LEVEL = 1;
    const ATTR_START = 8;
    const MAX_LEVEL = 50;

    const SANITY_ILLUSION = 25;          // below this the interface lies to you
    const PANIC_SKIP_CHANCE = 0.30;      // at zero sanity, per turn

    // Module 5 — procedural difficulty: M = 1 + (D * 0.25) + (k * 0.08)
    // A voyage gets harder the further down it you go — but the realm's own
    // depth is already in the bestiary, so putting it in here as well was
    // counting it twice and made the Trench and the Spire unwinnable. The
    // ramp is now relative to the voyage's own length: the mouth of every
    // dungeon is level-appropriate, the bottom of it is 28% worse.
    const VOYAGE_RAMP = 0.28;
    const DEPTH_SCALE = 0.25, ROOM_SCALE = 0.08;   // kept for the save format

    // Module 3 — ambush
    const AMBUSH_BASE = 0.05, AMBUSH_PER_GRUDGE = 0.04, AMBUSH_CAP = 0.65;

    // Module 4 — angling
    const TENSION_GREEN = [40, 80];
    const TENSION_MAX = 100;

    const SLOTS = ['main_hand', 'off_hand', 'head', 'body', 'lantern'];
    const SLOT_NAMES = { main_hand: 'main hand', off_hand: 'off hand', head: 'head', body: 'body', lantern: 'lantern' };
    const ELEMENTS = ['physical', 'abyssal', 'burn', 'bleed', 'crush', 'rot'];
    const SAVE_KEY = 'ECHOES_OF_THE_TIDE_SAVE';

    const saves = new window.SaveEngine(SAVE_KEY);
    const bus = window.GameBus;

    // ---------- seeded rng (xorshift32) ----------
    function makeRng(seed) {
        let s = (seed >>> 0) || 0x9e3779b9;
        const f = function () {
            s ^= s << 13; s >>>= 0;
            s ^= s >>> 17;
            s ^= s << 5; s >>>= 0;
            return s / 4294967296;
        };
        f.state = () => s >>> 0;
        f.seed = v => { s = (v >>> 0) || 0x9e3779b9; };
        return f;
    }
    const ri = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
    const rf = (rng, a, b) => a + rng() * (b - a);
    const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
    const chance = (rng, p) => rng() < p;
    const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
    const byId = (list, id) => list.find(x => x.id === id) || null;

    function weighted(rng, entries, weightOf) {
        let total = 0;
        for (const e of entries) total += Math.max(0, weightOf(e));
        if (total <= 0) return entries[0];
        let roll = rng() * total;
        for (const e of entries) { roll -= Math.max(0, weightOf(e)); if (roll <= 0) return e; }
        return entries[entries.length - 1];
    }

    // ---------- content lookups ----------
    const realmById = id => byId(D.realms, id);
    const recipeById = id => byId(D.recipes, id);
    const runeById = id => byId(D.runes, id);
    const materialById = id => byId(D.materials, id);
    const catchById = id => byId(D.catches, id);
    const rarityById = id => byId(D.rarities, id);
    const bandFor = score => D.qualityBands.find(b => score >= b.min && score <= b.max) || D.qualityBands[0];
    const foeById = id => byId(D.bestiary, id) || byId(D.bosses, id);
    const spotsIn = realm => D.fishingSpots.filter(s => s.realm === realm);
    function skillNode(id) {
        for (const t of D.skillTrees) { const n = byId(t.nodes, id); if (n) return n; }
        return null;
    }
    function treeOf(nodeId) {
        for (const t of D.skillTrees) if (byId(t.nodes, nodeId)) return t;
        return null;
    }

    // ---------- experience (GDD Module 2, the published table) ----------
    // The document publishes a table rather than a formula, so the table is
    // the authority: these seven levels come out to the digit and the rest
    // are interpolated in log space, which keeps the curve monotone.
    const XP_ANCHORS = [[1, 150], [5, 2214], [10, 7532], [20, 26890], [30, 56710], [40, 96540], [50, 145980]];
    function xpToNext(level) {
        const L = clamp(Math.round(level), 1, MAX_LEVEL);
        for (let i = 0; i < XP_ANCHORS.length - 1; i++) {
            const [l0, x0] = XP_ANCHORS[i], [l1, x1] = XP_ANCHORS[i + 1];
            if (L === l0) return x0;
            if (L > l0 && L < l1) {
                const t = (Math.log(L) - Math.log(l0)) / (Math.log(l1) - Math.log(l0));
                return Math.round(Math.exp(Math.log(x0) + t * (Math.log(x1) - Math.log(x0))));
            }
        }
        return XP_ANCHORS[XP_ANCHORS.length - 1][1];
    }
    const LEVEL_UNLOCKS = {
        5: 'Tier 2 skills',
        10: 'the off-hand slot: a second weapon, a shield or a lantern',
        20: 'Nemesis hunt contracts and advanced marrow sockets',
        30: 'Tier 4 ultimates',
        40: 'the Abyssal Trench diving licence and legendary patterns',
        50: 'the Archon stat cap and Masterwork crafting'
    };

    // ---------- gear ----------
    // an item's affixes are stored the way the design document names them,
    // as prefixes and suffixes, because the item's name is assembled from
    // them — but every stat lookup wants one flat list
    function allAffixes(item) {
        if (!item || !item.affixes) return [];
        return (item.affixes.prefix || []).concat(item.affixes.suffix || []);
    }
    function itemStat(item, stat) {
        if (!item) return 0;
        let v = (item.base_stats && item.base_stats[stat]) || 0;
        for (const a of allAffixes(item)) if (a.stat === stat) v += a.value;
        for (const s of item.sockets || []) {
            if (!s.gem_id) continue;
            const r = runeById(s.gem_id);
            if (!r) continue;
            if (r.stat === stat) v += r.value;
            if (r.extra && r.extra[stat]) v += r.extra[stat];
        }
        return v;
    }
    function gearStat(p, stat) {
        let sum = 0;
        for (const slot of SLOTS) sum += itemStat(p.equipment[slot], stat);
        return sum;
    }
    function heavyPieces(p) {
        let n = 0;
        for (const slot of SLOTS) {
            const it = p.equipment[slot];
            if (it && it.heavy) n++;
        }
        return n;
    }
    function curseEffect(p, key) {
        let total = 0;
        for (const slot of SLOTS) {
            const it = p.equipment[slot];
            if (!it || !it.curse) continue;
            const c = byId(D.curses, it.curse);
            if (!c) continue;
            if (c.grants && c.grants[key]) total += c.grants[key];
            if (c.costs && c.costs[key]) total += c.costs[key];
        }
        return total;
    }

    // ---------- skills ----------
    function rankOf(p, nodeId) { return (p.skills && p.skills[nodeId]) || 0; }
    function skillValue(p, nodeId) {
        const node = skillNode(nodeId);
        const r = rankOf(p, nodeId);
        if (!node || r < 1) return 0;
        if (node.ranks) return node.ranks[Math.min(r, node.ranks.length) - 1];
        if (node.scaling) return node.scaling.baseMultiplier + node.scaling.perRank * (r - 1);
        if (node.stunChance) return node.stunChance[Math.min(r, node.stunChance.length) - 1];
        if (node.dot && node.dot.flat) return node.dot.flat[Math.min(r, node.dot.flat.length) - 1];
        if (node.heal) return node.heal.maxHpPct + (node.heal.perRank || 0) * (r - 1);
        if (node.barrier) return node.barrier.armourMultiplier + (node.barrier.perRank || 0) * (r - 1);
        return r;
    }
    function passive(p, effectId) {
        let total = 0;
        for (const tree of D.skillTrees) for (const node of tree.nodes) {
            if (node.effect !== effectId) continue;
            const r = rankOf(p, node.id);
            if (r > 0) total += node.ranks[Math.min(r, node.ranks.length) - 1];
        }
        return total;
    }
    function tierUnlocked(p, tier) { return p.level >= (D.tierLevel[tier] || 1); }

    // ---------- derived stats (GDD Module 2.1) ----------
    const per = id => (byId(D.attributes, id) || { perPoint: {} }).perPoint;
    function maxHp(p) {
        const flat = HP_BASE + p.attributes.fortitude * per('fortitude').maxHp + (p.level - 1) * HP_PER_LEVEL + gearStat(p, 'maxHp');
        return Math.max(1, Math.round(flat * (1 + curseEffect(p, 'maxHpPct'))));
    }
    function maxStamina(p) { return STAMINA_BASE + (p.level - 1) * STAMINA_PER_LEVEL + Math.round(p.attributes.fortitude * 1.5); }
    function maxMarrow(p) { return Math.round(p.attributes.attunement * per('attunement').marrowMana + gearStat(p, 'maxMarrow')); }
    function maxSanity(p) { return SANITY_MAX; }
    function carryCapacity(p) { return 40 + p.attributes.might * per('might').carryCapacity; }

    // Armour = flat gear armour, lifted by Fortitude's natural layer and by
    // whatever the smithing tree has been told to do about it.
    function armourOf(p) {
        let flat = gearStat(p, 'armour');
        let mult = 1 + p.attributes.fortitude * per('fortitude').naturalArmourPct;
        mult += passive(p, 'armourPct');
        mult += passive(p, 'armourPerHeavyPiece') * heavyPieces(p);
        if (p.faction === 'syndicate') mult += D.factions.syndicate.bonus.armourPct;
        return Math.max(0, Math.round(flat * mult));
    }
    // the whole point of the curve: stacking armour approaches 100% and
    // never arrives, so nothing in the game is unhittable
    function armourMitigation(armour) { return armour / (armour + ARMOR_K); }

    function critChance(p) {
        let c = p.attributes.finesse * per('finesse').critChancePct + gearStat(p, 'critChancePct');
        const seeker = passive(p, 'perceptionToCrit');
        if (seeker) c += p.attributes.perception * seeker / 100;
        return clamp(c, 0, 0.95);
    }
    function critMultiplier(p) {
        return CRIT_BASE_MULTIPLIER
            + p.attributes.perception * per('perception').critDamagePct
            + passive(p, 'critDamagePct')
            + curseEffect(p, 'critDamagePct');
    }
    function hitRating(p) { return p.attributes.perception * per('perception').hitChancePct + gearStat(p, 'hitChancePct'); }
    function dodgeRating(p) {
        return p.attributes.finesse * per('finesse').dodgePct
            + gearStat(p, 'dodgePct')
            + passive(p, 'dodgeFlat');
    }
    function blockValue(p) {
        return Math.round(p.attributes.might * per('might').blockValue + gearStat(p, 'blockValue'));
    }
    function sanityResist(p) {
        return p.attributes.attunement * per('attunement').sanityResist + gearStat(p, 'sanityResist');
    }
    function hazardResist(p) {
        return clamp(gearStat(p, 'hazardResistPct') + passive(p, 'hazardResist'), 0, 0.95);
    }
    function carriedWeight(p) {
        let w = 0;
        for (const it of p.inventory || []) w += (it.weight || 0) * (it.count || 1);
        for (const slot of SLOTS) if (p.equipment[slot]) w += p.equipment[slot].weight || 0;
        return Math.round(w * 10) / 10;
    }

    // ---------- the combat maths (GDD Module 2.2) ----------
    function elementMultiplier(type, target) {
        if (target.immune && target.immune.indexOf(type) >= 0) return 0;
        if (target.weak && target.weak.indexOf(type) >= 0) return 1.5;
        if (target.resist && target.resist.indexOf(type) >= 0) return 0.5;
        return 1;
    }

    // Raw = base * statMultiplier * abilityMultiplier * variance
    // Net = Raw * elementMultiplier * (1 - Armor/(Armor+350))
    function computeDamage(rng, opts) {
        const variance = rf(rng, VARIANCE[0], VARIANCE[1]);
        const raw = opts.base * (1 + (opts.statBonus || 0)) * (opts.abilityMultiplier || 1) * variance;
        let armour = Math.max(0, opts.targetArmour || 0);
        if (opts.piercing) armour *= 0.5;
        if (opts.armourBreak) armour *= (1 - opts.armourBreak);
        const mitigation = armourMitigation(armour);
        let net = raw * (1 - mitigation) * (opts.elementMultiplier === undefined ? 1 : opts.elementMultiplier);
        return { raw: raw, mitigation: mitigation, net: Math.max(0, net) };
    }

    // 85% base, shifted by the gap between the attacker's hit and the
    // target's dodge. A roll that misses by less than ten points still
    // lands, for half, and cannot crit.
    function resolveSwing(rng, attackerHit, targetDodge) {
        const threshold = clamp(BASE_HIT_CHANCE + (attackerHit - targetDodge), HIT_FLOOR, HIT_CEILING);
        const roll = rng();
        if (roll <= threshold) return { outcome: 'hit', roll: roll, threshold: threshold };
        if (roll <= threshold + GLANCING_WINDOW) return { outcome: 'glancing', roll: roll, threshold: threshold };
        return { outcome: 'miss', roll: roll, threshold: threshold };
    }

    function skillCheck(rng, attributeValue, difficulty) {
        const roll = ri(rng, 1, 20);
        const total = roll + Math.floor(attributeValue / 2);
        if (roll === 20) return { roll, total, difficulty, pass: true, critical: 'success' };
        if (roll === 1) return { roll, total, difficulty, pass: false, critical: 'failure' };
        return { roll, total, difficulty, pass: total >= difficulty, critical: null };
    }

    function sanityLoss(p, base) {
        const resist = clamp(sanityResist(p) / 100, 0, 0.75);
        let loss = base * (1 - resist) * (1 - clamp(passive(p, 'sanityWard'), 0, 0.8));
        if (p.faction === 'dredgers') loss *= (1 + D.factions.dredgers.bonus.sanityLossPct);
        return Math.max(0, Math.round(loss));
    }
    function sanityTier(p) {
        const s = p.vitals.sanity;
        if (s <= 0) return 'panic';
        if (s < SANITY_ILLUSION) return 'illusions';
        if (s < 50) return 'fraying';
        if (s < 75) return 'uneasy';
        return 'steady';
    }

    // ---------- item generation (GDD Module 4 & 5) ----------
    function rollRarity(rng, bias) {
        // bias shifts the roll up the ladder: forge quality, Trophy rank,
        // dungeon depth all push toward the coloured end
        const pool = D.rarities.filter(r => !r.cursed);
        const chosen = weighted(rng, pool, r => r.weight * (1 + (bias || 0) * (D.rarities.indexOf(r) / 2)));
        return chosen;
    }

    function rollAffix(rng, pool, slot, tier, budget) {
        const legal = pool.filter(a => a.slots.indexOf(slot) >= 0);
        if (!legal.length) return null;
        const a = pick(rng, legal);
        const roll = rf(rng, a.min, a.max);
        const tierScale = 0.45 + tier * 0.11;          // a tier-1 affix is not a tier-5 affix
        const value = a.pct
            ? Math.round(roll * budget * tierScale * 1000) / 1000
            : Math.max(1, Math.round(roll * budget * tierScale));
        return { id: a.id, name: a.name, stat: a.stat, value: value, pct: !!a.pct };
    }

    function nameItem(baseName, affixes) {
        const pre = (affixes.prefix || [])[0];
        const suf = (affixes.suffix || [])[0];
        return (pre ? pre.name + ' ' : '') + baseName + (suf ? ' ' + suf.name : '');
    }

    function makeItem(g, recipe, opts) {
        const rng = g.rng, o = opts || {};
        const band = o.qualityScore === undefined ? bandFor(60) : bandFor(o.qualityScore);
        let rarity = o.rarity || rollRarity(rng, o.rarityBias || 0);
        // a piece you forged well cannot come off the anvil Common: the
        // quality band sets a floor and the roll may still beat it
        if (o.forged && !rarity.cursed) {
            const floorId = { defective: 'common', standard: 'sturdy', masterwork: 'abyssal_rare', abyssal_forged: 'dread_epic' }[band.id];
            const floor = rarityById(floorId);
            if (floor && D.rarities.indexOf(floor) > D.rarities.indexOf(rarity)) rarity = floor;
        }
        const material = materialById(o.materialId) || D.materials.find(m => m.tier === recipe.tier) || D.materials[0];

        const statMult = band.statMultiplier * rarity.budget * (material.statScale || 1) / 1.0;
        const base_stats = {};
        for (const k in recipe.base) {
            const v = recipe.base[k];
            if (typeof v === 'boolean') { base_stats[k] = v; continue; }
            base_stats[k] = k.endsWith('Pct') ? Math.round(v * statMult * 1000) / 1000 : Math.max(1, Math.round(v * statMult));
        }

        const affixes = { prefix: [], suffix: [] };
        const nPre = rarity.prefixes + (band.extraAffixes || 0);
        for (let i = 0; i < nPre; i++) {
            const a = rollAffix(rng, D.prefixes, recipe.slot, recipe.tier, rarity.budget);
            if (a && !affixes.prefix.some(x => x.id === a.id)) affixes.prefix.push(a);
        }
        for (let i = 0; i < rarity.suffixes; i++) {
            const a = rollAffix(rng, D.suffixes, recipe.slot, recipe.tier, rarity.budget);
            if (a && !affixes.suffix.some(x => x.id === a.id)) affixes.suffix.push(a);
        }

        const socketRange = rarity.sockets;
        const materialSockets = material.sockets || 0;
        const socketCount = Math.min(3, ri(rng, socketRange[0], socketRange[1]) + (o.forged ? materialSockets : 0));
        const sockets = [];
        for (let i = 0; i < socketCount; i++) sockets.push({ slot: i + 1, gem_id: null, bonus: null });

        const durMax = Math.round((60 + recipe.tier * 30 + passive(g.p || { skills: {} }, 'durability')) * band.durabilityMultiplier);

        const item = {
            item_id: 'itm_' + (g.itemSeq++).toString(36),
            recipe_id: recipe.id,
            name: '',
            rarity: rarity.id,
            rarity_name: rarity.name,
            rarity_colour: rarity.colour,
            quality_band: band.id,
            quality_score: o.qualityScore === undefined ? null : o.qualityScore,
            tier: recipe.tier,
            slot: recipe.slot,
            heavy: !!recipe.heavy,
            base_stats: base_stats,
            damage_type: recipe.damageType || null,
            piercing: !!recipe.base.piercing,
            permanent_kill: !!recipe.permanentKill,
            counters: recipe.counters || null,
            affixes: affixes,
            sockets: sockets,
            durability: { current: durMax, max: durMax },
            weight: recipe.weight,
            value: Math.round(recipe.value * rarity.budget * band.statMultiplier),
            curse: null
        };
        if (rarity.cursed) {
            const c = pick(rng, D.curses);
            item.curse = c.id;
            item.name = c.name.replace('Cursed: ', '') + ' ' + recipe.name;
        }
        if (!item.name) item.name = nameItem(recipe.name, affixes);
        return item;
    }

    function canCraft(p, recipe) {
        if (recipe.faction && p.faction !== recipe.faction) return false;
        if ((p.life_skills.smithing.level || 1) < (recipe.skill || 1)) return false;
        for (const m in recipe.cost) if ((p.materials[m] || 0) < recipe.cost[m]) return false;
        return true;
    }
    function payFor(p, recipe) { for (const m in recipe.cost) p.materials[m] -= recipe.cost[m]; }

    function equip(g, item) {
        const p = g.p;
        if (item.slot === 'off_hand' && p.level < 10) { log(g, 'the off-hand slot opens at level 10.', 'warn'); return false; }
        const old = p.equipment[item.slot];
        p.equipment[item.slot] = item;
        const idx = p.inventory.indexOf(item);
        if (idx >= 0) p.inventory.splice(idx, 1);
        if (old) p.inventory.push(old);
        clampVitals(p);
        log(g, 'equipped ' + item.name + '.');
        bus.emit('ITEM_EQUIPPED', item);
        return true;
    }
    function clampVitals(p) {
        p.vitals.max_hp = maxHp(p);
        p.vitals.max_stamina = maxStamina(p);
        p.vitals.max_marrow_mana = maxMarrow(p);
        p.vitals.max_sanity = maxSanity(p);
        p.vitals.hp = clamp(p.vitals.hp, 0, p.vitals.max_hp);
        p.vitals.stamina = clamp(p.vitals.stamina, 0, p.vitals.max_stamina);
        p.vitals.marrow_mana = clamp(p.vitals.marrow_mana, 0, p.vitals.max_marrow_mana);
        p.vitals.sanity = clamp(p.vitals.sanity, 0, p.vitals.max_sanity);
    }

    // ---------- the Drowned Admiralty (GDD Module 3) ----------
    const RANK_BY_TIER = tier => D.nemesisRanks.find(r => r.tier === tier) || D.nemesisRanks[0];
    // roster entries are keyed by nemesis_id, not id — byId() would silently
    // find nothing, and a Lord that never gets looked up never remembers
    // anything that happened to it
    const lordById = (roster, id) => roster.find(n => n.nemesis_id === id) || null;

    // A Lord's profile is derived from its power index and its rank's
    // multipliers. Pulled out and named because it is the hardest thing in
    // the game to balance by eye — a Lord is a fight you are meant to lose
    // sometimes, and the margin either side of that is narrow.
    const NEMESIS_SCALE = { hpBase: 120, hpPerPower: 34, dmgBase: 6, dmgPerPower: 3.6, armBase: 25, armPerPower: 4 };
    // Module 3's worked example puts a Deck Captain at 1850 hp / 85 damage /
    // 180 armour against a level-12 diver with 532 hp. Those two numbers do
    // not describe a fight — that captain kills the document's own example
    // character in seven rounds and takes twenty-eight to die — so the shape
    // of the formula is the document's and the constants are measured.

    function lordDisplayName(n) { return n.title ? n.name + ', ' + n.title : n.name; }

    function makeLord(g, opts) {
        const rng = g.rng, o = opts || {};
        const tier = o.tier === undefined ? 1 : o.tier;
        const rank = RANK_BY_TIER(tier);
        const creature = o.creature ? byId(D.lordCreatures, o.creature) : pick(rng, D.lordCreatures);
        const realm = o.realm || pick(rng, D.realms).id;
        const level = o.level || Math.max(2, realmById(realm).layer * 5 + ri(rng, -1, 2));
        const faction = o.faction || pick(rng, ['syndicate_mutant', 'dredger_born', 'ash_touched', 'feral']);

        const node = {
            nemesis_id: 'nem_' + (g.lordSeq++).toString(36),
            name: pick(rng, D.lordNames.given),
            title: rank.named ? pick(rng, D.lordNames.epithet) : null,
            rank: rank.name,
            tier: tier,
            power_index: level + tier * 3,
            faction_origin: faction,
            current_zone: realm,
            status: 'active',
            base_creature: creature.id,
            level: level,
            visual_traits: { scar: null, mutation: null, weapon: creature.weapon },
            combat_profile: { max_hp: 0, current_hp: 0, base_damage: 0, armor: 0, speed: 10 },
            traits: { immunities: [], enrage_triggers: [], vulnerabilities: [], phobias: [] },
            memories: [],
            grudge: 0,
            dialogue_set: {
                intro_encounter: pick(rng, D.lordDialogue.intro),
                on_kill_player: pick(rng, D.lordDialogue.onKill),
                on_flee: pick(rng, D.lordDialogue.onFlee)
            }
        };
        // a rank's strengths are rolled at birth; its weaknesses are usually earned
        for (let i = 0; i < (rank.strengths || 0); i++) {
            const pool = i === 0 ? D.nemesisTraits.immunities.filter(t => !t.earned) : D.nemesisTraits.enrages;
            const t = pick(rng, pool);
            const bucket = i === 0 ? node.traits.immunities : node.traits.enrage_triggers;
            if (bucket.indexOf(t.id) < 0) bucket.push(t.id);
        }
        for (let i = 0; i < (rank.weaknesses || 0); i++) {
            const t = pick(rng, D.nemesisTraits.vulnerabilities.filter(x => !x.earned));
            if (t && node.traits.vulnerabilities.indexOf(t.id) < 0) node.traits.vulnerabilities.push(t.id);
        }
        refreshLordProfile(node);
        return node;
    }

    // the combat profile is derived, never stored by hand, so a mutation is
    // one field change and a recomputation rather than six numbers to keep
    // in step with each other
    function refreshLordProfile(n) {
        const c = byId(D.lordCreatures, n.base_creature) || D.lordCreatures[0];
        const rank = D.nemesisRanks.find(r => r.name === n.rank) || D.nemesisRanks[0];
        const power = n.power_index;
        const S = NEMESIS_SCALE;
        const hp = Math.round((S.hpBase + power * S.hpPerPower) * c.hp * rank.hpMultiplier);
        n.combat_profile = {
            max_hp: hp,
            current_hp: hp,
            base_damage: Math.round((S.dmgBase + power * S.dmgPerPower) * c.damage * rank.damageMultiplier),
            armor: Math.round((S.armBase + power * S.armPerPower) * c.armour),
            speed: Math.round(10 + (c.dodge * 40) - (n.traits.vulnerabilities.indexOf('brittle_shell') >= 0 ? 1 : 0))
        };
        return n;
    }

    function lordToFoe(n) {
        const c = byId(D.lordCreatures, n.base_creature) || D.lordCreatures[0];
        const immune = [], resist = [], weak = [];
        for (const id of n.traits.immunities) {
            const t = byId(D.nemesisTraits.immunities, id);
            if (t && t.immuneTo) for (const e of t.immuneTo) immune.push(e);
        }
        for (const id of n.traits.vulnerabilities) {
            const t = byId(D.nemesisTraits.vulnerabilities, id);
            if (t && t.element) weak.push(t.element);
        }
        return {
            id: n.nemesis_id, nemesis_id: n.nemesis_id, lord: true,
            name: lordDisplayName(n), level: n.level, rank: n.rank, tier: n.tier,
            hp: n.combat_profile.max_hp, max_hp: n.combat_profile.max_hp,
            damage: n.combat_profile.base_damage, damageType: c.damageType,
            armour: n.combat_profile.armor,
            hit: 0.08 + n.tier * 0.02, dodge: c.dodge,
            weak: weak, resist: resist, immune: immune,
            absorbs: n.traits.immunities.indexOf('abyssal_attuned') >= 0,
            traits: n.traits, sanity: 4 + n.tier * 3,
            xp: Math.round(400 * n.power_index * (0.6 + n.tier * 0.5)),
            coin: Math.round(60 * n.power_index * (0.5 + n.tier * 0.4)),
            drops: {}, text: c.text, intro: n.dialogue_set.intro_encounter
        };
    }

    // ---------- nemesis lifecycle ----------
    function remember(n, type, day, location, detail) {
        n.memories.push({ event_type: type, timestamp_game_day: day, location: location, detail: detail });
        if (n.memories.length > 40) n.memories.shift();
    }
    function addTrait(n, bucket, id) {
        if (n.traits[bucket].indexOf(id) < 0) n.traits[bucket].push(id);
    }
    function rosterCount(g, tier) { return g.roster.filter(n => n.tier === tier && n.status === 'active').length; }

    // A nameless thing that kills a diver is a Deck Captain by morning.
    // ---------- the courier ----------
    // A Drowned Lord that killed you can be sent after somebody else. There
    // is no server behind this: the lord travels as a code, the same way a
    // save does, and the other player pastes it into their admiralty.
    //
    // Everything that arrives is a stranger's JSON. It becomes a creature
    // that fights you and a name that gets drawn on your screen, so nothing
    // in it is taken on trust: the strings are cut to length and stripped,
    // every id is checked against the content file, the numbers are clamped
    // to what this game could actually have produced, and the combat profile
    // is recomputed here from scratch rather than read out of the envelope.
    const LORD_FORMAT = 'echoes-drowned-lord';
    const LORD_FORMAT_VERSION = 1;
    const RECEIPT_FORMAT = 'echoes-lord-ended';
    const MAX_NAME = 24, MAX_LINE = 160, MAX_MEMORIES = 6, MAX_SENDER = 24;
    const COURIER_MAX_LEVEL = MAX_LEVEL, COURIER_MAX_POWER = 90;

    const b64 = {
        encode: s => btoa(unescape(encodeURIComponent(s))),
        decode: s => decodeURIComponent(escape(atob(s)))
    };
    function courierSum(str) {
        let h = 5381;
        for (let i = 0; i < str.length; i++) { h = ((h << 5) + h) + str.charCodeAt(i); h = h & h; }
        return Math.abs(h).toString(16);
    }
    // one line of somebody else's text, with the control characters and the
    // zero-width tricks taken out and a hard cap on the length
    function courierText(v, max) {
        return String(v === null || v === undefined ? '' : v)
            .replace(/[\u0000-\u001f\u007f]/g, ' ')
            .replace(/[\u200b-\u200f\u2028\u2029\ufeff]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, max);
    }
    const courierInt = (v, lo, hi, fallback) => {
        const n = Math.round(Number(v));
        return isFinite(n) ? clamp(n, lo, hi) : fallback;
    };
    // an id is only an id if the content file has one by that name
    const courierId = (v, list, fallback) => (byId(list, String(v || '')) ? String(v) : fallback);
    const courierIds = (arr, list) => (Array.isArray(arr) ? arr : [])
        .map(x => String(x || ''))
        .filter((x, i, a) => byId(list, x) && a.indexOf(x) === i)
        .slice(0, 4);

    function packLord(g, n) {
        const p = g.p;
        const body = {
            name: courierText(n.name, MAX_NAME),
            title: courierText(n.title, MAX_NAME),
            rank: n.rank,
            tier: n.tier,
            level: n.level,
            power_index: n.power_index,
            grudge: n.grudge,
            base_creature: n.base_creature,
            current_zone: n.current_zone,
            faction_origin: n.faction_origin,
            traits: {
                immunities: n.traits.immunities || [],
                enrage_triggers: n.traits.enrage_triggers || [],
                vulnerabilities: n.traits.vulnerabilities || [],
                phobias: n.traits.phobias || []
            },
            dialogue_set: {
                intro_encounter: courierText(n.dialogue_set.intro_encounter, MAX_LINE),
                on_kill_player: courierText(n.dialogue_set.on_kill_player, MAX_LINE),
                on_flee: courierText(n.dialogue_set.on_flee, MAX_LINE)
            },
            memories: (n.memories || []).slice(-MAX_MEMORIES).map(m => ({
                event_type: courierText(m.event_type, 32),
                timestamp_game_day: courierInt(m.timestamp_game_day, 0, 99999, 1),
                location: courierText(m.location, 32),
                detail: courierText(m.detail, MAX_LINE)
            })),
            sender: courierText(p.name, MAX_SENDER),
            sender_seed: p.seed,
            origin_id: n.nemesis_id
        };
        const raw = JSON.stringify(body);
        return b64.encode(JSON.stringify({
            format: LORD_FORMAT, version: LORD_FORMAT_VERSION,
            sent_at: new Date().toISOString(), checksum: courierSum(raw), lord: body
        }));
    }

    // returns { ok, lord, sender, error }. Never throws, never half-applies.
    function unpackLord(g, code) {
        let env;
        try { env = JSON.parse(b64.decode(String(code || '').trim())); }
        catch (e) { return { ok: false, error: 'that is not a lord' }; }
        if (!env || env.format !== LORD_FORMAT) return { ok: false, error: 'that code is from somewhere else' };
        if (env.version > LORD_FORMAT_VERSION) return { ok: false, error: 'that lord is from a newer tide' };
        const body = env.lord;
        if (!body || typeof body !== 'object') return { ok: false, error: 'there is nothing in it' };
        if (env.checksum && env.checksum !== courierSum(JSON.stringify(body))) {
            return { ok: false, error: 'that lord arrived damaged' };
        }
        if (g.p && body.sender_seed === g.p.seed) return { ok: false, error: 'that one is already yours' };

        const rank = D.nemesisRanks.find(r => r.name === body.rank) || D.nemesisRanks[1];
        const tier = courierInt(body.tier, 1, D.nemesisRanks.length - 1, 1);
        const creature = courierId(body.base_creature, D.lordCreatures, D.lordCreatures[0].id);
        const realm = realmById(body.current_zone) ? body.current_zone : (g.p ? g.p.realm : D.realms[0].id);
        const n = {
            // a fresh id: an incoming one must not be able to name itself
            // over a lord already on your wall
            nemesis_id: 'nem_' + (g.lordSeq++).toString(36) + 'x',
            name: courierText(body.name, MAX_NAME) || 'Something',
            title: courierText(body.title, MAX_NAME) || null,
            rank: rank.name,
            tier: tier,
            power_index: courierInt(body.power_index, 1, COURIER_MAX_POWER, 10),
            faction_origin: courierText(body.faction_origin, 32) || 'feral',
            current_zone: realm,
            status: 'hunting',
            base_creature: creature,
            level: courierInt(body.level, 1, COURIER_MAX_LEVEL, 5),
            visual_traits: { scar: null, mutation: null, weapon: (byId(D.lordCreatures, creature) || {}).weapon },
            combat_profile: { max_hp: 0, current_hp: 0, base_damage: 0, armor: 0, speed: 10 },
            traits: {
                immunities: courierIds(body.traits && body.traits.immunities, D.nemesisTraits.immunities),
                enrage_triggers: courierIds(body.traits && body.traits.enrage_triggers, D.nemesisTraits.enrages),
                vulnerabilities: courierIds(body.traits && body.traits.vulnerabilities, D.nemesisTraits.vulnerabilities),
                phobias: courierIds(body.traits && body.traits.phobias, D.nemesisTraits.phobias)
            },
            memories: (Array.isArray(body.memories) ? body.memories : []).slice(0, MAX_MEMORIES).map(m => ({
                event_type: courierText(m && m.event_type, 32) || 'travelled',
                timestamp_game_day: courierInt(m && m.timestamp_game_day, 0, 99999, 1),
                location: courierText(m && m.location, 32),
                detail: courierText(m && m.detail, MAX_LINE)
            })),
            grudge: courierInt(body.grudge, 0, 5, 1),
            dialogue_set: {
                intro_encounter: courierText(body.dialogue_set && body.dialogue_set.intro_encounter, MAX_LINE)
                    || pick(g.rng, D.lordDialogue.intro),
                on_kill_player: courierText(body.dialogue_set && body.dialogue_set.on_kill_player, MAX_LINE)
                    || pick(g.rng, D.lordDialogue.onKill),
                on_flee: courierText(body.dialogue_set && body.dialogue_set.on_flee, MAX_LINE)
                    || pick(g.rng, D.lordDialogue.onFlee)
            },
            sent_by: courierText(body.sender, MAX_SENDER) || 'somebody',
            origin_id: courierText(body.origin_id, 40),
            origin_seed: courierInt(body.sender_seed, 0, 4294967295, 0)
        };
        // the numbers are ours, computed from the identity — never theirs
        refreshLordProfile(n);
        return { ok: true, lord: n, sender: n.sent_by };
    }

    // a lord you have been sent joins the wall, hunting you
    function receiveLord(g, code) {
        const got = unpackLord(g, code);
        if (!got.ok) return got;
        const n = got.lord;
        if (g.roster.some(x => x.origin_id && x.origin_id === n.origin_id)) {
            g.lordSeq--;
            return { ok: false, error: 'that one has already found you once' };
        }
        remember(n, 'travelled', g.p.world_state.current_day, n.current_zone,
            'sent after you by ' + n.sent_by);
        n.current_zone = g.p.realm;
        g.roster.push(n);
        log(g, lordDisplayName(n) + ' has come a long way to find you. ' + n.sent_by + ' sent it.', 'bad');
        bus.emit('NEMESIS_ARRIVED', n);
        achieve('echoes-courier');
        save(g);
        return { ok: true, lord: n };
    }

    // and when you end it, a receipt goes back the other way
    function packReceipt(g, n) {
        const body = {
            origin_id: courierText(n.origin_id, 40),
            origin_seed: n.origin_seed || 0,
            name: courierText(lordDisplayName(n), MAX_NAME + MAX_NAME + 2),
            ender: courierText(g.p.name, MAX_SENDER),
            day: g.p.world_state.current_day
        };
        const raw = JSON.stringify(body);
        return b64.encode(JSON.stringify({
            format: RECEIPT_FORMAT, version: LORD_FORMAT_VERSION,
            checksum: courierSum(raw), receipt: body
        }));
    }

    function readReceipt(g, code) {
        let env;
        try { env = JSON.parse(b64.decode(String(code || '').trim())); }
        catch (e) { return { ok: false, error: 'that is not a receipt' }; }
        if (!env || env.format !== RECEIPT_FORMAT) return { ok: false, error: 'that code is from somewhere else' };
        const body = env.receipt;
        if (!body || typeof body !== 'object') return { ok: false, error: 'there is nothing in it' };
        if (env.checksum && env.checksum !== courierSum(JSON.stringify(body))) {
            return { ok: false, error: 'that receipt arrived damaged' };
        }
        if (g.p && body.origin_seed && body.origin_seed !== g.p.seed) {
            return { ok: false, error: 'that receipt is for somebody else\'s lord' };
        }
        const n = g.roster.find(x => x.nemesis_id === courierText(body.origin_id, 40));
        if (!n) return { ok: false, error: 'no lord of yours by that name' };
        if (n.status === 'dead') return { ok: false, error: lordDisplayName(n) + ' was already ended' };
        const ender = courierText(body.ender, MAX_SENDER) || 'somebody';
        n.status = 'dead';
        remember(n, 'ended_elsewhere', g.p.world_state.current_day, n.current_zone, 'ended by ' + ender);
        g.p.stats.lords_ended = (g.p.stats.lords_ended || 0) + 1;
        log(g, lordDisplayName(n) + ' is dead. ' + ender + ' finished it, a long way from here.', 'good');
        bus.emit('NEMESIS_ENDED_ELSEWHERE', n);
        achieve('echoes-courier');
        save(g);
        return { ok: true, lord: n, ender: ender };
    }

    function promoteOnKill(g, foe, deathType) {
        const p = g.p;
        let n = foe.nemesis_id ? lordById(g.roster, foe.nemesis_id) : null;

        if (!n) {
            // Tier 0 Brine Scum earns a seat, if there is one going
            const rank = RANK_BY_TIER(1);
            if (rosterCount(g, 1) >= rank.slots) {
                const weakest = g.roster.filter(x => x.tier === 1 && x.status === 'active')
                    .sort((a, b) => a.power_index - b.power_index)[0];
                if (weakest) { weakest.status = 'retired'; remember(weakest, 'lost_seat', p.world_state.current_day, weakest.current_zone, 'shouldered out by a nameless one'); }
            }
            n = makeLord(g, { tier: 1, realm: p.realm, level: Math.max(2, p.level) });
            n.title = D.earnedTitles['killed_by_' + deathType] || D.earnedTitles.killed_by_physical;
            g.roster.push(n);
            log(g, 'the thing that killed you has a name now: ' + lordDisplayName(n) + '.', 'bad');
            bus.emit('NEMESIS_BORN', n);
        } else {
            n.power_index += 1;
            if (!n.title || D.lordNames.epithet.indexOf(n.title) >= 0) {
                n.title = D.earnedTitles['killed_by_' + deathType] || n.title;
            }
            n.visual_traits.mutation = n.visual_traits.mutation || 'chitin_armored_shoulder';
            refreshLordProfile(n);
            // three kills and it starts looking at the seat above it
            const kills = n.memories.filter(m => m.event_type === 'killed_player').length;
            if (kills >= 2) tryPromote(g, n);
            log(g, lordDisplayName(n) + ' is stronger for having killed you.', 'bad');
        }
        n.grudge = Math.min(5, n.grudge + 1);
        n.current_zone = p.realm;
        remember(n, 'killed_player', p.world_state.current_day, p.realm, 'killed you by ' + deathType);
        bus.emit('PLAYER_DIED', n.nemesis_id);
        return n;
    }

    function tryPromote(g, n) {
        const nextTier = n.tier + 1;
        const rank = RANK_BY_TIER(nextTier);
        if (!rank || nextTier > 3) return false;
        const held = g.roster.filter(x => x.tier === nextTier && x.status === 'active');
        if (held.length >= rank.slots) {
            // take a seat off the weakest incumbent — who is demoted, not
            // removed, and who now has something to be angry about
            const incumbent = held.sort((a, b) => a.power_index - b.power_index)[0];
            if (incumbent.power_index >= n.power_index) return false;
            incumbent.tier = n.tier;
            incumbent.rank = RANK_BY_TIER(n.tier).name;
            incumbent.grudge = Math.min(5, incumbent.grudge + 2);
            remember(incumbent, 'demoted', g.p.world_state.current_day, incumbent.current_zone, 'lost the seat to ' + lordDisplayName(n));
            refreshLordProfile(incumbent);
        }
        n.tier = nextTier;
        n.rank = rank.name;
        n.power_index += 2;
        for (let i = n.traits.immunities.length; i < (rank.strengths || 1); i++) {
            const t = pick(g.rng, D.nemesisTraits.immunities.filter(x => !x.earned));
            addTrait(n, 'immunities', t.id);
        }
        if (rank.enrages && !n.traits.enrage_triggers.length) {
            addTrait(n, 'enrage_triggers', pick(g.rng, D.nemesisTraits.enrages).id);
        }
        refreshLordProfile(n);
        remember(n, 'promoted', g.p.world_state.current_day, n.current_zone, 'took a ' + rank.name + ' seat');
        log(g, lordDisplayName(n) + ' has been promoted to ' + rank.name + '.', 'bad');
        bus.emit('NEMESIS_PROMOTED', n);
        return true;
    }

    function lordSawYouRun(g, n) {
        addTrait(n, 'vulnerabilities', 'coward_scent');
        n.grudge = Math.min(5, n.grudge + 1);
        n.status = 'hunting';
        remember(n, 'player_fled', g.p.world_state.current_day, g.p.realm, 'you ran');
        if (!n.title || D.lordNames.epithet.indexOf(n.title) >= 0) n.title = D.earnedTitles.player_fled;
        bus.emit('PLAYER_FLED', n.nemesis_id);
    }

    // it walked away from a fight: whatever nearly finished it becomes the
    // thing it can no longer be finished by
    function lordSurvived(g, n, damageByType) {
        let total = 0, top = null, topV = 0;
        for (const k in damageByType) { total += damageByType[k]; if (damageByType[k] > topV) { topV = damageByType[k]; top = k; } }
        remember(n, 'survived_encounter', g.p.world_state.current_day, n.current_zone, 'walked away from you');
        n.grudge = Math.min(5, n.grudge + 1);
        if (!total || !top || topV / total < 0.30) return null;

        if (top === 'burn' && n.traits.immunities.indexOf('pyre_scarred') < 0) {
            addTrait(n, 'immunities', 'pyre_scarred');
            n.visual_traits.scar = 'burned_to_the_bone';
            if (!n.title || D.lordNames.epithet.indexOf(n.title) >= 0) n.title = D.earnedTitles.survived_fire;
            // burned once, and it may never stand for it again
            if (chance(g.rng, 0.40)) addTrait(n, 'phobias', 'fear_of_ash_fire');
            remember(n, 'survived_fire', g.p.world_state.current_day, n.current_zone, 'gained Pyre-Scarred');
            refreshLordProfile(n);
            return byId(D.nemesisTraits.immunities, 'pyre_scarred');
        }
        if ((top === 'physical' || top === 'crush') && n.traits.vulnerabilities.indexOf('one_eyed') < 0 && chance(g.rng, 0.45)) {
            addTrait(n, 'vulnerabilities', 'one_eyed');
            n.visual_traits.scar = 'blind_left_eye';
            if (!n.title || D.lordNames.epithet.indexOf(n.title) >= 0) n.title = D.earnedTitles.lost_an_eye;
            remember(n, 'lost_an_eye', g.p.world_state.current_day, n.current_zone, 'lost an eye to you');
            refreshLordProfile(n);
            return byId(D.nemesisTraits.vulnerabilities, 'one_eyed');
        }
        if (chance(g.rng, 0.35)) {
            const t = pick(g.rng, D.nemesisTraits.vulnerabilities.filter(x => !x.earned));
            if (t && n.traits.vulnerabilities.indexOf(t.id) < 0) {
                addTrait(n, 'vulnerabilities', t.id);
                remember(n, 'wounded', g.p.world_state.current_day, n.current_zone, 'gained ' + t.name);
                refreshLordProfile(n);
                return t;
            }
        }
        return null;
    }

    function lordDefeated(g, n, killingDamageType) {
        const weapon = g.p.equipment.main_hand;
        const permanent = (weapon && weapon.permanent_kill)
            || (g.p.faction === 'inquisitors' && killingDamageType === 'burn')
            || (g.p.faction === 'dredgers' && killingDamageType === 'abyssal');
        if (permanent) {
            n.status = 'dead';
            g.p.stats.lords_ended++;
            remember(n, 'killed_permanently', g.p.world_state.current_day, n.current_zone, 'you ended it properly');
            log(g, lordDisplayName(n) + ' is dead, and stays dead.', 'good');
            achieve('echoes-lord');
            bus.emit('NEMESIS_KILLED', n);
            return 'dead';
        }
        if (n.tier > 0) {
            n.tier -= 1;
            n.rank = RANK_BY_TIER(n.tier).name;
        }
        n.power_index = Math.max(1, n.power_index - 2);
        n.grudge = Math.min(5, n.grudge + 2);
        n.status = 'active';
        refreshLordProfile(n);
        remember(n, 'poorly_drowned', g.p.world_state.current_day, n.current_zone, 'you put it down and it did not take');
        log(g, lordDisplayName(n) + ' goes under. It does not stay under.', 'warn');
        return 'poorly_drowned';
    }

    // P(ambush) = base + grudge*step + coward-scent bonus, capped
    function ambushChance(g, n) {
        let p = AMBUSH_BASE + AMBUSH_PER_GRUDGE * (n.grudge || 0);
        if (n.traits.vulnerabilities.indexOf('coward_scent') >= 0) {
            p += byId(D.nemesisTraits.vulnerabilities, 'coward_scent').ambushBonus;
        }
        for (const slot of SLOTS) {
            const it = g.p.equipment[slot];
            if (it && it.curse) p += curseEffect(g.p, 'ambushChancePct') > 0 ? 0 : 0;
        }
        p += Math.max(0, curseEffect(g.p, 'ambushChancePct'));
        if (n.status === 'hunting') p += 0.08;
        return clamp(p, 0, AMBUSH_CAP);
    }
    function lordsIn(g, realmId) { return g.roster.filter(n => n.current_zone === realmId && n.status !== 'dead' && n.status !== 'retired'); }
    function rollAmbush(g, realmId) {
        const here = lordsIn(g, realmId);
        for (const n of here.sort((a, b) => b.grudge - a.grudge)) {
            if (chance(g.rng, ambushChance(g, n))) return n;
        }
        return null;
    }

    // the admiralty is generated at new-game and the seats stay filled
    function birthAdmiralty(g) {
        const roster = [];
        const seed = { g: g, roster: roster };
        for (const realm of D.realms) {
            for (let i = 0; i < 3; i++) roster.push(makeLord(g, { tier: 1, realm: realm.id }));
        }
        for (const realm of D.realms) roster.push(makeLord(g, { tier: 2, realm: realm.id }));
        roster.push(makeLord(g, { tier: 3, realm: 'drowned_spire', level: 30 }));
        return roster;
    }

    // ---------- logging ----------
    function log(g, text, kind) {
        g.log.unshift({ text: text, kind: kind || '' });
        if (g.log.length > 90) g.log.pop();
    }
    function fightLog(g, text, kind) {
        if (!g.fight) return;
        g.fight.log.unshift({ text: text, kind: kind || '' });
        if (g.fight.log.length > 60) g.fight.log.pop();
    }
    function achieve(id) { try { if (window.unlockAchievement) unlockAchievement(id); } catch (e) { } }

    // the game's own switch, under the site's: the site can silence
    // everything, this silences only the tide
    const PREFS_KEY = 'mrhakan98-echoes-prefs';
    let prefsCache = null;
    function prefs() {
        if (prefsCache) return prefsCache;
        try { prefsCache = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null') || {}; } catch (e) { prefsCache = {}; }
        return prefsCache;
    }
    function setPref(k, v) {
        prefs()[k] = v;
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefsCache)); } catch (e) { }
    }
    const muted = () => !!prefs().mute;
    function sound(name) { if (muted()) return; try { if (window.playSound) playSound(name); } catch (e) { } }

    // short synth thumps for the things the samples do not cover: a blow
    // landing, a miss, the anvil, the line
    let actx = null;
    function tone(freq, dur, o) {
        if (muted() || window.soundEnabled === false) return;
        if (typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
            if (!actx) actx = new AC();
            if (actx.state === 'suspended') actx.resume().catch(() => { });
            o = o || {};
            const t0 = actx.currentTime + (o.delay || 0);
            const osc = actx.createOscillator(), gain = actx.createGain();
            osc.type = o.type || 'square';
            osc.frequency.setValueAtTime(freq, t0);
            if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.exponentialRampToValueAtTime(o.gain || 0.03, t0 + 0.008);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(gain); gain.connect(actx.destination);
            osc.start(t0); osc.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    const SFX = {
        hit: () => tone(150, 0.12, { to: 70, type: 'triangle', gain: 0.07 }),
        crit: () => { tone(220, 0.08, { type: 'square', gain: 0.04 }); tone(110, 0.2, { to: 50, type: 'triangle', gain: 0.08, delay: 0.05 }); },
        miss: () => tone(700, 0.12, { to: 300, type: 'sine', gain: 0.025 }),
        hurt: () => tone(110, 0.18, { to: 55, type: 'sawtooth', gain: 0.04 }),
        heal: () => { tone(440, 0.08, { type: 'sine' }); tone(660, 0.12, { type: 'sine', delay: 0.07 }); },
        win: () => { tone(392, 0.1); tone(523, 0.1, { delay: 0.1 }); tone(659, 0.22, { delay: 0.2 }); },
        lose: () => { tone(220, 0.2, { type: 'sawtooth', gain: 0.025 }); tone(147, 0.4, { delay: 0.18, type: 'sawtooth', gain: 0.025 }); },
        clink: good => tone(good ? 1320 : 520, good ? 0.14 : 0.1, { type: 'triangle', gain: 0.05 }),
        splash: () => tone(320, 0.25, { to: 110, type: 'sine', gain: 0.05 })
    };
    function sfx(g, name, arg) { if (g && g.body && SFX[name]) SFX[name](arg); }

    // a number that floats off whoever was hit; drawn by the battle loop,
    // never saved — a fight is not part of the save
    function pop(g, who, text, kind) {
        const f = g.fight;
        if (!f) return;
        f.pops = f.pops || [];
        const same = f.pops.filter(q => q.who === who && q.t < 20).length;
        f.pops.push({ who: who, text: String(text), kind: kind, t: 0, lane: same });
        if (f.pops.length > 8) f.pops.shift();
        f.popCount = (f.popCount || 0) + 1;
        if (who === 'foe' && (kind === 'hit' || kind === 'crit' || kind === 'weak')) f.shakeFoe = kind === 'crit' ? 12 : 7;
        if (who === 'me' && kind === 'hurt') f.shake = 9;
        if (kind === 'hurt') sfx(g, 'hurt');
        else if (kind === 'crit') sfx(g, 'crit');
        else if (kind === 'hit' || kind === 'weak') sfx(g, 'hit');
        else if (kind === 'miss') sfx(g, 'miss');
        else if (kind === 'heal') sfx(g, 'heal');
    }

    // ---------- foes ----------
    function foeFromTemplate(tpl, statMultiplier) {
        const m = statMultiplier || 1;
        const hp = Math.round((tpl.total_hp || tpl.hp) * m);
        return {
            id: tpl.id, name: tpl.name, level: tpl.level,
            hp: hp, max_hp: hp,
            damage: Math.round(tpl.damage * m),
            damageType: tpl.damageType,
            armour: Math.round(tpl.armour * m),
            hit: tpl.hit || 0.08, dodge: tpl.dodge || 0.05,
            weak: (tpl.weak || []).slice(), resist: (tpl.resist || []).slice(), immune: [],
            sanity: tpl.sanity || 0,
            xp: Math.round((tpl.xp || 50) * m), coin: Math.round((tpl.coin || 10) * m),
            drops: tpl.drops || {},
            phases: tpl.phases || null, phase: 0,
            intro: tpl.intro || '', text: tpl.text || '',
            codex: tpl.codex || null,
            boss: !!tpl.phases,
            add: !!tpl.add, heals_owner_pct: tpl.heals_owner_pct || 0,
            traits: { immunities: [], enrage_triggers: [], vulnerabilities: [], phobias: [] },
            enraged: false, cower: 0, armourBreak: 0, armourBreakTurns: 0
        };
    }

    function startFight(g, foes, context) {
        const list = Array.isArray(foes) ? foes : [foes];
        g.fight = {
            foes: list, target: 0, round: 1, log: [],
            barrier: 0, playerDots: [], cooldowns: {},
            over: false, result: null, damageByType: {},
            arena: { flooded: false, radiation: false, dodgeMult: 1, enrageStacks: 0, singularity: 0, harpoonsUsed: false, telegraph: null },
            context: context || 'field'
        };
        for (const f of list) {
            if (f.intro) fightLog(g, f.intro, 'lore');
            if (f.phases) enterPhase(g, f, 0);
        }
        g.screen = 'combat';
        bus.emit('COMBAT_STARTED', { foes: list, context: context });
        sound('navigate');
        render(g);
    }

    function enterPhase(g, foe, index) {
        const ph = foe.phases[index];
        if (!ph) return;
        foe.phase = index;
        foe.passiveArmourPct = ph.passive_armor_pct ? ph.passive_armor_pct / 100 : 0;
        if (index > 0) fightLog(g, '— ' + (ph.text || 'It changes.') + ' —', 'phase');
        const mech = ph.mechanics || [];
        if (mech.indexOf('sanity_toll') >= 0 && ph.sanity_hit) {
            const bite = sanityLoss(g.p, ph.sanity_hit);
            g.p.vitals.sanity -= bite;
            fightLog(g, '−' + bite + ' sanity.', 'bad');
        }
        if (ph.on_enter === 'flood' || ph.on_phase_end_event === 'collapse_floor_fill_water') {
            g.fight.arena.flooded = true;
            g.fight.arena.dodgeMult = 0.5;
            g.fight.playerDots = g.fight.playerDots.filter(d => d.type !== 'burn');
            fightLog(g, 'the floor gives and the arena fills. Dodge is halved and every fire on you goes out.', 'phase');
        }
        if (ph.on_enter === 'radiation') {
            g.fight.arena.radiation = true;
            fightLog(g, 'the light comes up through the floor. Healing is going to be worth a lot less from here.', 'phase');
        }
        if (mech.indexOf('void_singularity') >= 0) {
            g.fight.arena.singularity = ph.singularity_turns || 6;
            fightLog(g, 'a hole opens in the middle of the floor. ' + g.fight.arena.singularity + ' turns before it has you.', 'bad');
        }
    }

    function checkPhases(g, foe) {
        if (!foe.phases) return;
        const pct = (foe.hp / foe.max_hp) * 100;
        for (let i = foe.phase + 1; i < foe.phases.length; i++) {
            if (pct <= foe.phases[i].hp_threshold_pct) enterPhase(g, foe, i);
        }
    }

    function foeArmour(foe) {
        let a = foe.armour * (1 + (foe.passiveArmourPct || 0));
        if (foe.armourBreakTurns > 0) a *= (1 - foe.armourBreak);
        if (foe.enraged) {
            const e = byId(D.nemesisTraits.enrages, 'blood_frenzy');
            if (foe.traits.enrage_triggers.indexOf('blood_frenzy') >= 0) a *= Math.max(0, 1 + e.armourPct);
        }
        return Math.max(0, a);
    }

    function applyDamageToFoe(g, foe, amount, type, label, opts) {
        const o = opts || {};
        let mult = elementMultiplier(type, foe);
        // Abyssal Attuned absorbs magic and turns it into health
        if (foe.absorbs && (type === 'abyssal')) {
            const absorbed = Math.round(amount * 0.75);
            foe.hp = Math.min(foe.max_hp, foe.hp + absorbed);
            fightLog(g, label + ' — it drinks it. +' + absorbed + ' to ' + foe.name + '.', 'bad');
            pop(g, 'foe', '+' + absorbed, 'heal');
            return 0;
        }
        if (foe.traits.vulnerabilities.indexOf('one_eyed') >= 0 && o.flank) mult *= 1.5;
        const dealt = Math.max(0, Math.round(amount * mult));
        foe.hp -= dealt;
        if (dealt > 0) foe._flash = 6;
        g.fight.damageByType[type] = (g.fight.damageByType[type] || 0) + dealt;
        pop(g, 'foe', mult === 0 ? 'immune' : dealt, mult === 0 ? 'miss' : o.crit ? 'crit' : mult >= 1.4 ? 'weak' : 'hit');
        if (mult === 0) fightLog(g, label + ' — immune. Nothing.', 'bad');
        else if (mult >= 1.4) fightLog(g, label + ' for ' + dealt + '. It is weak to that.', 'good');
        else if (mult <= 0.6) fightLog(g, label + ' for ' + dealt + '. It barely notices.', 'warn');
        else fightLog(g, label + ' for ' + dealt + '.');

        // Brittle Shell: crushing strips armour faster
        if (type === 'crush' && foe.traits.vulnerabilities.indexOf('brittle_shell') >= 0) {
            foe.armourBreak = Math.min(0.8, (foe.armourBreak || 0) + 0.25);
            foe.armourBreakTurns = 3;
            fightLog(g, 'the shell cracks further.', 'good');
        }
        // phobias
        if (type === 'burn' && foe.traits.phobias.indexOf('fear_of_ash_fire') >= 0 && foe.cower <= 0) {
            foe.cower = byId(D.nemesisTraits.phobias, 'fear_of_ash_fire').cowerTurns;
            fightLog(g, foe.name + ' has burned before. It will not stand for it again.', 'good');
        }
        // enrage triggers
        if (!foe.enraged && foe.traits.enrage_triggers.indexOf('blood_frenzy') >= 0
            && foe.hp / foe.max_hp <= byId(D.nemesisTraits.enrages, 'blood_frenzy').threshold) {
            foe.enraged = true;
            fightLog(g, foe.name + ' goes into a blood frenzy. It has stopped defending.', 'bad');
        }
        if (!foe.enraged && o.steam && foe.traits.enrage_triggers.indexOf('hate_of_steam') >= 0) {
            foe.enraged = true;
            fightLog(g, 'the steam lands, and ' + foe.name + ' loses whatever it had instead of a temper.', 'bad');
        }
        checkPhases(g, foe);
        return dealt;
    }

    function weaponOf(p) {
        const w = p.equipment.main_hand;
        if (!w) return { base: 12, type: 'physical', piercing: false, name: 'bare hands', steam: false };
        return {
            base: itemStat(w, 'damage') + itemStat(w, 'flatDamage') + itemStat(p.equipment.off_hand, 'damage'),
            type: w.damage_type || 'physical',
            piercing: !!w.piercing,
            name: w.name,
            steam: (w.recipe_id || '').indexOf('steam') >= 0 || itemStat(w, 'mightAbilityPct') > 0
        };
    }
    function statBonusFor(p, type) {
        if (type === 'abyssal') return p.attributes.attunement * per('attunement').spellDamagePct + curseEffect(p, 'abyssalDamagePct');
        if (type === 'burn') return p.attributes.might * per('might').physicalDamagePct
            + (p.faction === 'inquisitors' ? D.factions.inquisitors.bonus.burnDamagePct : 0)
            + gearStat(p, 'burnDamagePct');
        return p.attributes.might * per('might').physicalDamagePct + curseEffect(p, 'physicalDamagePct');
    }

    const STRIKE_STAMINA = 8;

    function livingFoes(g) { return g.fight.foes.filter(f => f.hp > 0); }
    function currentTarget(g) {
        const alive = livingFoes(g);
        if (!alive.length) return null;
        const t = g.fight.foes[g.fight.target];
        return (t && t.hp > 0) ? t : alive[0];
    }

    function canUseSkill(g, nodeId) {
        const p = g.p, node = skillNode(nodeId);
        if (!node || node.type !== 'active') return { ok: false, why: 'not an active skill' };
        if (rankOf(p, nodeId) < 1) return { ok: false, why: 'not learned' };
        if (!tierUnlocked(p, node.tier)) return { ok: false, why: 'tier ' + node.tier + ' unlocks at level ' + D.tierLevel[node.tier] };
        if ((g.fight.cooldowns[nodeId] || 0) > 0) return { ok: false, why: g.fight.cooldowns[nodeId] + ' turns of cooldown left' };
        const c = node.cost || {};
        if ((c.stamina || 0) > p.vitals.stamina) return { ok: false, why: 'needs ' + c.stamina + ' stamina' };
        if ((c.marrow || 0) > p.vitals.marrow_mana) return { ok: false, why: 'needs ' + c.marrow + ' marrow' };
        if ((c.sanity || 0) > p.vitals.sanity) return { ok: false, why: 'needs ' + c.sanity + ' sanity' };
        return { ok: true, node: node };
    }

    function payCost(p, node) {
        const c = node.cost || {};
        p.vitals.stamina -= (c.stamina || 0);
        p.vitals.marrow_mana -= (c.marrow || 0);
        p.vitals.sanity -= (c.sanity || 0);
    }

    function playerStrike(g, opts) {
        const o = opts || {}, p = g.p, rng = g.rng, f = g.fight;
        const foe = o.foe || currentTarget(g);
        if (!foe) return;
        const w = o.weapon || weaponOf(p);
        const type = o.damageType || w.type;

        const swing = resolveSwing(rng, hitRating(p), foe.dodge * f.arena.dodgeMult);
        if (swing.outcome === 'miss') { fightLog(g, (o.label || w.name) + ' goes through water.', 'warn'); pop(g, 'foe', 'miss', 'miss'); return; }

        const r = computeDamage(rng, {
            base: w.base,
            statBonus: statBonusFor(p, type),
            abilityMultiplier: o.abilityMultiplier || 1,
            targetArmour: foeArmour(foe),
            piercing: o.piercing || w.piercing,
            elementMultiplier: 1
        });
        let dmg = r.net;
        let label = o.label || (w.name + ' hits');
        let crit = false;

        if (swing.outcome === 'glancing') {
            dmg *= GLANCING_MULTIPLIER;
            label = (o.label || w.name) + ' catches it a glancing blow';
        } else if (o.alwaysCrit || chance(rng, critChance(p))) {
            dmg *= critMultiplier(p);
            crit = true;
            label = (o.label || w.name) + ' lands clean —';
        }
        if (o.execute && foe.hp / foe.max_hp <= o.execute.belowHpPct) {
            dmg *= o.execute.multiplier;
            label = (o.label || w.name) + ' finds the thing under the ribs —';
        }

        const dealt = applyDamageToFoe(g, foe, dmg, type, label, { steam: w.steam || o.steam, flank: o.flank, crit: crit });

        // marrow leech
        const leech = gearStat(p, 'marrowLeechPct');
        if (leech > 0 && dealt > 0) {
            const gain = Math.max(1, Math.round(dealt * leech));
            p.vitals.marrow_mana = Math.min(p.vitals.max_marrow_mana, p.vitals.marrow_mana + gain);
        }
        // bleed rider from a Serrated prefix or a Crimson Marrow rune
        const bleed = gearStat(p, 'bleedOnHit');
        if (bleed > 0 && dealt > 0 && elementMultiplier('bleed', foe) > 0) {
            addFoeDot(g, foe, { id: 'bleed', name: 'bleeding', type: 'bleed', perTurn: bleed, turns: 3 });
        }
        // a Sun Shard is what a phobia is waiting for
        const blind = gearStat(p, 'sunBlindChance');
        if (blind > 0 && dealt > 0 && chance(rng, blind)) triggerFlarePhobia(g, foe, 'the shard flares');
        return dealt;
    }

    function addFoeDot(g, foe, dot) {
        foe.dots = foe.dots || [];
        const existing = foe.dots.find(d => d.id === dot.id);
        if (existing) { existing.turns = Math.max(existing.turns, dot.turns); existing.perTurn = Math.max(existing.perTurn, dot.perTurn); }
        else foe.dots.push(Object.assign({}, dot));
    }
    function triggerFlarePhobia(g, foe, why) {
        if (foe.traits.phobias.indexOf('fear_of_sun_flares') < 0) return false;
        const t = byId(D.nemesisTraits.phobias, 'fear_of_sun_flares');
        foe.cower = Math.max(foe.cower, t.cowerTurns);
        fightLog(g, why + ' and ' + foe.name + ' will not look at it. ' + t.cowerTurns + ' turns cowering.', 'good');
        return true;
    }

    function playerAction(g, action, arg) {
        const f = g.fight;
        if (!f || f.over) return;
        const p = g.p, rng = g.rng;
        f.guarding = false;

        // at zero sanity the Tide is choosing some of your turns for you
        if (p.vitals.sanity <= 0 && chance(rng, PANIC_SKIP_CHANCE)) {
            fightLog(g, 'you lose the turn to something that is not in the room.', 'bad');
            return foeTurn(g);
        }

        if (action === 'flee') {
            const odds = clamp(0.35 + dodgeRating(p) * 2, 0.15, 0.85);
            if (chance(rng, odds)) {
                f.over = true; f.result = 'fled'; p.stats.fled++;
                for (const foe of f.foes) {
                    if (!foe.nemesis_id) continue;
                    const n = lordById(g.roster, foe.nemesis_id);
                    if (n) { lordSawYouRun(g, n); fightLog(g, '"' + n.dialogue_set.on_flee + '"', 'cry'); }
                }
                fightLog(g, 'you cut the line and go.', 'warn');
                return render(g);
            }
            fightLog(g, 'you turn to run and it is already in front of you.', 'bad');
            return foeTurn(g);
        }

        if (action === 'guard') {
            f.guarding = true;
            p.vitals.stamina = Math.min(p.vitals.max_stamina, p.vitals.stamina + 22);
            fightLog(g, 'you set your feet behind the guard.');
            return foeTurn(g);
        }

        if (action === 'target') { f.target = Number(arg) || 0; return render(g); }

        if (action === 'harpoon') {
            const foe = currentTarget(g);
            if (!foe || f.arena.harpoonsUsed) return;
            f.arena.harpoonsUsed = true;
            foe.armourBreak = 1.0;
            foe.armourBreakTurns = 2;
            fightLog(g, 'you haul the corner lever and the platform harpoons pin it. No armour for two turns.', 'good');
            return foeTurn(g);
        }

        if (action === 'flare') {
            if ((p.materials.flare || 0) <= 0) { fightLog(g, 'no flares left.', 'warn'); return; }
            p.materials.flare--;
            let any = false;
            for (const foe of livingFoes(g)) if (triggerFlarePhobia(g, foe, 'the flare goes up')) any = true;
            if (!any) fightLog(g, 'the flare goes up. Nothing here is afraid of the light.', 'warn');
            return foeTurn(g);
        }

        if (action === 'strike') {
            if (p.vitals.stamina < STRIKE_STAMINA) { fightLog(g, 'nothing left in your arms.', 'warn'); return foeTurn(g); }
            p.vitals.stamina -= STRIKE_STAMINA;
            playerStrike(g);
            return afterPlayer(g);
        }

        if (action === 'skill') {
            const check = canUseSkill(g, arg);
            if (!check.ok) { fightLog(g, check.why + '.', 'warn'); return; }
            const node = check.node;
            payCost(p, node);
            f.cooldowns[node.id] = node.cooldown || 0;
            runSkill(g, node);
            return afterPlayer(g);
        }
    }

    function runSkill(g, node) {
        const p = g.p, rng = g.rng, f = g.fight;
        const value = skillValue(p, node.id);
        const targets = node.target === 'all_enemies' ? livingFoes(g) : [currentTarget(g)].filter(Boolean);

        if (node.scaling) {
            for (const foe of targets) {
                playerStrike(g, {
                    foe: foe,
                    abilityMultiplier: value,
                    piercing: node.scaling.piercing,
                    damageType: node.scaling.damageType || undefined,
                    alwaysCrit: node.scaling.alwaysCrit,
                    execute: node.execute,
                    label: node.name,
                    steam: node.id === 'steam_vent_slam'
                });
                if (node.debuff && foe.hp > 0) {
                    foe.armourBreak = Math.max(foe.armourBreak || 0, node.debuff.armourReductionPct);
                    foe.armourBreakTurns = node.debuff.durationTurns;
                    fightLog(g, node.debuff.name + ' on ' + foe.name + '.', 'good');
                }
                if (node.stun && foe.hp > 0) { foe.cower = Math.max(foe.cower, node.stun); fightLog(g, foe.name + ' is stunned.', 'good'); }
                if (node.dot && foe.hp > 0) {
                    const perTurn = node.dot.statPct
                        ? Math.round(p.attributes[node.dot.stat] * node.dot.statPct * 4)
                        : value;
                    addFoeDot(g, foe, { id: node.dot.id, name: node.dot.name, type: node.dot.type, perTurn: perTurn, turns: node.dot.durationTurns });
                    fightLog(g, node.dot.name + ': ' + perTurn + ' a turn for ' + node.dot.durationTurns + '.', 'good');
                }
            }
            return;
        }

        if (node.dot) {                                  // Burn Oil and friends
            for (const foe of targets) {
                addFoeDot(g, foe, { id: node.dot.id, name: node.dot.name, type: node.dot.type, perTurn: value, turns: node.dot.durationTurns });
                fightLog(g, node.dot.name + ' across ' + foe.name + ': ' + value + ' a turn for ' + node.dot.durationTurns + '.', 'good');
            }
            return;
        }
        if (node.stunChance) {
            for (const foe of targets) {
                if (chance(rng, value)) { foe.cower = Math.max(foe.cower, 1); fightLog(g, 'the line goes taut and ' + foe.name + ' comes off its feet.', 'good'); }
                else fightLog(g, 'the barb skips off ' + foe.name + '.', 'warn');
            }
            return;
        }
        if (node.barrier) {
            const shield = Math.round(armourOf(p) * value);
            f.barrier = shield;
            f.barrierDetonates = !!node.barrier.detonates;
            fightLog(g, 'a marrow barrier worth ' + shield + ' closes over you.', 'good');
            return;
        }
        if (node.heal) {
            const healed = Math.round(p.vitals.max_hp * value * (f.arena.radiation ? 0.4 : 1));
            p.vitals.hp = Math.min(p.vitals.max_hp, p.vitals.hp + healed);
            if (node.regen) f.playerDots.push({ id: node.id, name: node.name, type: 'regen', perTurn: -node.regen.marrowPerTurn, turns: node.regen.turns, marrow: true });
            fightLog(g, node.name + ': +' + healed + ' health.', 'good');
            pop(g, 'me', '+' + healed, 'heal');
            return;
        }
        fightLog(g, node.name + '.', 'good');
    }

    function afterPlayer(g) {
        if (!livingFoes(g).length) return winFight(g);
        return foeTurn(g);
    }

    function damagePlayer(g, amount, type, source) {
        const p = g.p, f = g.fight;
        let dmg = Math.max(0, amount);
        if (f.guarding) {
            const blocked = blockValue(p) * (1 + passive(p, 'blockPct'));
            dmg = Math.max(dmg * 0.25, dmg - blocked);
        }
        if (f.barrier > 0) {
            const absorbed = Math.min(f.barrier, dmg);
            f.barrier -= absorbed;
            dmg -= absorbed;
            if (f.barrier <= 0 && f.barrierDetonates) {
                f.barrierDetonates = false;
                for (const foe of livingFoes(g)) applyDamageToFoe(g, foe, absorbed, 'physical', 'the barrier goes and takes the room with it');
                fightLog(g, 'the barrier breaks and detonates.', 'good');
            }
        }
        dmg = Math.round(dmg);
        if (dmg > 0) {
            p.vitals.hp -= dmg;
            f.playerFlash = 6;
            pop(g, 'me', '-' + dmg, 'hurt');
            f.lastDamageType = type;
            f.lastAttacker = source;
            fightLog(g, (source ? source + ' hits you' : 'you take') + ' for ' + dmg + '.', 'bad');
        } else {
            fightLog(g, 'the blow does not get through.', 'good');
            pop(g, 'me', 'blocked', 'miss');
        }
        return dmg;
    }

    function foeTurn(g) {
        const f = g.fight, p = g.p, rng = g.rng;

        for (const foe of livingFoes(g)) {
            if (foe.cower > 0) { foe.cower--; fightLog(g, foe.name + ' loses the turn.', 'good'); continue; }

            const phase = foe.phases ? foe.phases[foe.phase] : null;
            const mech = (phase && phase.mechanics) || [];

            // a telegraphed sweep is marked one turn ahead and lands the next
            if (f.arena.telegraph && f.arena.telegraph.foe === foe.id) {
                const dmg = f.arena.telegraph.damage;
                f.arena.telegraph = null;
                fightLog(g, 'the sweep comes down the marked line.', 'bad');
                damagePlayer(g, dmg * (1 - armourMitigation(armourOf(p))), 'crush', foe.name);
                continue;
            }
            if (mech.indexOf('telegraphed_tail_sweep') >= 0 && !f.arena.telegraph && chance(rng, 0.35)) {
                f.arena.telegraph = { foe: foe.id, damage: phase.tail_sweep_damage || Math.round(foe.damage * 1.8) };
                fightLog(g, foe.name + ' marks a line across the deck in red. Next turn, that line.', 'warn');
                continue;
            }

            let dmgMult = 1;
            if (foe.enraged) dmgMult += byId(D.nemesisTraits.enrages, 'blood_frenzy').damagePct;
            if (mech.indexOf('hard_enrage') >= 0) {
                f.arena.enrageStacks += (phase.damage_scaling_per_turn_pct || 0.15);
                dmgMult += f.arena.enrageStacks;
            }

            const swing = resolveSwing(rng, foe.hit, dodgeRating(p) * f.arena.dodgeMult);
            if (swing.outcome === 'miss') {
                fightLog(g, foe.name + ' comes at you and misses.', 'good');
                pop(g, 'me', 'miss', 'miss');
            } else {
                const r = computeDamage(rng, {
                    base: foe.damage * dmgMult,
                    statBonus: foe.level * 0.01,
                    targetArmour: armourOf(p),
                    elementMultiplier: 1
                });
                let dmg = r.net;
                if (swing.outcome === 'glancing') { dmg *= GLANCING_MULTIPLIER; fightLog(g, foe.name + ' catches you a glancing blow.', 'warn'); }
                damagePlayer(g, dmg, foe.damageType, foe.name);
                if (foe.damageType === 'bleed') f.playerDots.push({ id: 'foe_bleed', name: 'a deep cut', type: 'bleed', perTurn: Math.max(4, Math.round(dmg * 0.22)), turns: 3 });
            }

            if (mech.indexOf('abyssal_bile_aoe') >= 0 && !f.playerDots.some(d => d.id === 'abyssal_bile')) {
                f.playerDots.push({ id: 'abyssal_bile', name: 'abyssal bile', type: 'rot', perTurn: phase.bile_damage_per_turn || 30, turns: phase.bile_turns || 3 });
                fightLog(g, 'it sprays the whole floor with something that is still eating the plate.', 'bad');
            }
            if (mech.indexOf('spawn_leeches') >= 0 && phase.adds_spawn_rate_turns && f.round % phase.adds_spawn_rate_turns === 0) {
                const tpl = foeById(phase.add_id);
                if (tpl && livingFoes(g).length < 4) {
                    const add = foeFromTemplate(tpl, 1);
                    add.owner = foe.id;
                    f.foes.push(add);
                    fightLog(g, 'it sheds a ' + add.name + '.', 'bad');
                }
            }
            if (mech.indexOf('sanity_toll') >= 0 || (phase && phase.sanity_drain_per_action)) {
                const bite = sanityLoss(p, phase.sanity_drain_per_action || 4);
                if (bite > 0) { p.vitals.sanity -= bite; fightLog(g, '−' + bite + ' sanity.', 'bad'); }
            }
            if (foe.heals_owner_pct && foe.owner) {
                const owner = f.foes.find(x => x.id === foe.owner && x.hp > 0);
                if (owner) {
                    const healed = Math.round(owner.max_hp * foe.heals_owner_pct);
                    owner.hp = Math.min(owner.max_hp, owner.hp + healed);
                    fightLog(g, foe.name + ' puts ' + healed + ' back into ' + owner.name + '.', 'bad');
                }
            }
            if (foe.sanity) {
                const bite = sanityLoss(p, foe.sanity);
                if (bite > 0) { p.vitals.sanity -= bite; fightLog(g, '−' + bite + ' sanity.', 'bad'); }
            }
        }
        return endRound(g);
    }

    function endRound(g) {
        const f = g.fight, p = g.p;

        for (const foe of livingFoes(g)) {
            for (const d of (foe.dots || []).slice()) {
                if (d.turns <= 0) continue;
                d.turns--;
                applyDamageToFoe(g, foe, d.perTurn, d.type, foe.name + ' is still taking ' + d.name + ' —');
            }
            if (foe.dots) foe.dots = foe.dots.filter(d => d.turns > 0);
            if (foe.armourBreakTurns > 0) { foe.armourBreakTurns--; if (foe.armourBreakTurns === 0) foe.armourBreak = 0; }
        }
        for (const d of f.playerDots.slice()) {
            d.turns--;
            if (d.marrow) {
                p.vitals.marrow_mana = Math.min(p.vitals.max_marrow_mana, p.vitals.marrow_mana - d.perTurn);
            } else {
                p.vitals.hp -= d.perTurn;
                fightLog(g, d.name + ': −' + d.perTurn + '.', 'bad');
            }
        }
        f.playerDots = f.playerDots.filter(d => d.turns > 0);

        // cursed gear takes its cut every turn regardless of what happened
        const curseSanity = curseEffect(p, 'sanityPerTurn');
        if (curseSanity) { p.vitals.sanity -= curseSanity; fightLog(g, 'the seals leak. −' + curseSanity + ' sanity.', 'bad'); }

        if (f.arena.singularity > 0) {
            f.arena.singularity--;
            if (f.arena.singularity <= 0) {
                fightLog(g, 'the hole in the floor finishes taking the room, and you with it.', 'bad');
                p.vitals.hp = 0;
            } else {
                fightLog(g, f.arena.singularity + ' turns before the singularity has you.', 'warn');
            }
        }

        for (const id in f.cooldowns) if (f.cooldowns[id] > 0) f.cooldowns[id]--;
        p.vitals.stamina = Math.min(p.vitals.max_stamina, p.vitals.stamina + 14 + Math.round(p.attributes.fortitude * 0.4));
        p.vitals.marrow_mana = Math.min(p.vitals.max_marrow_mana, p.vitals.marrow_mana + Math.round(p.attributes.attunement * 0.5));
        f.round++;

        if (!livingFoes(g).length) return winFight(g);
        if (p.vitals.hp <= 0) return loseFight(g);
        if (p.vitals.sanity <= 0 && !f.panicAnnounced) {
            f.panicAnnounced = true;
            fightLog(g, 'your sanity is gone. From here you will lose turns, and some of them will land on the wrong thing.', 'bad');
        }
        render(g);
    }

    function topDamageType(f) {
        let best = 'physical', bestV = -1;
        for (const k in f.damageByType) if (f.damageByType[k] > bestV) { bestV = f.damageByType[k]; best = k; }
        return best;
    }

    function winFight(g) {
        const f = g.fight, p = g.p;
        f.over = true; f.result = 'won';

        // the Choir takes you with it if you finish it too far gone
        for (const foe of f.foes) {
            const phase = foe.phases ? foe.phases[foe.phase] : null;
            if (phase && (phase.mechanics || []).indexOf('deadmans_chorus') >= 0 && p.vitals.sanity < phase.deadmans_below_sanity) {
                fightLog(g, 'it dies mid-note, and takes the note with it, and you were singing.', 'bad');
                p.vitals.sanity = 0;
                p.vitals.hp = 0;
                return loseFight(g);
            }
        }

        const lootMult = 1 + passive(p, 'lootPct') + p.attributes.perception * 0.004;
        let xp = 0, coin = 0;
        for (const foe of f.foes) {
            xp += foe.xp || 0;
            coin += Math.round((foe.coin || 0) * lootMult);
            for (const m in (foe.drops || {})) {
                const range = foe.drops[m];
                const n = ri(g.rng, range[0], range[1]);
                if (n > 0) { p.materials[m] = (p.materials[m] || 0) + n; fightLog(g, 'salvaged ' + n + ' × ' + ((materialById(m) || {}).name || m) + '.'); }
            }
            if (foe.codex) unlockCodex(g, foe.codex);
            if (foe.boss) {
                p.world_state.story_flags['boss_' + foe.id] = true;
                // Act II turns on this: the Choir is holding the beacon core
                if (foe.id === 'boss_reef_choir') {
                    p.quest_items.item_marrow_core_t3 = (p.quest_items.item_marrow_core_t3 || 0) + 1;
                    fightLog(g, 'in the middle of the coral throat, still lit: the Marrow Core.', 'good');
                    unlockCodex(g, 'cdx_the_heart');
                }
            }
            if (foe.nemesis_id) {
                const n = lordById(g.roster, foe.nemesis_id);
                if (n) lordDefeated(g, n, topDamageType(f));
            }
        }
        p.stats.kills += f.foes.length;
        p.coin += coin;
        gainXp(g, xp);
        fightLog(g, 'clear. +' + xp + ' xp, +' + coin + ' coin.', 'good');
        if (f.foes.some(x => x.boss)) achieve('echoes-boss');
        f.reward = { xp: xp, coin: coin };
        sfx(g, 'win');
        bus.emit('COMBAT_WON', { xp: xp, coin: coin });
        render(g);
    }

    function loseFight(g) {
        const f = g.fight, p = g.p;
        f.over = true; f.result = 'lost';
        p.stats.deaths++;
        const deathType = p.vitals.sanity <= 0 ? 'sanity' : (f.lastDamageType || 'physical');

        const killer = f.foes.find(x => x.hp > 0) || f.foes[0];
        if (killer) promoteOnKill(g, killer, deathType === 'sanity' ? 'physical' : deathType);
        if (killer && killer.nemesis_id) {
            const n = lordById(g.roster, killer.nemesis_id);
            if (n) fightLog(g, '"' + n.dialogue_set.on_kill_player + '"', 'cry');
        }

        const lost = Math.round(p.coin * 0.25);
        p.coin -= lost;
        p.vitals.hp = Math.max(1, Math.round(p.vitals.max_hp * 0.4));
        p.vitals.stamina = p.vitals.max_stamina;
        p.vitals.sanity = Math.max(10, p.vitals.sanity);
        g.dungeon = null;
        surface(g);
        g.screen = 'combat';
        fightLog(g, 'you wake on the nearest Rest Rig, ' + lost + ' coin lighter.', 'bad');
        f.lostCoin = lost;
        sfx(g, 'lose');
        log(g, 'you died in ' + realmById(p.realm).name + '. It cost you ' + lost + ' coin, and the killer got a promotion out of it.', 'bad');
        advanceDay(g, 1);
        render(g);
    }

    function endFight(g) {
        const f = g.fight;
        if (!f) return;
        if (f.result !== 'lost') {
            for (const foe of f.foes) {
                if (!foe.nemesis_id || foe.hp <= 0) continue;
                const n = lordById(g.roster, foe.nemesis_id);
                if (n) {
                    const gained = lordSurvived(g, n, f.damageByType);
                    if (gained) log(g, lordDisplayName(n) + ' walked away with ' + gained.name + '.', 'warn');
                }
            }
        }
        const lost = f.result === 'lost';
        g.fight = null;
        g.screen = 'world';
        save(g);
        render(g);
    }

    // ---------- levelling ----------
    function gainXp(g, amount) {
        const p = g.p;
        if (p.level >= MAX_LEVEL) return;
        p.experience.current += Math.max(0, Math.round(amount));
        while (p.level < MAX_LEVEL && p.experience.current >= xpToNext(p.level)) {
            p.experience.current -= xpToNext(p.level);
            p.level++;
            p.attributes.unallocated_points += ATTR_PER_LEVEL;
            p.skill_points += SKILL_PER_LEVEL;
            clampVitals(p);
            p.vitals.hp = p.vitals.max_hp;
            p.vitals.stamina = p.vitals.max_stamina;
            p.vitals.marrow_mana = p.vitals.max_marrow_mana;
            log(g, 'level ' + p.level + '. ' + ATTR_PER_LEVEL + ' attribute points, 1 skill point.', 'good');
            if (LEVEL_UNLOCKS[p.level]) log(g, 'unlocked: ' + LEVEL_UNLOCKS[p.level] + '.', 'good');
            bus.emit('LEVEL_UP', p.level);
            if (p.level >= 10) achieve('echoes-ten');
        }
        p.experience.next_level = xpToNext(p.level);
    }

    function gainLifeSkill(g, skill, amount) {
        const s = g.p.life_skills[skill];
        if (!s) return;
        s.xp += Math.round(amount);
        while (s.xp >= s.level * 120) { s.xp -= s.level * 120; s.level++; log(g, skill + ' is now level ' + s.level + '.', 'good'); }
    }

    // ---------- the clock ----------
    function advanceDay(g, days) {
        const w = g.p.world_state;
        for (let i = 0; i < (days || 1); i++) {
            w.current_day++;
            w.time_of_day = w.time_of_day === 'calm_day' ? 'black_tide' : 'calm_day';
        }
        bus.emit('DAY_PASSED', w.current_day);
    }
    const isBlackTide = p => p.world_state.time_of_day === 'black_tide';

    // ---------- environmental hazards ----------
    function applyHazard(g, turns) {
        const p = g.p, realm = realmById(p.realm);
        if (!realm || !realm.hazard) return;
        const h = realm.hazard;
        const countered = SLOTS.some(s => p.equipment[s] && p.equipment[s].counters === h.id)
            || (h.counter === 'purified_oil' && (p.materials.purified_oil || 0) > 0);
        if (countered) {
            if (h.counter === 'purified_oil' && chance(g.rng, 0.5)) p.materials.purified_oil--;
            return;
        }
        const resist = 1 - hazardResist(p);
        const n = turns || 1;
        if (h.hpPctPerTurn) {
            const bite = Math.round(p.vitals.max_hp * h.hpPctPerTurn * n * resist);
            if (bite > 0) { p.vitals.hp -= bite; log(g, h.name + ': −' + bite + ' health. You need ' + h.counterName + '.', 'bad'); }
        }
        if (h.sanityPerInterval) {
            const bite = sanityLoss(p, h.sanityPerInterval * Math.max(1, Math.floor(n / (h.intervalTurns || 3))));
            if (bite > 0) { p.vitals.sanity -= bite; log(g, h.name + ': −' + bite + ' sanity.', 'bad'); }
        }
        if (h.burnPerTurn) {
            const bite = Math.round(h.burnPerTurn * n * resist);
            p.vitals.hp -= bite;
            log(g, h.name + ': −' + bite + ' health from the light.', 'bad');
        }
        if (h.armourDecayPerTurn) {
            for (const slot of SLOTS) {
                const it = p.equipment[slot];
                if (!it || !it.durability) continue;
                it.durability.current = Math.max(0, it.durability.current - Math.ceil(n * 1));
            }
        }
        if (p.vitals.hp <= 0) { p.vitals.hp = 1; log(g, 'you surface with blood in both ears.', 'bad'); g.dungeon = null; surface(g); }
    }

    // ---------- the dungeon graph (GDD Module 5) ----------
    const NODE_WEIGHTS = { combat: 40, elite: 15, salvage: 15, mystery: 15, rest: 10 };
    const LORD_REACH = 3;                    // how far above you a lord may be

    // how far down a voyage a floor is, as a fraction of the whole descent
    function voyageRamp(floor, floors) {
        return floors <= 1 ? 0 : ((floor - 1) / (floors - 1)) * VOYAGE_RAMP;
    }
    // a flat 35% chance of a second creature from room one was what actually
    // killed new divers; it ramps with the voyage now and still tops out there
    const PAIR_FLOOR = 0.10, PAIR_CEILING = 0.35;
    function pairChance(floor, floors) {
        const t = floors <= 1 ? 0 : (floor - 1) / (floors - 1);
        return PAIR_FLOOR + (PAIR_CEILING - PAIR_FLOOR) * t;
    }

    function generateDungeon(g, realmId) {
        const rng = g.rng, realm = realmById(realmId);
        const floors = 3 + realm.layer;
        const nodes = [];
        let prevFloor = [];
        let seq = 0;
        for (let floor = 1; floor <= floors; floor++) {
            const isLast = floor === floors;
            const width = (isLast || floor === 1) ? 1 : ri(rng, 2, 3);
            const thisFloor = [];
            for (let i = 0; i < width; i++) {
                const id = 'node_' + (++seq).toString().padStart(2, '0');
                const type = isLast ? 'boss' : weighted(rng, Object.keys(NODE_WEIGHTS), t => {
                    let w = NODE_WEIGHTS[t];
                    // a Drowned Lord in room one is a death sentence you did
                    // not agree to; they wait until you are properly inside
                    if (t === 'elite') w = floor <= 1 ? 0 : w + floor * 4;
                    if (t === 'rest') w -= floor * 2;
                    if (t === 'combat' && isBlackTide(g.p)) w += 12;
                    return w;
                });
                const node = {
                    node_id: id, type: type, floor: floor, connections: [],
                    cleared: false, text: pick(rng, D.nodeText[type] || D.nodeText.combat),
                    stat_multiplier: Math.round((1 + voyageRamp(floor, floors)) * 100) / 100
                };
                if (type === 'mystery') node.event_id = pick(rng, D.mysteryEvents).id;
                if (type === 'salvage') node.loot_tier = realm.layer;
                if (type === 'boss') node.boss_id = (D.bosses.find(b => b.realm === realmId && !b.add) || D.bosses[0]).id;
                nodes.push(node);
                thisFloor.push(node);
            }
            // every node on the previous floor connects forward to at least one
            for (const prev of prevFloor) {
                const links = ri(rng, 1, Math.min(2, thisFloor.length));
                const shuffled = thisFloor.slice().sort(() => rng() - 0.5);
                for (let i = 0; i < links; i++) prev.connections.push(shuffled[i].node_id);
            }
            // and every node on this floor is reachable from something
            for (const here of thisFloor) {
                if (!prevFloor.length) continue;
                if (!prevFloor.some(pv => pv.connections.indexOf(here.node_id) >= 0)) {
                    pick(rng, prevFloor).connections.push(here.node_id);
                }
            }
            prevFloor = thisFloor;
        }
        return {
            dungeon_id: 'dng_' + realmId + '_' + (g.dungeonSeq++),
            realm: realmId,
            depth_level: realm.layer,
            environmental_hazard: realm.hazard,
            floors: floors,
            current_floor: 1,
            view_floor: 1,
            current_node: nodes[0].node_id,
            entered: [nodes[0].node_id],
            nodes: nodes
        };
    }
    const dungeonNode = (d, id) => d.nodes.find(n => n.node_id === id);
    function availableNodes(d) {
        const here = dungeonNode(d, d.current_node);
        if (!here || !here.cleared) return [];
        return here.connections.map(id => dungeonNode(d, id)).filter(Boolean);
    }

    function pickFoeTemplate(g, realmId, floor) {
        const pool = D.bestiary.filter(b => b.realm === realmId);
        if (!pool.length) return D.bestiary[0];
        // a realm's roster spans six levels; draw near the player's own so a
        // level-2 diver does not meet the top of the table on floor one
        const target = g.p.level + floor * 0.6;
        return weighted(g.rng, pool, b => {
            const d = b.level - target;
            return d > 0 ? Math.pow(0.45, d) : Math.pow(0.78, -d);
        });
    }

    function startVoyage(g) {
        const p = g.p;
        g.dungeon = generateDungeon(g, p.realm);
        advanceDay(g, 1);
        log(g, 'you take a boat out into ' + realmById(p.realm).name + '. ' + (isBlackTide(p) ? 'Black tide.' : 'Calm water, for now.'));
        enterWorld(g, DUNGEON_MAP);
        const ambusher = rollAmbush(g, p.realm);
        if (ambusher) {
            log(g, ambusher.dialogue_set.intro_encounter, 'bad');
            const guards = RANK_BY_TIER(ambusher.tier).guards;
            const party = [lordToFoe(ambusher)];
            const n = ri(g.rng, guards[0], guards[1]);
            for (let i = 0; i < Math.min(2, n); i++) party.push(foeFromTemplate(pickFoeTemplate(g, p.realm, 1), 1));
            return startFight(g, party, 'ambush');
        }
        render(g);
    }

    // down the stairs in the room you just cleared
    function descendFloor(g) {
        const d = g.dungeon;
        if (!d) return;
        const here = dungeonNode(d, d.current_node);
        if (!here || !here.cleared) return;
        if (dungeonFloor(d) >= d.floors) return leaveDungeon(g);
        d.view_floor = dungeonFloor(d) + 1;
        invalidateDungeonMap(g);
        applyHazard(g, 1);
        if (!g.dungeon) return render(g);
        log(g, 'you go down. floor ' + d.view_floor + ' of ' + d.floors + '.');
        sound('navigate');
        enterWorld(g, DUNGEON_MAP);
        save(g);
        render(g);
    }

    function enterNode(g, nodeId) {
        const d = g.dungeon, p = g.p;
        if (!d) return;
        const node = dungeonNode(d, nodeId);
        if (!node || node.cleared) return;
        const here = dungeonNode(d, d.current_node);
        if (here && here.cleared && here.connections.indexOf(nodeId) < 0) return;
        d.current_node = nodeId;
        d.current_floor = node.floor;
        d.view_floor = node.floor;
        if (d.entered.indexOf(nodeId) < 0) d.entered.push(nodeId);
        node.cleared = true;
        invalidateDungeonMap(g);
        applyHazard(g, 1);
        if (!g.dungeon) return render(g);

        const realm = realmById(d.realm);
        const m = node.stat_multiplier;

        if (node.type === 'combat') {
            const party = [foeFromTemplate(pickFoeTemplate(g, d.realm, node.floor), m)];
            // things come in pairs the deeper you are, not from the first room
            if (chance(g.rng, pairChance(node.floor, d.floors))) {
                party.push(foeFromTemplate(pickFoeTemplate(g, d.realm, node.floor), m * 0.9));
            }
            return startFight(g, party, 'dungeon');
        }
        if (node.type === 'elite') {
            // the lord with the biggest score to settle, out of the ones who
            // are actually a fight rather than an execution
            const reach = lordsIn(g, d.realm).filter(n => n.level <= p.level + LORD_REACH);
            if (reach.length) {
                const n = reach.sort((a, b) => b.grudge - a.grudge)[0];
                n.current_zone = d.realm;
                return startFight(g, [lordToFoe(n)], 'dungeon');
            }
            return startFight(g, [foeFromTemplate(pickFoeTemplate(g, d.realm, node.floor + 3), m * 1.25)], 'dungeon');
        }
        if (node.type === 'boss') {
            const boss = foeById(node.boss_id);
            return startFight(g, [foeFromTemplate(boss, 1)], 'boss');
        }
        if (node.type === 'salvage') {
            const mats = D.materials.filter(x => x.tier <= realm.layer + 1 && !x.reagent);
            const mat = pick(g.rng, mats);
            const n = ri(g.rng, 2, 4 + realm.layer);
            p.materials[mat.id] = (p.materials[mat.id] || 0) + n;
            const coin = ri(g.rng, 30, 70) * realm.layer;
            p.coin += coin;
            log(g, node.text + ' ' + n + ' × ' + mat.name + ', ' + coin + ' coin.', 'good');
            if (chance(g.rng, 0.25 + realm.layer * 0.05)) {
                const rune = pick(g.rng, D.runes);
                p.runes.push(rune.id);
                log(g, 'and a rune, cold in the hand: ' + rune.name + '.', 'good');
            }
            if (chance(g.rng, 0.30)) {
                const recipe = pick(g.rng, D.recipes.filter(r => r.tier <= realm.layer + 1));
                const item = makeItem(g, recipe, { rarityBias: realm.layer * 0.35 });
                p.inventory.push(item);
                log(g, 'and something worth carrying: ' + item.name + ' (' + item.rarity_name + ').', 'good');
            }
            sound('ding');
        } else if (node.type === 'rest') {
            const healed = Math.round(p.vitals.max_hp * 0.35);
            p.vitals.hp = Math.min(p.vitals.max_hp, p.vitals.hp + healed);
            p.vitals.stamina = p.vitals.max_stamina;
            p.vitals.marrow_mana = p.vitals.max_marrow_mana;
            p.vitals.sanity = Math.min(p.vitals.max_sanity, p.vitals.sanity + 12);
            for (const slot of SLOTS) {
                const it = p.equipment[slot];
                if (it && it.durability) it.durability.current = Math.min(it.durability.max, it.durability.current + 15);
            }
            log(g, node.text + ' +' + healed + ' health, +12 sanity, and the gear gets a look at.', 'good');
        } else if (node.type === 'mystery') {
            g.pendingEvent = byId(D.mysteryEvents, node.event_id);
            g.screen = 'event';
            return render(g);
        }
        save(g);
        render(g);
    }

    function resolveEvent(g, optionIndex) {
        const ev = g.pendingEvent, p = g.p;
        if (!ev) return;
        const opt = ev.options[optionIndex];
        g.pendingEvent = null;
        if (opt) {
            const c = opt.cost || {}, gain = opt.gain || {}, risk = opt.risk || {};
            if (c.hpPct) { const bite = Math.round(p.vitals.max_hp * c.hpPct); p.vitals.hp -= bite; log(g, '−' + bite + ' health.', 'bad'); }
            if (c.coin) { if (p.coin < c.coin) { log(g, 'you cannot afford that.', 'warn'); } else { p.coin -= c.coin; } }
            if (c.sanity) { p.vitals.sanity += c.sanity; }
            if (c.reputation) for (const k in c.reputation) p.faction_reputation[k] = clamp(p.faction_reputation[k] + c.reputation[k], -100, 100);
            if (c.time) advanceDay(g, c.time);
            if (gain.sanity) { p.vitals.sanity = Math.min(p.vitals.max_sanity, p.vitals.sanity + gain.sanity); }
            if (gain.coin) p.coin += gain.coin;
            if (gain.xpMult) gainXp(g, Math.round(xpToNext(p.level) * gain.xpMult));
            if (gain.rune) { const r = pick(g.rng, D.runes); p.runes.push(r.id); log(g, 'you are given ' + r.name + '.', 'good'); }
            if (gain.material) { const m = pick(g.rng, D.materials.filter(x => !x.reagent && x.tier <= realmById(p.realm).layer + 1)); p.materials[m.id] = (p.materials[m.id] || 0) + ri(g.rng, 3, 7); log(g, 'materials change hands.', 'good'); }
            if (gain.codex) { const unread = D.codex.filter(c2 => p.codex.indexOf(c2.id) < 0); if (unread.length) unlockCodex(g, pick(g.rng, unread).id); }
            if (gain.reputation) for (const k in gain.reputation) p.faction_reputation[k] = clamp(p.faction_reputation[k] + gain.reputation[k], -100, 100);
            if (risk.sanity) p.vitals.sanity += risk.sanity;
            if (risk.nemesisAlert) triggerNemesisAlert(g, null, risk.nemesisAlert);
            log(g, opt.text, 'lore');
        }
        clampVitals(p);
        g.screen = 'world';
        save(g);
        render(g);
    }

    function leaveDungeon(g) {
        g.dungeon = null;
        invalidateDungeonMap(g);
        advanceDay(g, 1);
        log(g, 'you put in at the harbour with what you have got.');
        enterWorld(g, W.REALM_MAP[g.p.realm]);
        g.screen = 'world';
        save(g);
        render(g);
    }

    function triggerNemesisAlert(g, faction, threatLevel) {
        const rng = g.rng;
        for (let i = 0; i < (threatLevel || 1); i++) {
            const n = makeLord(g, {
                tier: threatLevel >= 2 ? 2 : 1,
                realm: g.p.realm,
                level: Math.max(3, g.p.level + threatLevel),
                faction: faction ? faction + '_hunter' : undefined
            });
            n.grudge = Math.min(5, 2 + threatLevel);
            n.status = 'hunting';
            g.roster.push(n);
            log(g, lordDisplayName(n) + ' has been sent after you' + (faction ? ' by the ' + D.factions[faction].short : '') + '.', 'bad');
        }
        bus.emit('NEMESIS_ALERT', { faction: faction, threat: threatLevel });
    }

    // ---------- the deep forge (GDD Module 4.1) ----------
    // Quality is heat accuracy out of 60 plus three hammer strikes out of 40,
    // which lands on the document's 0–100 scale and its four bands.
    const HEAT_WEIGHT = 60, STRIKE_WEIGHT = 40;

    function startForge(g, recipeId) {
        const p = g.p, recipe = recipeById(recipeId);
        if (!recipe || !canCraft(p, recipe)) { log(g, 'you cannot make that yet.', 'warn'); return render(g); }
        const material = D.materials.find(m => m.tier === recipe.tier && !m.reagent) || D.materials[0];
        const window = material.heat;
        const optimal = (window[0] + window[1]) / 2;
        const tolerance = (window[1] - window[0]) / 2 + passive(p, 'forgeTolerance');
        g.forge = {
            recipe_id: recipe.id, material_id: material.id,
            phase: 'heat',
            temp: 0,
            rate: (window[1] * 1.35) / (7.5 * 60),      // reaches burn-out in about seven seconds
            optimal: optimal, tolerance: tolerance, window: window,
            heatScore: 0, strikeScore: 0, strike: 0,
            marker: 0, dir: 1, sweet: [0.4, 0.56],
            results: [], flash: 0, heatCall: null,
            done: false
        };
        rollSweetSpot(g);
        g.screen = 'forge';
        render(g);
    }
    function rollSweetSpot(g) {
        const f = g.forge;
        const w = 0.18 - f.strike * 0.025 + Math.min(0.06, passive(g.p, 'forgeTolerance') / 600);
        const lo = 0.08 + g.rng() * (0.9 - w);
        f.sweet = [lo, lo + w];
    }
    function forgeStep(g) {
        const f = g.forge;
        if (!f || f.done) return;
        if (f.phase === 'heat') {
            f.temp += f.rate;
            if (f.temp > f.window[1] * 1.35) { f.heatScore = 0; f.phase = 'strike'; }
        } else if (f.phase === 'strike') {
            f.marker += f.dir * 0.016;
            if (f.marker >= 1) { f.marker = 1; f.dir = -1; }
            if (f.marker <= 0) { f.marker = 0; f.dir = 1; }
        }
    }
    function forgeInput(g) {
        const f = g.forge;
        if (!f || f.done) return;
        if (f.phase === 'heat') {
            const off = Math.abs(f.temp - f.optimal);
            f.heatScore = Math.round(HEAT_WEIGHT * Math.max(0, 1 - off / (f.tolerance * 2.2)));
            f.pulledAt = Math.round(f.temp);
            f.phase = 'strike';
            // what the pull was worth, said out loud rather than left as a number
            f.heatCall = f.temp >= f.window[0] && f.temp <= f.window[1] ? 'good heat' : f.temp < f.window[0] ? 'too cold' : 'too hot';
            f.flash = 14;
            sfx(g, 'clink', f.heatCall === 'good heat');
            return;
        }
        const centre = (f.sweet[0] + f.sweet[1]) / 2;
        const half = (f.sweet[1] - f.sweet[0]) / 2;
        const off = Math.abs(f.marker - centre);
        f.strikeScore += (STRIKE_WEIGHT / 3) * Math.max(0, 1 - off / (half * 2.4));
        f.strike++;
        f.results.push(off <= half ? 'clean' : off <= half * 2.4 ? 'close' : 'off');
        f.flash = 14;
        sfx(g, 'clink', off <= half);
        sound(off <= half ? 'click' : 'error');
        if (f.strike >= 3) return forgeFinish(g);
        rollSweetSpot(g);
    }
    function forgeFinish(g) {
        const f = g.forge, p = g.p;
        f.done = true;
        const recipe = recipeById(f.recipe_id);
        let quality = clamp(Math.round(f.heatScore + f.strikeScore), 0, 100);
        quality += passive(p, 'qualityBonus');
        if (p.faction === 'syndicate') quality += D.factions.syndicate.bonus.forgeQuality;
        quality = clamp(quality, 0, 100);

        payFor(p, recipe);
        const item = makeItem(g, recipe, { qualityScore: quality, materialId: f.material_id, forged: true, rarityBias: quality / 100 });
        p.inventory.push(item);
        gainLifeSkill(g, 'smithing', 40 + recipe.tier * 25 + quality);
        advanceDay(g, 0);
        const band = bandFor(quality);
        log(g, 'off the anvil: ' + item.name + ' — ' + band.name + ' (' + quality + '/100). ' + band.text,
            band.id === 'abyssal_forged' ? 'good' : band.id === 'defective' ? 'warn' : '');
        if (band.id === 'abyssal_forged') achieve('echoes-masterwork');
        bus.emit('ITEM_CRAFTED', item);
        g.lastForgeReport = { heat: f.heatCall, strikes: f.results.slice(), quality: quality, band: band.name };
        g.forge = null;
        g.lastForged = item;
        g.screen = 'forge_done';
        save(g);
        render(g);
    }

    // ---------- angling (GDD Module 4.2) ----------
    function rodStrengthOf(p) { return 10 + gearStat(p, 'rodStrength') + Math.round(p.attributes.might * 0.6); }
    function reelSpeedOf(p) { return 12 + Math.round(p.attributes.might * 0.5 + p.attributes.finesse * 0.3); }

    function startAngling(g, spotId) {
        const p = g.p, rng = g.rng;
        const spot = byId(D.fishingSpots, spotId);
        if (!spot) return;
        const c = spot.conditions;
        if (c.sanity_drain_per_cast) {
            const bite = sanityLoss(p, c.sanity_drain_per_cast);
            p.vitals.sanity -= bite;
            if (bite) log(g, 'the cast costs you ' + bite + ' sanity.', 'warn');
        }
        if (c.monster_encounter_chance_pct && chance(rng, c.monster_encounter_chance_pct / 100)) {
            log(g, 'something comes up the line that was not on the end of it.', 'bad');
            const tpl = pickFoeTemplate(g, spot.realm, 2);
            return startFight(g, [foeFromTemplate(tpl, 1.1)], 'angling');
        }
        const entry = weighted(rng, spot.loot_pool, e => e.weight * (1 + passive(p, 'dredgeLuck') * 0.12 * (catchById(e.catch_id).tier || 1)));
        const fish = catchById(entry.catch_id);
        g.angling = {
            spot_id: spot.id, catch_id: fish.id,
            stamina: fish.stamina, max_stamina: fish.stamina,
            tension: 0, holding: false,
            pull: fish.pull, rod: rodStrengthOf(p), reel: reelSpeedOf(p),
            burst: 0, nextBurst: 90 + Math.floor(rng() * 150), ticks: 0,
            over: false, result: null
        };
        g.screen = 'angling';
        log(g, 'something takes the hook at ' + spot.depth_meters + ' metres.');
        render(g);
    }

    // one integration step at 60 Hz: tension climbs while you reel against
    // the fish and falls when you give it slack; the green band is the only
    // place its stamina goes down
    function anglingStep(g) {
        const s = g.angling;
        if (!s || s.over) return;
        const dt = 1 / 60;
        s.ticks++;
        if (s.ticks >= s.nextBurst) {
            s.burst = 45;
            s.nextBurst = s.ticks + 150 + Math.floor(g.rng() * 210);
            // the surge arrives as a jerk, not a ramp — this is the whole
            // reason a heavier rod is worth carrying
            if (s.holding) s.tension += s.pull * 1.7 * 20 / (s.rod + 20);
        }
        const bursting = s.burst > 0;
        if (bursting) s.burst--;

        const force = s.pull * (bursting ? 1.7 : 1);
        const rise = force * 60 / (s.rod + 20) + s.reel * 0.22;
        s.tension += (s.holding ? rise : -42) * dt;
        s.tension = clamp(s.tension, 0, TENSION_MAX + 1);

        const inGreen = s.tension >= TENSION_GREEN[0] && s.tension <= TENSION_GREEN[1];
        if (inGreen) s.stamina -= (14 + s.reel * 0.5) * dt;
        else if (s.tension < TENSION_GREEN[0]) s.stamina = Math.min(s.max_stamina, s.stamina + 7 * dt);

        if (s.tension > TENSION_MAX) { s.over = true; s.result = 'snapped'; return anglingEnd(g); }
        if (s.stamina <= 0) { s.stamina = 0; s.over = true; s.result = 'landed'; return anglingEnd(g); }
    }

    function anglingEnd(g) {
        const s = g.angling, p = g.p, fish = catchById(s.catch_id);
        if (s.result === 'snapped') {
            log(g, 'the line goes, and the ' + fish.name + ' takes it with it.', 'bad');
            const rod = p.equipment.off_hand;
            if (rod && rod.durability) {
                rod.durability.current -= 15;
                if (rod.durability.current <= 0) { p.equipment.off_hand = null; log(g, rod.name + ' is finished.', 'bad'); }
            }
            sound('error');
            g.angling = null;
            g.screen = 'world';
            return (save(g), render(g));
        }
        p.stats.landed++;
        gainLifeSkill(g, 'fishing', 30 + fish.tier * 40);
        if (fish.encounter) {
            const tpl = foeById(fish.encounter);
            log(g, fish.text, 'bad');
            g.angling = null;
            return startFight(g, [foeFromTemplate(tpl, 1)], 'angling');
        }
        p.coin += fish.value;
        gainXp(g, Math.round(60 + fish.value * 1.4));
        log(g, 'landed: ' + fish.name + '. ' + fish.text + ' +' + fish.value + ' coin.', 'good');
        sfx(g, 'splash');
        if (fish.material) for (const m in fish.material) p.materials[m] = (p.materials[m] || 0) + fish.material[m];
        if (fish.codex) unlockCodex(g, fish.codex);
        if (fish.salvage && fish.rolls) {
            const r = fish.rolls;
            if (r.coin) { const c = ri(g.rng, r.coin[0], r.coin[1]); p.coin += c; log(g, 'the box holds ' + c + ' coin.', 'good'); }
            if (r.rareMaterial) {
                const mat = pick(g.rng, D.materials.filter(m => !m.reagent && m.tier >= 3));
                p.materials[mat.id] = (p.materials[mat.id] || 0) + r.rareMaterial;
                log(g, 'and ' + r.rareMaterial + ' × ' + mat.name + '.', 'good');
            }
            if (r.runeChance && chance(g.rng, r.runeChance)) { const rn = pick(g.rng, D.runes); p.runes.push(rn.id); log(g, 'and a rune: ' + rn.name + '.', 'good'); }
            if (r.blueprintChance && chance(g.rng, r.blueprintChance)) {
                const rec = pick(g.rng, D.recipes.filter(x => p.known_recipes.indexOf(x.id) < 0));
                if (rec) { p.known_recipes.push(rec.id); log(g, 'and a blueprint: ' + rec.name + '.', 'good'); }
            }
            achieve('echoes-relic');
        }
        if (fish.onEat) p.inventory.push({ item_id: 'consumable_' + fish.id + '_' + (g.itemSeq++), name: fish.name, consumable: fish.onEat, slot: null, weight: 0.5, rarity: 'common', rarity_name: 'Common', value: fish.value });
        clampVitals(p);
        sound('ding');
        g.angling = null;
        g.screen = 'world';
        save(g);
        render(g);
    }

    // ---------- codex ----------
    function unlockCodex(g, id) {
        if (!id || g.p.codex.indexOf(id) >= 0) return;
        g.p.codex.push(id);
        const entry = byId(D.codex, id);
        log(g, 'codex: ' + (entry ? entry.title : id) + '.', 'lore');
        if (g.p.codex.length >= D.codex.length) achieve('echoes-codex');
        bus.emit('CODEX_UNLOCKED', id);
    }

    // ---------- dialogue (GDD Module 1.4) ----------
    function dialogueNode(id) { return D.dialogue[id] || null; }
    function dialogueBody(g, node) {
        if (node.sanity_threshold && g.p.vitals.sanity < node.sanity_threshold && node.sanity_altered_text) {
            return { text: node.sanity_altered_text, altered: true };
        }
        return { text: node.entry_text, altered: false };
    }
    function optionAvailable(g, opt) {
        const p = g.p, c = opt.condition;
        if (!c) return { ok: true };
        if (c.required_item && (p.quest_items[c.required_item] || 0) < 1) {
            return { ok: false, why: 'you do not have it' };
        }
        if (c.min_reputation) {
            const have = p.faction_reputation[c.min_reputation.faction] || 0;
            if (have < c.min_reputation.value) return { ok: false, why: D.factions[c.min_reputation.faction].short + ' standing ' + have + '/' + c.min_reputation.value };
        }
        return { ok: true };
    }

    function startDialogue(g, dialogueId) {
        if (!dialogueNode(dialogueId)) return;
        g.dialogue = { node_id: dialogueId, roll: null };
        g.screen = 'dialogue';
        render(g);
    }

    function chooseOption(g, index) {
        const dl = g.dialogue;
        if (!dl) return;
        const node = dialogueNode(dl.node_id);
        const opt = node.options[index];
        if (!opt) return;
        const avail = optionAvailable(g, opt);
        if (!avail.ok) { dl.roll = { text: avail.why + '.', pass: false }; return render(g); }

        if (opt.skill_check) {
            const sc = opt.skill_check;
            const res = skillCheck(g.rng, g.p.attributes[sc.attribute], sc.difficulty);
            dl.roll = {
                text: '[' + sc.attribute + '] d20 ' + res.roll + ' + ' + Math.floor(g.p.attributes[sc.attribute] / 2)
                    + ' = ' + res.total + ' vs ' + sc.difficulty + ' — ' + (res.pass ? 'pass' : 'fail')
                    + (res.critical ? ' (critical ' + res.critical + ')' : ''),
                pass: res.pass
            };
            // a critical success is worth something beyond the branch
            if (res.critical === 'success') { gainXp(g, 250); dl.roll.text += ' — and you learn something on the way past.'; }
            if (res.critical === 'failure') {
                const bite = sanityLoss(g.p, 6);
                g.p.vitals.sanity -= bite;
            }
            const target = res.pass ? sc.success_target : sc.failure_target;
            if (target && dialogueNode(target)) { dl.node_id = target; save(g); return render(g); }
            g.dialogue = null; g.screen = 'world'; save(g); return render(g);
        }

        dl.roll = null;
        runActions(g, opt.actions || []);
        save(g);
        render(g);
    }

    function runActions(g, actions) {
        const p = g.p;
        for (const a of actions) {
            switch (a.type) {
                case 'remove_item':
                    p.quest_items[a.item_id] = Math.max(0, (p.quest_items[a.item_id] || 0) - (a.count || 1));
                    break;
                case 'give_item': {
                    const recipe = recipeById(a.item_id);
                    if (recipe) {
                        const item = makeItem(g, recipe, { rarity: rarityById('abyssal_rare'), qualityScore: 80, forged: true });
                        p.inventory.push(item);
                        log(g, 'you are handed ' + item.name + '.', 'good');
                    } else {
                        p.quest_items[a.item_id] = (p.quest_items[a.item_id] || 0) + (a.count || 1);
                    }
                    break;
                }
                case 'add_reputation':
                    p.faction_reputation[a.faction] = clamp((p.faction_reputation[a.faction] || 0) + a.value, -100, 100);
                    log(g, D.factions[a.faction].short + ' standing ' + (a.value > 0 ? '+' : '') + a.value + '.', a.value > 0 ? 'good' : 'warn');
                    break;
                case 'modify_sanity':
                    p.vitals.sanity = clamp(p.vitals.sanity + a.value, 0, p.vitals.max_sanity);
                    break;
                case 'add_coin': p.coin += a.value; break;
                case 'add_xp': gainXp(g, a.value); break;
                case 'set_flag': p.world_state.story_flags[a.flag] = true; break;
                case 'unlock_codex': unlockCodex(g, a.codex_id); break;
                case 'unlock_realm':
                    if (p.realms_unlocked.indexOf(a.realm) < 0) {
                        p.realms_unlocked.push(a.realm);
                        log(g, realmById(a.realm).name + ' is on your chart now.', 'good');
                    }
                    break;
                case 'advance_act':
                    if (a.act > p.act) { p.act = a.act; log(g, 'Act ' + a.act + ' — ' + D.acts[a.act - 1].title + '.', 'lore'); }
                    break;
                case 'join_faction':
                    p.faction = a.faction;
                    log(g, 'you signed with ' + D.factions[a.faction].name + '. "' + D.factions[a.faction].creed + '"', 'good');
                    achieve('echoes-faction');
                    break;
                case 'trigger_nemesis_alert': triggerNemesisAlert(g, a.faction, a.threat_level || 1); break;
                case 'trigger_ending': return endRun(g, a.ending_id);
                case 'link_dialogue':
                    if (dialogueNode(a.target)) { g.dialogue = { node_id: a.target, roll: g.dialogue && g.dialogue.roll }; return; }
                    break;
                case 'exit_dialogue': g.dialogue = null; g.screen = 'world'; return;
            }
        }
        // an option with actions but no link and no exit closes the conversation
        g.dialogue = null;
        g.screen = 'world';
    }

    function endRun(g, endingId) {
        g.ended = endingId;
        g.dialogue = null;
        g.screen = 'ending';
        achieve('echoes-end');
        bus.emit('RUN_ENDED', endingId);
        save(g);
        render(g);
    }

    // ---------- profile (GDD Module 6.2) ----------
    function newProfile(name, seed) {
        const p = {
            profile_id: 'usr_' + seed.toString(36) + Date.now().toString(36).slice(-4),
            name: String(name).slice(0, 18),
            seed: seed >>> 0,
            level: 1,
            experience: { current: 0, next_level: xpToNext(1) },
            attributes: { might: ATTR_START, finesse: ATTR_START, attunement: ATTR_START, fortitude: ATTR_START, perception: ATTR_START, unallocated_points: 5 },
            vitals: { hp: 0, max_hp: 0, stamina: 0, max_stamina: 0, marrow_mana: 0, max_marrow_mana: 0, sanity: SANITY_MAX, max_sanity: SANITY_MAX },
            equipment: { main_hand: null, off_hand: null, head: null, body: null, lantern: null },
            inventory: [],
            materials: { scrap_iron: 12, fish_oil: 6, purified_oil: 1, flare: 2 },
            runes: [],
            quest_items: {},
            known_recipes: D.recipes.filter(r => r.tier === 1).map(r => r.id),
            skills: {},
            skill_points: 1,
            life_skills: { smithing: { level: 1, xp: 0 }, fishing: { level: 1, xp: 0 } },
            faction_reputation: { syndicate: 0, dredgers: 0, inquisitors: 0 },
            faction: null,
            coin: 120,
            realm: 'rust_shallows',
            realms_unlocked: ['rust_shallows'],
            act: 1,
            codex: ['cdx_great_submersion'],
            stats: { kills: 0, deaths: 0, fled: 0, landed: 0, lords_ended: 0 },
            world_state: { current_day: 1, time_of_day: 'calm_day', current_realm: 'rust_shallows', story_flags: {} }
        };
        clampVitals(p);
        p.vitals.hp = p.vitals.max_hp;
        p.vitals.stamina = p.vitals.max_stamina;
        p.vitals.marrow_mana = p.vitals.max_marrow_mana;
        return p;
    }

    function craftable(p) {
        return D.recipes.filter(r => p.known_recipes.indexOf(r.id) >= 0 || r.tier <= 1 + (p.realms_unlocked.length - 1));
    }

    // ---------- persistence ----------
    function save(g) {
        if (!g.p) return false;
        const p = g.p;
        p.world_state.current_realm = p.realm;
        const player = {};
        for (const k in p) if (k !== 'world_state') player[k] = p[k];
        const ok = saves.saveGame({
            player: player,
            world_state: p.world_state,
            nemesis_roster: g.roster,
            engine: {
                rng_state: g.rng.state(), lord_seq: g.lordSeq, item_seq: g.itemSeq,
                dungeon_seq: g.dungeonSeq, dungeon: g.dungeon, ended: g.ended || null
            }
        });
        if (ok) g.savedAt = Date.now();
        return ok;
    }

    function loadInto(g) {
        const doc = saves.loadGame();
        if (!doc || !doc.player) return false;
        g.p = doc.player;
        g.p.world_state = doc.world_state || { current_day: 1, time_of_day: 'calm_day', current_realm: g.p.realm, story_flags: {} };
        g.p.realm = g.p.world_state.current_realm || g.p.realm;
        g.roster = doc.nemesis_roster || [];
        const e = doc.engine || {};
        g.rng = makeRng(g.p.seed);
        if (e.rng_state) g.rng.seed(e.rng_state);
        g.lordSeq = e.lord_seq || 1;
        g.itemSeq = e.item_seq || 1;
        g.dungeonSeq = e.dungeon_seq || 1;
        g.dungeon = e.dungeon || null;
        g.ended = e.ended || null;
        g.savedAt = doc.save_timestamp || null;
        clampVitals(g.p);
        return true;
    }

    // ---------- the overworld ----------
    const W = window.ECHOES_WORLD;
    const SPR = window.ECHOES_SPRITES;
    const VIEW_COLS = 15, VIEW_ROWS = 11;
    const VIEW_W = VIEW_COLS * W.TILE, VIEW_H = VIEW_ROWS * W.TILE;
    const WORLD_SCALE = 2;
    const STEP_FRAMES = 8;
    const ENCOUNTER_CHANCE = 0.11;
    const ENCOUNTER_GRACE = 3;               // steps of quiet after one fires
    const STORY_OPENING_STEPS = 14;          // let the player walk before act I
    const PROP_SCALE = 2;                    // what stands in a dungeon room

    const DUNGEON_MAP = '@dungeon';

    function enterWorld(g, mapId, spawn) {
        const map = mapId === DUNGEON_MAP ? dungeonMap(g) : W.mapById(mapId);
        if (!map) return;
        const at = spawn || map.spawn;
        g.world = {
            map: mapId,
            x: at.x, y: at.y, dir: at.dir || 'down',
            step: null, frame: 0, walkFrame: 0,
            sinceEncounter: 99, steps: 0, say: null, held: {}
        };
        g.p.realm = map.realm;
        g.p.world_state.current_realm = map.realm;
        g.screen = 'world';
    }

    function worldMap(g) {
        if (!g.world) return null;
        if (g.world.map !== DUNGEON_MAP) return W.mapById(g.world.map);
        // the voyage can end under the player's feet — a death, a hazard —
        // and there is no floor left to stand on when it does
        return g.dungeon ? dungeonMap(g) : W.mapById(W.REALM_MAP[g.p.realm]);
    }

    // put the diver back on the harbour they sailed from
    function surface(g) {
        invalidateDungeonMap(g);
        if (g.world && g.world.map === DUNGEON_MAP) enterWorld(g, W.REALM_MAP[g.p.realm]);
    }

    // ---------- a voyage, as a floor you walk ----------
    // The node graph stays the source of truth for what is in each room;
    // this only decides where the rooms are and which of them are open.
    const NODE_PROP = {
        salvage: 'prop_wreck', mystery: 'prop_shrine', rest: 'prop_bunk'
    };
    const NODE_LABEL = {
        combat: 'something is in the way', elite: 'a drowned lord', salvage: 'sunken salvage',
        mystery: 'something you have to decide about', rest: 'a rest rig', boss: 'the thing at the bottom'
    };

    // which nodes you may walk into from where you are standing
    function openNodeIds(d) {
        const here = dungeonNode(d, d.current_node);
        if (!here) return [];
        return here.cleared ? here.connections.slice() : [here.node_id];
    }

    function dungeonFloor(d) { return d.view_floor || d.current_floor || 1; }

    // the room prop: a wreck, a shrine, a bunk — or the creature itself
    function nodeProp(g, node) {
        if (NODE_PROP[node.type]) return { sprite: NODE_PROP[node.type], palette: null };
        if (node.type === 'boss') {
            const boss = foeById(node.boss_id);
            return { sprite: (boss && FOE_SPRITE[boss.id]) || 'arch_hulk', palette: null, big: true };
        }
        if (node.type === 'elite') {
            const lord = lordsIn(g, g.dungeon.realm).sort((a, b) => b.grudge - a.grudge)[0];
            if (lord) return { sprite: CREATURE_SPRITE[lord.base_creature] || 'arch_humanoid', palette: foePalette(g, { nemesis_id: lord.nemesis_id }), big: true };
            return { sprite: 'arch_wraith', palette: null, big: true };
        }
        const tpl = D.bestiary.filter(b => b.realm === g.dungeon.realm);
        const pickOne = tpl.length ? tpl[node.floor % tpl.length] : null;
        return { sprite: (pickOne && FOE_SPRITE[pickOne.id]) || 'arch_humanoid', palette: null, big: true };
    }

    function dungeonMap(g) {
        const d = g.dungeon;
        if (!d) return null;
        const floor = dungeonFloor(d);
        const key = d.dungeon_id + '|' + floor + '|' + d.current_node + '|' + d.nodes.filter(n => n.cleared).length;
        if (g._dmapKey === key && g._dmap) return g._dmap;
        const open = openNodeIds(d);
        const rooms = d.nodes.filter(n => n.floor === floor).map(n => {
            const state = n.cleared ? 'cleared' : (open.indexOf(n.node_id) >= 0 ? 'open' : 'sealed');
            const room = {
                node_id: n.node_id, state: state, label: NODE_LABEL[n.type] || n.type,
                last: floor >= d.floors
            };
            if (state === 'open') {
                const pr = nodeProp(g, n);
                room.prop = pr.sprite; room.palette = pr.palette; room.big = pr.big;
            }
            return room;
        });
        g._dmap = W.buildDungeonMap({
            id: DUNGEON_MAP, realm: d.realm, name: realmById(d.realm).name,
            rooms: rooms
        });
        g._dmapKey = key;
        return g._dmap;
    }

    function invalidateDungeonMap(g) { g._dmap = null; g._dmapKey = null; }

    // one frame of the overworld: finish a step, start a step, roll for
    // whatever is living in the kelp
    function worldTick(g) {
        const s = g.world;
        if (!s || g.screen !== 'world') return;
        s.frame++;
        if (s.say) return;                       // the band holds everything still

        if (s.step) {
            s.step.t++;
            if (s.step.t >= STEP_FRAMES) {
                s.x = s.step.tx; s.y = s.step.ty;
                s.step = null;
                s.walkFrame ^= 1;
                return arriveAt(g);
            }
            return;
        }
        const dir = heldDirection(s);
        if (!dir) return;
        s.dir = dir;
        const d = W.DIRS[dir];
        const tx = s.x + d[0], ty = s.y + d[1];
        if (!W.walkable(worldMap(g), tx, ty)) { s.walkFrame ^= 1; return; }
        s.step = { t: 0, tx: tx, ty: ty };
    }
    function heldDirection(s) {
        for (const dir of ['up', 'down', 'left', 'right']) if (s.held[dir]) return dir;
        return null;
    }

    function arriveAt(g) {
        const s = g.world, map = worldMap(g);
        s.steps++;
        if (g.world.map === DUNGEON_MAP) return;
        // Act I opens itself, but not before the landing has had a chance to
        // be a place: let the player walk it first, then the line comes up
        if (g.p.act === 1 && !g.p.world_state.story_flags.act1_relic_found && s.steps >= STORY_OPENING_STEPS) {
            return startDialogue(g, 'dlg_act1_discovery');
        }
        const tile = W.tileAt(map, s.x, s.y);
        s.sinceEncounter++;
        if (!tile.encounter) return;
        if (s.sinceEncounter < ENCOUNTER_GRACE) return;
        if (!chance(g.rng, ENCOUNTER_CHANCE)) return;
        s.sinceEncounter = 0;
        const ambusher = rollAmbush(g, g.p.realm);
        if (ambusher) {
            log(g, ambusher.dialogue_set.intro_encounter, 'bad');
            return startFight(g, [lordToFoe(ambusher)], 'ambush');
        }
        const tpl = pickFoeTemplate(g, g.p.realm, 1);
        log(g, 'something comes up out of the ' + tile.name + '.', 'bad');
        return startFight(g, [foeFromTemplate(tpl, 1)], 'world');
    }

    function worldInteract(g) {
        const s = g.world;
        if (!s) return;
        if (s.say) {                              // advance or close the band
            s.say.index++;
            if (s.say.index >= s.say.lines.length) s.say = null;
            return render(g);
        }
        if (s.step) return;
        const map = worldMap(g);
        const what = W.facing(map, s);
        switch (what.kind) {
            case 'npc': return talkTo(g, what.npc);
            case 'sign': return say(g, 'a sign', [what.text]);
            case 'warp': {
                const wp = what.warp;
                enterWorld(g, wp.map, { x: wp.x, y: wp.y, dir: wp.dir });
                save(g);
                return render(g);
            }
            case 'node': return enterNode(g, what.marker.node_id);
            case 'descend': return descendFloor(g);
            case 'surface': return leaveDungeon(g);
            case 'sealed': return say(g, null, ['The hatch is welded shut. Whatever route you took down, it was not this one.']);
            case 'travel': g.screen = 'berth'; return render(g);
            case 'angle': g.screen = 'angling_pick'; return render(g);
            case 'forge': g.screen = 'forge_pick'; return render(g);
            case 'voyage':
                if (g.p.act === 3 && g.p.realm === 'drowned_spire' && g.p.world_state.story_flags['boss_boss_drowned_archon']) {
                    return startDialogue(g, 'dlg_archon_final');
                }
                return startVoyage(g);
            case 'rest': return rest(g);
            case 'read': return say(g, null, ['Crates, roped down and stencilled with somebody else\'s name.']);
            default: return say(g, null, ['Nothing here but ' + (what.tile ? what.tile.name : 'the deck') + '.']);
        }
    }

    function say(g, name, lines) {
        g.world.say = { name: name, lines: lines, index: 0 };
        render(g);
    }

    function talkTo(g, npc) {
        const p = g.p;
        g.talkSprite = npc.sprite || null;
        npc.dir = { up: 'down', down: 'up', left: 'right', right: 'left' }[g.world.dir] || 'down';
        // a guild recruiter signs you up on the spot, once
        if (npc.guild && !p.faction) {
            p.faction = npc.guild;
            p.faction_reputation[npc.guild] = clamp(p.faction_reputation[npc.guild] + 25, -100, 100);
            const f = D.factions[npc.guild];
            if (f.hates) p.faction_reputation[f.hates] = clamp(p.faction_reputation[f.hates] - 30, -100, 100);
            log(g, 'you signed with ' + f.name + '. "' + f.creed + '"', 'good');
            achieve('echoes-faction');
            save(g);
            return say(g, npc.name, [npc.lines[0], 'You are one of ours now.']);
        }
        // the act's own conversation takes precedence over small talk
        if (npc.dialogue && dialogueNode(npc.dialogue) && actWantsDialogue(g, npc.dialogue)) {
            return startDialogue(g, npc.dialogue);
        }
        return say(g, npc.name, npc.lines || ['...']);
    }

    function actWantsDialogue(g, id) {
        const p = g.p;
        if (p.act !== 2) return false;
        const act = D.acts[1];
        if (!act.choice) return false;
        const wanted = Object.keys(act.choice.dialogues).map(k => act.choice.dialogues[k]);
        return wanted.indexOf(id) >= 0 && (p.quest_items.item_marrow_core_t3 || 0) > 0;
    }

    // ---------- drawing the overworld ----------
    function drawWorld(g) {
        const cv = g.body && g.body.querySelector('#et-world');
        if (!cv || !g.world) return;
        const ctx = cv.getContext('2d');
        const s = g.world, map = worldMap(g);
        const mapW = map.rows[0].length * W.TILE, mapH = map.rows.length * W.TILE;

        // where the diver actually is, mid-step
        let px = s.x * W.TILE, py = s.y * W.TILE;
        if (s.step) {
            const t = s.step.t / STEP_FRAMES;
            px += (s.step.tx - s.x) * W.TILE * t;
            py += (s.step.ty - s.y) * W.TILE * t;
        }
        const cam = {
            x: clamp(Math.round(px + W.TILE / 2 - VIEW_W / 2), 0, Math.max(0, mapW - VIEW_W)),
            y: clamp(Math.round(py + W.TILE / 2 - VIEW_H / 2), 0, Math.max(0, mapH - VIEW_H))
        };

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.scale(WORLD_SCALE, WORLD_SCALE);
        ctx.fillStyle = '#04090d';
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        W.drawMap(ctx, map, cam, { w: VIEW_W, h: VIEW_H }, SPR);

        // the thing standing in a dungeon room, drawn at twice the tile size
        // and stood on the marker's own tile so it fills the room
        for (const pr of map.props || []) {
            const size = (pr.big ? 28 : W.TILE) * PROP_SCALE;
            const sx = pr.x * W.TILE - cam.x + (W.TILE - size) / 2;
            const sy = (pr.y + 1) * W.TILE - cam.y - size;
            if (sx < -size || sy < -size || sx > VIEW_W + size || sy > VIEW_H + size) continue;
            const bob = pr.big ? Math.sin(s.frame * 0.06 + pr.x) * 1.5 : 0;
            SPR.draw(ctx, pr.sprite, sx, sy + bob, { scale: PROP_SCALE, palette: pr.palette || undefined });
        }
        for (const npc of map.npcs || []) {
            const sx = npc.x * W.TILE - cam.x, sy = npc.y * W.TILE - cam.y - 2;
            if (sx < -20 || sy < -24 || sx > VIEW_W + 20 || sy > VIEW_H + 24) continue;
            SPR.draw(ctx, spriteFor(npc.sprite, npc.dir), sx, sy, { flip: npc.dir === 'right' });
        }

        const walking = !!s.step;
        SPR.draw(ctx, divingSprite(s.dir, walking ? s.walkFrame : 0),
            px - cam.x, py - cam.y - 2, { flip: s.dir === 'right' });

        // the realm's own weather, laid over the lot
        const realm = realmById(g.p.realm);
        if (realm && realm.layer >= 3) {
            ctx.fillStyle = realm.layer === 4 ? 'rgba(240,217,138,0.06)' : 'rgba(10,20,30,0.35)';
            ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        }
        ctx.restore();

        drawWorldHud(g, ctx, cv);
    }
    function divingSprite(dir, frame) {
        if (dir === 'up') return 'diver_up_' + frame;
        if (dir === 'down') return 'diver_down_' + frame;
        return 'diver_side_' + frame;
    }
    function spriteFor(base, dir) { return base; }

    function drawWorldHud(g, ctx, cv) {
        const s = g.world, p = g.p;
        const w = cv.width, h = cv.height;
        // a band at the top: where you are, how you are, and the day. On a
        // phone the canvas is drawn at three quarters size, so the type is
        // set large enough to survive that
        const top = 30;
        ctx.fillStyle = 'rgba(8,12,15,0.86)';
        ctx.fillRect(0, 0, w, top);
        ctx.font = 'bold 15px Tahoma, Verdana, sans-serif';
        ctx.textBaseline = 'middle';
        const right = g.dungeon
            ? 'floor ' + dungeonFloor(g.dungeon) + '/' + g.dungeon.floors
            : 'day ' + p.world_state.current_day + (isBlackTide(p) ? ' · black tide' : '');
        const rightW = ctx.measureText(right).width;
        // health as a bar, so it reads without the sidebar on a phone
        const hpW = 74, hpX = w - rightW - hpW - 22;
        ctx.fillStyle = '#f0c95a';
        ctx.fillText(fitText(ctx, worldMap(g).name, hpX - 18), 10, top / 2 + 1);
        ctx.fillStyle = '#0b120f';
        ctx.fillRect(hpX, 9, hpW, 12);
        const hpPct = clamp(p.vitals.hp / Math.max(1, p.vitals.max_hp), 0, 1);
        ctx.fillStyle = hpPct > 0.5 ? '#6fbf6a' : hpPct > 0.2 ? '#e0b84a' : '#e0584a';
        ctx.fillRect(hpX, 9, hpW * hpPct, 12);
        ctx.strokeStyle = '#56735f';
        ctx.strokeRect(hpX + 0.5, 9.5, hpW - 1, 11);
        ctx.fillStyle = '#d8e4d2';
        ctx.fillText(right, w - rightW - 10, top / 2 + 1);
        ctx.textBaseline = 'alphabetic';

        if (!s.say) return;
        // and the message band at the bottom, which holds the world still
        ctx.font = '16px Tahoma, Verdana, sans-serif';
        const line = s.say.lines[s.say.index] || '';
        const rows = wrapLines(ctx, line, w - 28);
        const bandH = Math.max(84, (s.say.name ? 34 : 14) + rows.length * 21 + 26);
        ctx.fillStyle = 'rgba(8,12,15,0.95)';
        ctx.fillRect(0, h - bandH, w, bandH);
        ctx.strokeStyle = '#e6be55';
        ctx.lineWidth = 2;
        ctx.strokeRect(3, h - bandH + 3, w - 6, bandH - 6);
        ctx.lineWidth = 1;
        let y = h - bandH + 24;
        if (s.say.name) {
            ctx.font = 'bold 15px Tahoma, Verdana, sans-serif';
            ctx.fillStyle = '#f0c95a';
            ctx.fillText(s.say.name, 14, y);
            y += 22;
        }
        ctx.font = '16px Tahoma, Verdana, sans-serif';
        ctx.fillStyle = '#f4eedf';
        for (const r of rows) { ctx.fillText(r, 14, y); y += 21; }
        ctx.fillStyle = '#c2d0bc';
        ctx.font = '13px Tahoma, Verdana, sans-serif';
        const coarse = window.TOUCH && TOUCH.coarse && TOUCH.coarse();
        const more = (s.say.index < s.say.lines.length - 1 ? 'more' : 'close') + (coarse ? ' — A' : ' — space');
        const blink = Math.floor(s.frame / 30) % 2 ? ' ▼' : '  ';
        ctx.fillText(more + blink, w - ctx.measureText(more + ' ▼').width - 14, h - 12);
    }
    function wrapLines(ctx, text, maxW) {
        const words = String(text).split(' '), out = [];
        let line = '';
        for (const word of words) {
            const test = line ? line + ' ' + word : word;
            if (ctx.measureText(test).width > maxW && line) { out.push(line); line = word; }
            else line = test;
        }
        if (line) out.push(line);
        return out;
    }
    function wrapText(ctx, text, x, y, maxW, lh) {
        wrapLines(ctx, text, maxW).forEach((l, i) => ctx.fillText(l, x, y + i * lh));
    }

    function screenWorld(g) {
        const p = g.p, act = D.acts[p.act - 1];
        const coarse = window.TOUCH && TOUCH.coarse();
        return '<div class="et-main"><div class="et-scroll">'
            + '<canvas class="et-canvas et-world" id="et-world" width="' + (VIEW_W * WORLD_SCALE) + '" height="' + (VIEW_H * WORLD_SCALE) + '"></canvas>'
            + '<div class="et-padhost"></div>'
            + '<div class="et-goal"><b>Act ' + p.act + ' — ' + esc(act.title) + '.</b> ' + esc(act.goal) + '</div>'
            + (!p.stats.kills && !g.dungeon ? '<div class="et-goal"><b>first dive:</b> your boat is moored at the foot of the landing. walk up to it and look at it to take it out.</div>' : '')
            + '<div class="et-hint">' + (coarse
                ? 'the pad walks · A looks at what you are facing · ☰ is the menu'
                : 'arrow keys or wasd to walk · space to look at what you are facing · esc for the menu') + '</div>'
            + '<div class="et-abils">'
            + btn('screen:sheet', 'character', { key: 'c' }) + btn('screen:skills', 'skills' + (p.skill_points ? ' (' + p.skill_points + ')' : ''), { key: 'k' })
            + btn('screen:gear', 'gear', { key: 'i' }) + btn('screen:chart', 'chart', { key: 'm' })
            + btn('screen:codex', 'codex (' + p.codex.length + '/' + D.codex.length + ')', { key: 'o' }) + btn('screen:factions', 'guilds', { key: 'u' })
            + btn('screen:nemesis', 'admiralty', { key: 'n' })
            + '</div>'
            + '<div class="et-place"><span class="et-place-name">' + esc(realmById(p.realm).name) + '</span> <span class="et-place-weather">'
            + (isBlackTide(p) ? 'black tide' : 'calm day') + '</span></div>'
            + hazardLine(p)
            + '</div></div>';
    }

    // what the realm does to you, and whether you have an answer to it
    function hazardLine(p) {
        const h = realmById(p.realm).hazard;
        const countered = SLOTS.some(s => p.equipment[s] && p.equipment[s].counters === h.id);
        return '<div class="et-hazard' + (countered ? ' ok' : '') + '">'
            + esc(h.name) + ': ' + esc(h.text) + (countered ? ' — answered by your gear.' : ' You need ' + esc(h.counterName) + '.') + '</div>';
    }

    // ---------- the battle screen ----------
    // Which silhouette a thing gets. This is presentation, so it lives with
    // the renderer rather than in the content library.
    const FOE_SPRITE = {
        mob_dock_rat: 'arch_swarm', mob_rust_ghoul: 'arch_humanoid', mob_gull_swarm: 'arch_swarm',
        mob_hull_crab: 'arch_crab', mob_salvage_thief: 'arch_humanoid', mob_brine_wight: 'arch_wraith',
        mob_reef_choirling: 'arch_choir', mob_glass_hound: 'arch_crab', mob_mist_surgeon: 'arch_humanoid',
        mob_chitin_crawler: 'arch_crab', mob_corroded_saint: 'arch_humanoid',
        mob_brine_diver_mutant: 'arch_humanoid', mob_pressure_wraith: 'arch_wraith',
        mob_rib_walker: 'arch_hulk', mob_trench_choir: 'arch_choir',
        mob_spire_sentinel: 'arch_machine', mob_ash_apostle: 'arch_humanoid', mob_hollow_tide: 'arch_wraith',
        mob_hollow_fragment: 'arch_wraith', mob_parasitic_leech: 'arch_leech',
        boss_anchor_saint: 'arch_machine', boss_reef_choir: 'arch_choir',
        boss_morvath_behemoth: 'arch_hulk', boss_drowned_archon: 'arch_wraith',
        boss_kraken_spawn: 'arch_fish'
    };
    const CREATURE_SPRITE = {
        cr_drowned_reaver: 'arch_humanoid', cr_sump_prophet: 'arch_wraith', cr_chain_baron: 'arch_hulk',
        cr_ash_widow: 'arch_humanoid', cr_reef_dowager: 'arch_choir', cr_harpoon_martyr: 'arch_humanoid',
        cr_boiler_saint: 'arch_machine', cr_lantern_eater: 'arch_fish'
    };
    // a Lord's coat is derived from its id, so the same Lord is the same
    // colour every time you meet it and no two share one by accident
    const LORD_COATS = ['#3d5162', '#5a3a4e', '#3f5540', '#5c4a2c', '#443a5e', '#4d3030', '#2f4a52', '#54452f'];
    function foeSprite(g, foe) {
        if (foe.nemesis_id) {
            const n = lordById(g.roster, foe.nemesis_id);
            if (n) return CREATURE_SPRITE[n.base_creature] || 'arch_humanoid';
        }
        return FOE_SPRITE[foe.id] || 'arch_humanoid';
    }
    function foePalette(g, foe) {
        if (!foe.nemesis_id) return null;
        let h = 0;
        for (let i = 0; i < foe.nemesis_id.length; i++) h = (h * 31 + foe.nemesis_id.charCodeAt(i)) >>> 0;
        return { c: LORD_COATS[h % LORD_COATS.length] };
    }

    const BATTLE_W = 240, BATTLE_H = 148, BATTLE_SCALE = 2;

    function drawBattle(g) {
        const cv = g.body && g.body.querySelector('#et-battle');
        if (!cv || !g.fight) return;
        const ctx = cv.getContext('2d');
        const f = g.fight, p = g.p;
        const foe = currentTarget(g) || f.foes[0];

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.scale(BATTLE_SCALE, BATTLE_SCALE);

        // the water behind everything, tinted by the realm
        const realm = realmById(p.realm);
        const deep = ['#12222b', '#101f24', '#0a141a', '#141018'][Math.max(0, realm.layer - 1)];
        const grad = ctx.createLinearGradient(0, 0, 0, BATTLE_H);
        grad.addColorStop(0, deep);
        grad.addColorStop(1, '#04090d');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, BATTLE_W, BATTLE_H);
        if (f.arena.flooded) { ctx.fillStyle = 'rgba(40,90,120,0.25)'; ctx.fillRect(0, 0, BATTLE_W, BATTLE_H); }
        if (f.arena.radiation) { ctx.fillStyle = 'rgba(240,217,138,0.10)'; ctx.fillRect(0, 0, BATTLE_W, BATTLE_H); }

        // two platforms, the far one small and the near one wide
        ctx.fillStyle = '#26313a';
        ellipse(ctx, 168, 62, 46, 11);
        ctx.fillStyle = '#1b242b';
        ellipse(ctx, 62, 116, 58, 13);

        // a hit shakes whoever took it, a hard one more; nothing moves when
        // the desktop has motion turned down
        const still = document.documentElement.classList.contains('no-motion');
        const jolt = n => still || !n ? 0 : (n % 2 ? 1 : -1) * Math.ceil(n / 4);
        f.tick = (f.tick || 0) + 1;

        // the foe, facing you
        if (foe && foe.hp > 0) {
            const bob = still ? 0 : Math.sin(f.round * 0.9 + f.tick * 0.05) * 1.5;
            const pal = foePalette(g, foe);
            const flash = foe._flash > 0;
            ctx.save();
            if (flash) ctx.globalAlpha = 0.45;
            SPR.draw(ctx, foeSprite(g, foe), 168 - 28 + jolt(f.shakeFoe), 62 - 44 + bob, { scale: 2, palette: pal || undefined });
            ctx.restore();
            if (foe._flash > 0) foe._flash--;
        }
        if (f.shakeFoe > 0) f.shakeFoe--;
        // and your own back
        const pflash = f.playerFlash > 0;
        ctx.save();
        if (pflash) ctx.globalAlpha = 0.45;
        SPR.draw(ctx, 'diver_back', 62 - 24 + jolt(f.shake), 116 - 52, { scale: 2 });
        ctx.restore();
        if (pflash) { ctx.fillStyle = 'rgba(224,88,74,' + (f.playerFlash * 0.03).toFixed(2) + ')'; ctx.fillRect(0, 0, BATTLE_W, BATTLE_H); }
        if (f.playerFlash > 0) f.playerFlash--;
        if (f.shake > 0) f.shake--;

        // the other foes, small, waiting their turn
        const others = f.foes.filter(x => x !== foe && x.hp > 0);
        others.forEach((o, i) => {
            SPR.draw(ctx, foeSprite(g, o), BATTLE_W - 34 - i * 22, 6, { palette: foePalette(g, o) || undefined });
        });

        // health boxes, in the corners a handheld would put them
        healthBox(ctx, 6, 6, foe ? foe.name : '', foe ? Math.max(0, foe.hp) : 0, foe ? foe.max_hp : 1, foe ? foe.level : 1, false);
        healthBox(ctx, BATTLE_W - 106, BATTLE_H - 40, p.name, p.vitals.hp, p.vitals.max_hp, p.level, true);

        if (f.arena.telegraph) {
            ctx.fillStyle = 'rgba(184,81,74,0.30)';
            ctx.fillRect(0, 96, BATTLE_W, 40);
            ctx.fillStyle = '#f29a8c';
            ctx.font = 'bold 8px Tahoma, Verdana, sans-serif';
            ctx.fillText('a red line across the deck', 8, 92);
        }
        if (f.barrier > 0) {
            ctx.strokeStyle = 'rgba(143,122,192,0.8)';
            ctx.beginPath();
            ctx.arc(62, 100, 32, 0, Math.PI * 2);
            ctx.stroke();
        }
        // numbers off whoever was hit: what a swing did, on the picture
        const POP_COL = { hit: '#fff4d6', crit: '#ffd24a', weak: '#ffb070', miss: '#b8c6f0', hurt: '#ff8a7a', heal: '#a6dca0' };
        for (const q of f.pops || []) {
            const life = 50;
            // once the fight is called, the banner says it; the numbers go
            if (q.t > life || f.over) { q.t = life + 1; continue; }
            const x = q.who === 'foe' ? 168 + (q.lane % 2 ? 16 : -10) : 62 + (q.lane % 2 ? 16 : -10);
            const y = (q.who === 'foe' ? 52 : 92) - (still ? 0 : q.t * 0.4) - q.lane * 10;
            ctx.globalAlpha = q.t < life - 15 ? 1 : (life - q.t) / 15;
            ctx.font = 'bold ' + (q.kind === 'crit' ? 13 : 10) + 'px Tahoma, Verdana, sans-serif';
            ctx.textAlign = 'center';
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#000';
            const t = q.kind === 'crit' ? q.text + '!' : q.text;
            ctx.strokeText(t, x, y);
            ctx.fillStyle = POP_COL[q.kind] || '#fff';
            ctx.fillText(t, x, y);
            ctx.textAlign = 'left';
            ctx.globalAlpha = 1;
            q.t++;
        }
        if (f.pops) f.pops = f.pops.filter(q => q.t <= 50);
        // the end of a fight, said on the picture too
        if (f.over) {
            ctx.fillStyle = 'rgba(4,9,13,0.72)';
            ctx.fillRect(0, 58, BATTLE_W, 26);
            ctx.font = 'bold 13px Tahoma, Verdana, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = f.result === 'won' ? '#f6e2a0' : f.result === 'fled' ? '#d8e4d2' : '#f29a8c';
            ctx.fillText(f.result === 'won' ? 'the deck is yours' : f.result === 'fled' ? 'away' : 'you went under', BATTLE_W / 2, 76);
            ctx.textAlign = 'left';
        }
        ctx.restore();
    }
    function ellipse(ctx, cx, cy, rx, ry) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    // cut a label down until it actually fits the room it has been given
    function fitText(ctx, text, room) {
        if (ctx.measureText(text).width <= room) return text;
        let out = text;
        while (out.length > 1 && ctx.measureText(out.replace(/\s+$/, '') + '…').width > room) out = out.slice(0, -1);
        return out.replace(/\s+$/, '') + '…';
    }

    function healthBox(ctx, x, y, name, hp, max, level, mine) {
        const w = 100, h = 34;
        ctx.fillStyle = 'rgba(8,12,15,0.9)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = mine ? '#56735f' : '#6a3747';
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        ctx.font = 'bold 8px Tahoma, Verdana, sans-serif';
        const lv = 'lv ' + level;
        const lvW = ctx.measureText(lv).width;
        ctx.fillStyle = '#f4eedf';
        // the level sits hard right, so the name gets whatever is left of it
        ctx.fillText(fitText(ctx, String(name), w - 14 - lvW), x + 5, y + 11);
        ctx.fillStyle = '#e6be55';
        ctx.fillText(lv, x + w - 5 - lvW, y + 11);
        ctx.fillStyle = '#0b120f';
        ctx.fillRect(x + 5, y + 15, w - 10, 7);
        const pct = clamp(max > 0 ? hp / max : 0, 0, 1);
        ctx.fillStyle = pct > 0.5 ? '#6fbf6a' : pct > 0.2 ? '#e0b84a' : '#e0584a';
        ctx.fillRect(x + 5, y + 15, (w - 10) * pct, 7);
        ctx.font = '8px Tahoma, Verdana, sans-serif';
        ctx.fillStyle = '#d8e4d2';
        ctx.fillText(hp + ' / ' + max, x + 5, y + 30);
    }

    // ---------- html ----------
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function bar(kind, cur, max, label) {
        const pct = clamp(max > 0 ? (cur / max) * 100 : 0, 0, 100);
        return '<div class="et-bar"><div class="et-bar-fill ' + kind + '" style="width:' + pct.toFixed(1) + '%"></div><span>' + esc(label) + '</span></div>';
    }
    function btn(action, label, o) {
        o = o || {};
        return '<button class="et-btn' + (o.wide ? ' et-wide' : '') + (o.cls ? ' ' + o.cls : '') + '" data-a="' + esc(action) + '"'
            + (o.arg !== undefined ? ' data-x="' + esc(o.arg) + '"' : '')
            + (o.key ? ' data-key="' + esc(o.key) + '"' : '')
            + (o.disabled ? ' disabled' : '') + (o.title ? ' title="' + esc(o.title) + '"' : '')
            + '>' + esc(label) + '</button>';
    }
    const pctText = v => (v * 100).toFixed(1) + '%';

    // below 25 sanity the interface is not a reliable narrator
    function shownHp(g, foe) {
        if (sanityTier(g.p) !== 'illusions' && sanityTier(g.p) !== 'panic') return Math.max(0, foe.hp);
        const jitter = 1 + (g.rng() - 0.5) * 0.5;
        return Math.max(0, Math.round(foe.hp * jitter));
    }

    function sideBar(g) {
        const p = g.p;
        const tier = sanityTier(p);
        const lords = g.roster.filter(n => n.status === 'active' || n.status === 'hunting')
            .sort((a, b) => (b.tier - a.tier) || (b.power_index - a.power_index)).slice(0, 5);
        return '<div class="et-side">'
            + '<div class="et-sheet">'
            + '<div class="et-name">' + esc(p.name) + ' <span>lv ' + p.level + ' · ' + (p.faction ? esc(D.factions[p.faction].short) : 'unaffiliated') + '</span></div>'
            + bar('hp', p.vitals.hp, p.vitals.max_hp, 'hp ' + p.vitals.hp + ' / ' + p.vitals.max_hp)
            + bar('stam', p.vitals.stamina, p.vitals.max_stamina, 'stamina ' + Math.round(p.vitals.stamina) + ' / ' + p.vitals.max_stamina)
            + bar('marrow', p.vitals.marrow_mana, p.vitals.max_marrow_mana, 'marrow ' + Math.round(p.vitals.marrow_mana) + ' / ' + p.vitals.max_marrow_mana)
            + bar('san', p.vitals.sanity, p.vitals.max_sanity, 'sanity ' + p.vitals.sanity + ' / ' + p.vitals.max_sanity + ' — ' + tier)
            + bar('xp', p.experience.current, xpToNext(p.level), 'xp ' + p.experience.current + ' / ' + xpToNext(p.level))
            + '<div class="et-stats">'
            + D.attributes.map(a => '<div>' + a.short + ' <b>' + p.attributes[a.id] + '</b></div>').join('')
            + '<div>ARM <b>' + armourOf(p) + '</b></div><div>MIT <b>' + pctText(armourMitigation(armourOf(p))) + '</b></div>'
            + '</div>'
            + '<div class="et-coin">' + p.coin + ' coin · day ' + p.world_state.current_day + ' · ' + (isBlackTide(p) ? 'black tide' : 'calm day') + '</div>'
            + '</div>'
            + '<div class="et-nem"><div class="et-nem-head">the drowned admiralty</div>'
            + (lords.map(n => '<div class="et-nem-row"><b>' + esc(lordDisplayName(n)) + '</b><span>' + esc(n.rank) + ' · ' + esc(realmById(n.current_zone).name) + '</span><i>pi ' + n.power_index + '</i></div>').join('')
                || '<div class="et-dim">nobody has noticed you yet.</div>')
            + btn('screen:nemesis', 'the full roster', { wide: true })
            + '</div>'
            + '<div class="et-log">' + g.log.slice(0, 14).map(l => '<div class="' + esc(l.kind) + '">' + esc(l.text) + '</div>').join('') + '</div>'
            + '</div>';
    }

    // one-tap starts for a visitor who does not want to weigh five numbers;
    // each spends the same five free points a hand-built diver gets
    const BUILDS = [
        { id: 'harpoon', name: 'harpoon hand', text: 'hits hard and takes it back. the plain way down.', add: { might: 3, fortitude: 2 } },
        { id: 'knife', name: 'knife and lamp', text: 'quick, careful, sees the trick before it lands.', add: { finesse: 3, perception: 2 } },
        { id: 'marrow', name: 'marrow reader', text: 'listens to the bone-light. strong skills, thin skin.', add: { attunement: 3, fortitude: 2 } },
        { id: 'keel', name: 'even keel', text: 'a point everywhere. good at nothing, bad at nothing.', add: { might: 1, finesse: 1, attunement: 1, fortitude: 1, perception: 1 } }
    ];
    function buildMatches(c, b) {
        return D.attributes.every(a => c.attributes[a.id] === ATTR_START + (b.add[a.id] || 0));
    }

    function screenCreate(g) {
        const c = g.create;
        const spent = D.attributes.reduce((s, a) => s + (c.attributes[a.id] - ATTR_START), 0);
        const top = ATTR_START + 5;
        return '<div class="et-main et-create"><div class="et-scroll">'
            + '<canvas class="et-vignette" data-art="title" width="480" height="136"></canvas>'
            + '<div class="et-title">echoes of the tide</div><div class="et-sub">leviathan\'s wake · a drowned-world rpg</div>'
            + '<p class="et-hook">The sun fell into the sea and the world went under. You dredge wrecks for a living, and this morning the line came up heavy and wrong.</p>'
            + '<div class="et-fields">'
            + '<div class="et-field"><label for="et-name">name</label><input id="et-name" maxlength="18" autocomplete="off" value="' + esc(c.name) + '"></div>'
            + '<div class="et-field"><label for="et-seed">seed · same seed, same admiralty</label><input id="et-seed" maxlength="10" inputmode="numeric" autocomplete="off" value="' + esc(c.seed) + '"></div>'
            + '</div>'
            + '<div class="et-h4">pick a diver</div>'
            + '<div class="et-builds">' + BUILDS.map((b, i) => '<button class="et-build' + (buildMatches(c, b) ? ' on' : '') + '" data-a="build" data-x="' + b.id + '" data-key="' + (i + 1) + '">'
                + '<b>' + esc(b.name) + '</b><span>' + esc(b.text) + '</span><em>'
                + D.attributes.filter(a => b.add[a.id]).map(a => esc(a.short) + ' +' + b.add[a.id]).join(' · ') + '</em></button>').join('') + '</div>'
            + '<div class="et-start">' + btn('create', 'take the boat out', { cls: 'et-go', key: '↵' })
            + btn('import', 'import a save string') + '</div>'
            + '<div class="et-h4">or set the five by hand</div>'
            + '<div class="et-points"><b>' + (5 - spent) + ' of 5 free points left</b> · ' + (spent < 5 ? 'what you do not spend now waits on the character sheet' : 'all spent') + '</div>'
            + '<div class="et-stats et-attrs">' + D.attributes.map(a => {
                const v = c.attributes[a.id];
                let pips = '';
                for (let i = ATTR_START - 3; i < top; i++) pips += '<span class="' + (i < ATTR_START ? 'base' : i < v ? 'add' : '') + '"></span>';
                return '<div class="et-attr"><b>' + esc(a.name) + '</b>'
                    + '<button class="et-step" data-a="cre-" data-x="' + a.id + '" aria-label="less ' + esc(a.name) + '"' + (v <= ATTR_START ? ' disabled' : '') + '>−</button>'
                    + '<span class="et-val">' + v + '</span>'
                    + '<button class="et-step" data-a="cre+" data-x="' + a.id + '" aria-label="more ' + esc(a.name) + '"' + (spent >= 5 ? ' disabled' : '') + '>+</button>'
                    + '<div class="et-pips">' + pips + '</div>'
                    + '<i>' + esc(a.governs) + '</i></div>';
            }).join('') + '</div>'
            + '<details class="et-lorefold"><summary>the long version</summary><div class="et-intro">Three hundred years ago the Celestial Sun broke out of the sky and fell into the deepest trench in the ocean. The seas rose to meet the hole it left and the continents went under entire.<br><br>What is left of us floats: iron rigs lashed together with chain, towns built on dead Leviathan skeletons, and a few rock towers that used to be mountains. You dredge scrap out of wrecks for a living, and this morning the harpoon line came up heavy and wrong.</div></details>'
            + '</div></div>';
    }

    function screenCombat(g) {
        const f = g.fight, p = g.p;
        const target = currentTarget(g);
        const skills = [];
        for (const tree of D.skillTrees) for (const node of tree.nodes) {
            if (node.type !== 'active' || rankOf(p, node.id) < 1) continue;
            const c = canUseSkill(g, node.id);
            skills.push(btn('skill', node.name, { arg: node.id, disabled: f.over || !c.ok, title: c.ok ? node.text : c.why }));
        }
        const harpoons = f.foes.some(x => x.phases && (x.phases[x.phase].mechanics || []).indexOf('interactable_harpoons') >= 0) && !f.arena.harpoonsUsed;
        // the outcome goes straight under the picture, with the way on in it,
        // so nobody has to scroll past the log to find out they won
        const outcome = !f.over ? '' : '<div class="et-outcome' + (f.result === 'lost' ? ' lost' : '') + '"><b>'
            + (f.result === 'won' ? 'the deck is yours' + (f.reward ? ' — +' + f.reward.xp + ' xp, +' + f.reward.coin + ' coin' : '')
                : f.result === 'fled' ? 'you cut the line and got away'
                : 'you went under' + (f.lostCoin ? ' — ' + f.lostCoin + ' coin gone' : ''))
            + '</b>' + btn('fight-done', f.result === 'won' ? 'take what is left' : f.result === 'fled' ? 'go' : 'wake up', { cls: 'et-go', key: '↵' }) + '</div>';
        return '<div class="et-main"><div class="et-scroll">'
            + '<canvas class="et-canvas et-battle" id="et-battle" width="' + (BATTLE_W * BATTLE_SCALE) + '" height="' + (BATTLE_H * BATTLE_SCALE) + '"></canvas>'
            + outcome
            + (f.arena.telegraph ? '<div class="et-telegraph">a red line is marked across the deck. Next turn, that line — guard or finish it.</div>' : '')
            + (f.over ? '' : '<div class="et-abils et-keyed">'
                + btn('strike', 'strike (' + STRIKE_STAMINA + ')', { disabled: f.over })
                + btn('guard', 'guard', { disabled: f.over })
                + skills.join('')
                + (harpoons ? btn('harpoon', 'pull the harpoon levers', { disabled: f.over }) : '')
                + ((p.materials.flare || 0) > 0 ? btn('flare', 'flare (' + p.materials.flare + ')', { disabled: f.over }) : '')
                + btn('flee', 'cut and run', { disabled: f.over })
                + '</div>')
            + f.foes.map((foe, i) => foe.hp <= 0 ? '' :
                '<div class="et-foe' + (target === foe ? ' here' : '') + '" data-a="target" data-x="' + i + '">'
                + '<div class="et-foe-name">' + esc(foe.name) + ' <span class="et-dim">lv ' + foe.level + (foe.rank ? ' · ' + esc(foe.rank) : '') + '</span></div>'
                + bar('foe', shownHp(g, foe), foe.max_hp, shownHp(g, foe) + ' / ' + foe.max_hp)
                + '<div class="et-foe-text">' + esc(foe.text || '') + '</div>'
                + (foe.immune.length ? '<div class="et-dim">immune: ' + esc(foe.immune.join(', ')) + '</div>' : '')
                + '<div class="et-traits">'
                + ['immunities', 'enrage_triggers', 'vulnerabilities', 'phobias'].map(k => (foe.traits[k] || []).map(id => {
                    const pool = D.nemesisTraits[k] || [];
                    const t = byId(pool, id);
                    return '<span class="et-trait known" title="' + esc(t ? t.text : id) + '">' + esc(t ? t.name : id) + '</span>';
                }).join('')).join('')
                + (foe.enraged ? '<span class="et-trait hot">enraged</span>' : '')
                + '</div></div>').join('')
            + (f.barrier > 0 ? '<div class="et-dim">barrier ' + f.barrier + '</div>' : '')
            + '<div class="et-dim">round ' + f.round + ' · armour ' + armourOf(p) + ' (' + pctText(armourMitigation(armourOf(p))) + ' mitigation) · crit ' + pctText(critChance(p)) + ' ×' + critMultiplier(p).toFixed(2)
            + ' · hit ' + pctText(clamp(BASE_HIT_CHANCE + hitRating(p) - (target ? target.dodge : 0), HIT_FLOOR, HIT_CEILING)) + '</div>'
            + '<div class="et-fightlog">' + f.log.map(l => '<div class="' + esc(l.kind) + '">' + esc(l.text) + '</div>').join('') + '</div>'
            + '</div></div>';
    }

    function itemCard(it, full) {
        if (!it) return '';
        const stats = [];
        for (const k of ['damage', 'flatDamage', 'armour', 'maxHp', 'maxMarrow', 'sanityResist', 'blockValue', 'rodStrength']) {
            const v = itemStat(it, k);
            if (v) stats.push(k + ' +' + v);
        }
        for (const k of ['critChancePct', 'dodgePct', 'hazardResistPct', 'burnDamagePct', 'marrowLeechPct']) {
            const v = itemStat(it, k);
            if (v) stats.push(k.replace('Pct', '') + ' +' + Math.round(v * 100) + '%');
        }
        const sockets = (it.sockets || []).map(s => s.gem_id ? esc((runeById(s.gem_id) || {}).name) : '(empty)').join(' · ');
        const curse = it.curse ? byId(D.curses, it.curse) : null;
        return '<div class="et-item ' + esc(it.rarity) + '">'
            + '<b style="color:' + esc(it.rarity_colour || '#e8e0cc') + '">' + esc(it.name) + '</b> <i>t' + it.tier + ' ' + esc(it.rarity_name || it.rarity) + '</i>'
            + '<div class="et-dim">' + esc(SLOT_NAMES[it.slot] || 'carried') + ' · ' + esc(stats.join(' · ') || 'nothing worth listing') + '</div>'
            + (sockets ? '<div class="et-dim">sockets: ' + sockets + '</div>' : '')
            + (curse ? '<div class="et-dim" style="color:#c0625a">' + esc(curse.text) + '</div>' : '')
            + (full && it.durability ? '<div class="et-dim">durability ' + it.durability.current + '/' + it.durability.max + ' · ' + it.weight + 'kg · ' + it.value + ' coin' + (it.quality_score !== null && it.quality_score !== undefined ? ' · forged ' + it.quality_score + '/100' : '') + '</div>' : '')
            + '</div>';
    }

    function screenAnglingPick(g) {
        const p = g.p;
        const spots = spotsIn(p.realm);
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">where to cast</div>'
            + '<div class="et-patterns et-keyed">' + spots.map(s => {
                const c = s.conditions;
                const wrongTide = (c.tide_phase === 'black_tide') !== isBlackTide(p);
                return '<div class="et-pattern' + (wrongTide ? ' locked' : '') + '"' + (wrongTide ? '' : ' data-a="cast" data-x="' + esc(s.id) + '" tabindex="0" role="button"') + '>'
                    + '<b>' + esc(s.name) + '</b><span>' + s.depth_meters + ' m · bait tier ' + s.requires_bait_tier + '</span>'
                    + '<i>' + (c.tide_phase === 'black_tide' ? 'black tide only' : 'calm day only') + (wrongTide ? ' — not now' : '') + '</i>'
                    + '<i class="et-dim">−' + c.sanity_drain_per_cast + ' sanity a cast · ' + c.monster_encounter_chance_pct + '% something comes up instead</i>'
                    + '</div>';
            }).join('') + '</div>'
            + '<div class="et-dim">rod ' + rodStrengthOf(p) + ' · reel ' + reelSpeedOf(p) + ' — a stronger rod raises tension more slowly.</div>'
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    function screenAngling(g) {
        const s = g.angling, fish = catchById(s.catch_id);
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">the line is out <span class="et-dim">' + esc(fish ? fish.name : '') + '</span></div>'
            + '<canvas class="et-canvas" id="et-canvas" width="480" height="300"></canvas>'
            + '<div class="et-hint">hold to reel, let go for slack. keep the tension in the green band — only there does it tire — and never let it reach 100.</div>'
            + '<div class="et-abils">' + btn('reel', 'hold the line', { wide: true, key: 'space' }) + '</div>'
            + '<div class="et-row">' + btn('cut', 'cut it loose', { key: 'x' }) + '</div></div></div>';
    }

    function screenForgePick(g) {
        const p = g.p;
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">the deep-forge</div>'
            + '<div class="et-dim">smithing level ' + p.life_skills.smithing.level + ' · '
            + (D.materials.filter(m => (p.materials[m.id] || 0) > 0).map(m => esc(m.name) + ' ×' + p.materials[m.id]).join(' · ') || 'no stock at all') + '</div>'
            + '<div class="et-patterns et-keyed">' + craftable(p).map(r => {
                const ok = canCraft(p, r);
                const mat = D.materials.find(m => m.tier === r.tier && !m.reagent) || D.materials[0];
                return '<div class="et-pattern' + (ok ? '' : ' locked') + '"' + (ok ? ' data-a="forge" data-x="' + esc(r.id) + '" tabindex="0" role="button"' : '') + '>'
                    + '<b>' + esc(r.name) + '</b><span>tier ' + r.tier + ' · ' + esc(SLOT_NAMES[r.slot]) + ' · ' + mat.heat[0] + '–' + mat.heat[1] + '°C</span>'
                    + '<i>' + Object.keys(r.cost).map(m => esc((materialById(m) || {}).name) + ' ×' + r.cost[m]).join(', ') + (r.skill > 1 ? ' · needs smithing ' + r.skill : '') + '</i>'
                    + '<i class="et-dim">' + esc(r.text) + '</i></div>';
            }).join('') + '</div>'
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    function screenForge(g) {
        const f = g.forge, recipe = recipeById(f.recipe_id);
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">' + esc(recipe.name) + '</div>'
            + '<canvas class="et-canvas" id="et-canvas" width="480" height="300"></canvas>'
            + '<div class="et-hint">' + (f.phase === 'heat'
                ? 'pull it when the needle is in the gold band: ' + f.window[0] + '–' + f.window[1] + '°C.'
                : 'strike ' + (f.strike + 1) + ' of 3 — hit when the hammer is over the blue.') + '</div>'
            + '<div class="et-abils">' + btn('forge-hit', f.phase === 'heat' ? 'pull it out' : 'strike', { wide: true, cls: 'et-go', key: 'space' }) + '</div>'
            + '</div></div>';
    }

    function screenForgeDone(g) {
        const it = g.lastForged, r = g.lastForgeReport;
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">' + esc(it.name) + '</div>'
            + itemCard(it, true)
            + (r ? '<div class="et-outcome"><b>' + esc(r.band) + ' — ' + r.quality + '/100</b><span class="et-dim">heat: ' + esc(r.heat || '—')
                + ' · strikes: ' + esc(r.strikes.join(', ') || '—') + '</span></div>' : '')
            + '<div class="et-abils et-keyed">' + btn('equip', 'put it on', { arg: it.item_id }) + btn('screen:forge_pick', 'forge again') + btn('screen:world', 'done') + '</div>'
            + '</div></div>';
    }

    function screenEvent(g) {
        const ev = g.pendingEvent;
        return '<div class="et-main"><div class="et-scroll">'
            + '<canvas class="et-vignette" data-art="event" data-x="' + esc(ev.id || ev.name) + '" width="480" height="128"></canvas>'
            + '<div class="et-h">' + esc(ev.name) + '</div>'
            + '<div class="et-lore">' + esc(ev.text) + '</div>'
            + '<div class="et-abils et-keyed">' + ev.options.map((o, i) => btn('event', o.text, { arg: i, wide: true })).join('') + '</div>'
            + '</div></div>';
    }

    function screenDialogue(g) {
        const dl = g.dialogue, node = dialogueNode(dl.node_id), p = g.p;
        const body = dialogueBody(g, node);
        return '<div class="et-main"><div class="et-scroll">'
            + '<canvas class="et-vignette" data-art="talk" data-x="' + esc(g.talkSprite || node.speaker_name) + '" width="480" height="128"></canvas>'
            + '<div class="et-h">' + esc(node.speaker_name) + '</div>'
            + (body.altered ? '<div class="et-hazard">— you are not hearing this correctly —</div>' : '')
            + '<div class="et-lore" style="white-space:pre-wrap">' + esc(body.text) + '</div>'
            + (dl.roll ? '<div class="et-hazard' + (dl.roll.pass === false ? '' : ' ok') + '">' + esc(dl.roll.text) + '</div>' : '')
            + '<div class="et-abils et-keyed">' + node.options.map((o, i) => {
                const av = optionAvailable(g, o);
                const label = o.skill_check
                    ? o.text + '  (d20+' + Math.floor(p.attributes[o.skill_check.attribute] / 2) + ' vs ' + o.skill_check.difficulty + ')'
                    : o.text;
                return btn('say', label, { arg: i, wide: true, disabled: !av.ok, title: av.ok ? '' : av.why });
            }).join('') + '</div></div></div>';
    }

    function screenSheet(g) {
        const p = g.p;
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">' + esc(p.name) + '</div>'
            + '<div class="et-dim">level ' + p.level + ' · seed ' + p.seed + ' · ' + (p.faction ? esc(D.factions[p.faction].name) : 'unaffiliated') + '</div>'
            + '<div class="et-h4">attributes' + (p.attributes.unallocated_points ? ' — ' + p.attributes.unallocated_points + ' unspent' : '') + '</div>'
            + '<div class="et-stats et-attrs">' + D.attributes.map(a => '<div class="et-attr"><b>' + esc(a.name) + '</b><span class="et-val">' + p.attributes[a.id] + '</span>'
                + (p.attributes.unallocated_points ? '<button class="et-step" data-a="attr" data-x="' + a.id + '" aria-label="more ' + esc(a.name) + '">+</button>' : '')
                + '<i>' + esc(a.governs) + '</i></div>').join('') + '</div>'
            + '<div class="et-h4">derived</div><div class="et-stats">'
            + '<div>max hp <b>' + p.vitals.max_hp + '</b></div><div>max stamina <b>' + p.vitals.max_stamina + '</b></div>'
            + '<div>max marrow <b>' + p.vitals.max_marrow_mana + '</b></div><div>carry <b>' + carriedWeight(p) + ' / ' + carryCapacity(p) + '</b></div>'
            + '<div>armour <b>' + armourOf(p) + '</b></div><div>mitigation <b>' + pctText(armourMitigation(armourOf(p))) + '</b></div>'
            + '<div>crit <b>' + pctText(critChance(p)) + '</b></div><div>crit dmg <b>×' + critMultiplier(p).toFixed(2) + '</b></div>'
            + '<div>hit <b>+' + pctText(hitRating(p)) + '</b></div><div>dodge <b>' + pctText(dodgeRating(p)) + '</b></div>'
            + '<div>block <b>' + blockValue(p) + '</b></div><div>sanity resist <b>' + Math.round(sanityResist(p)) + '</b></div>'
            + '</div>'
            + '<div class="et-h4">standing</div><div class="et-stats">'
            + Object.keys(p.faction_reputation).map(k => '<div>' + esc(D.factions[k].short) + ' <b>' + p.faction_reputation[k] + '</b></div>').join('') + '</div>'
            + '<div class="et-h4">life skills</div><div class="et-stats">'
            + '<div>smithing <b>' + p.life_skills.smithing.level + '</b></div><div>fishing <b>' + p.life_skills.fishing.level + '</b></div></div>'
            + '<div class="et-dim">' + p.stats.kills + ' kills · ' + p.stats.deaths + ' deaths · ' + p.stats.landed + ' landed · '
            + p.stats.lords_ended + ' lords ended · day ' + p.world_state.current_day + '</div>'
            + '<div class="et-h4">the save</div>'
            + '<div class="et-dim">' + savedText(g, true) + '</div>'
            + '<div class="et-row">' + btn('save-now', 'save now') + btn('export', 'export save') + btn('newgame', 'abandon this run') + '</div>'
            + '<div class="et-row">' + btn('screen:world', 'back', { key: 'esc' }) + '</div></div></div>';
    }

    function screenSkills(g) {
        const p = g.p;
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">skills <span class="et-dim">' + p.skill_points + ' point' + (p.skill_points === 1 ? '' : 's') + '</span></div>'
            + D.skillTrees.map(tree => '<div class="et-guild"><b>' + esc(tree.name) + '</b><em>' + esc(D.factions[tree.faction].name) + ' · ' + esc(tree.role) + '</em>'
                + '<p>' + esc(tree.blurb) + '</p>'
                + tree.nodes.map(n => {
                    const r = rankOf(p, n.id);
                    const locked = !tierUnlocked(p, n.tier);
                    const v = skillValue(p, n.id) || (n.ranks ? n.ranks[0] : (n.scaling ? n.scaling.baseMultiplier : 0));
                    const shown = (n.text || '').replace('{v}', typeof v === 'number' ? (v < 1 && v > 0 ? v.toFixed(2) : Math.round(v * 100) / 100) : v)
                        .replace('{p}', Math.round((typeof v === 'number' ? v : 0) * 100));
                    return '<div class="et-rank">' + esc(n.name) + ' <span>t' + n.tier + ' · ' + r + '/' + n.maxRank + '</span>'
                        + '<i class="et-dim" style="display:block;font-style:normal">' + esc(shown) + (n.cost ? ' — ' + Object.keys(n.cost).map(k => n.cost[k] + ' ' + k).join(', ') + (n.cooldown ? ', cd ' + n.cooldown : '') : '') + '</i>'
                        + (locked ? '<i class="et-dim">unlocks at level ' + D.tierLevel[n.tier] + '</i>'
                            : (r < n.maxRank && p.skill_points > 0 ? btn('skill-up', 'take a rank', { arg: n.id }) : ''))
                        + '</div>';
                }).join('') + '</div>').join('')
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    function screenGear(g) {
        const p = g.p;
        const socketable = p.inventory.concat(SLOTS.map(s => p.equipment[s]).filter(Boolean)).filter(it => (it.sockets || []).some(s => !s.gem_id));
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">gear</div>'
            + '<div class="et-gears">' + SLOTS.map(slot => {
                const it = p.equipment[slot];
                const locked = slot === 'off_hand' && p.level < 10;
                return '<div class="et-gear"><span>' + esc(SLOT_NAMES[slot]) + '</span>'
                    + (it ? '<b style="color:' + esc(it.rarity_colour || '#e8e0cc') + '">' + esc(it.name) + '</b><i>' + esc(it.rarity_name) + ' · t' + it.tier + ' · dur ' + it.durability.current + '/' + it.durability.max + '</i>'
                        : '<b class="et-empty">' + (locked ? '— locked until level 10 —' : '— empty —') + '</b>') + '</div>';
            }).join('') + '</div>'
            + '<div class="et-h4">pack — ' + carriedWeight(p) + ' / ' + carryCapacity(p) + ' kg</div>'
            + '<div class="et-items">' + (p.inventory.length ? p.inventory.map(it =>
                '<div data-a="' + (it.consumable ? 'consume' : 'equip') + '" data-x="' + esc(it.item_id) + '" style="cursor:pointer">' + itemCard(it) + '</div>').join('')
                : '<div class="et-empty">nothing but a knife and a bad idea.</div>') + '</div>'
            + (p.runes.length ? '<div class="et-h4">runes</div><div class="et-items">' + p.runes.map((rid, i) => {
                const r = runeById(rid);
                return '<div class="et-item"><b>' + esc(r.name) + '</b> <i>' + esc(r.stat) + ' +' + r.value + '</i><div class="et-dim">' + esc(r.text) + '</div>'
                    + (socketable.length ? '<select data-rune="' + i + '">' + socketable.map(it => '<option value="' + esc(it.item_id) + '">' + esc(it.name) + '</option>').join('') + '</select> ' + btn('socket', 'set it', { arg: i })
                        : '<div class="et-dim">nothing with an open socket.</div>') + '</div>';
            }).join('') + '</div>' : '')
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    // The chart is a reference: it tells you what is down there. Crossing to
    // it is done at the hauler moored beside your own boat, which shows the
    // same chart with the gangways down.
    function chartCards(g, sailing) {
        const p = g.p;
        return '<div class="et-realms">' + D.realms.map(r => {
            const open = p.realms_unlocked.indexOf(r.id) >= 0;
            const here = p.realm === r.id;
            const canSail = sailing && open && !here;
            return '<div class="et-realm' + (here ? ' here' : '') + (open ? '' : ' locked') + '"'
                + (canSail ? ' data-a="travel" data-x="' + esc(r.id) + '" tabindex="0" role="button"' : '') + '>'
                + '<b>' + esc(r.name) + '</b><i>' + r.depth[0] + '–' + r.depth[1] + ' m</i>'
                + '<span>' + esc(r.long) + '</span>'
                + '<span>' + esc(r.hazard.name) + ' — ' + esc(r.hazard.text) + '</span>'
                + '<span>' + lordsIn(g, r.id).length + ' drowned lords here</span>'
                + (here ? '<span>you are here</span>' : canSail ? '<span>the hauler will take you</span>' : open ? '' : '<span>you have not been given the way down</span>')
                + '</div>';
        }).join('') + '</div>';
    }

    function screenChart(g) {
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">the chart</div>'
            + '<div class="et-dim">what is down there. to make a crossing, go and stand at the hauler.</div>'
            + chartCards(g, false)
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    function screenBerth(g) {
        const p = g.p;
        const reachable = D.realms.filter(r => p.realms_unlocked.indexOf(r.id) >= 0 && r.id !== p.realm);
        return '<div class="et-main"><div class="et-scroll">'
            + '<canvas class="et-vignette" data-art="hauler" data-x="' + esc(p.realm) + '" width="480" height="128"></canvas>'
            + '<div class="et-h">the deep-water hauler</div>'
            + '<div class="et-dim">' + (reachable.length
                ? 'she runs on the turn of the tide. pick a berth and she will take you down.'
                : 'she is not going anywhere you can go yet. the way down is something you are given, not something you buy.') + '</div>'
            + chartCards(g, true)
            + '<div class="et-row">' + btn('screen:world', 'stay ashore') + '</div></div></div>';
    }

    function screenNemesis(g) {
        // a lord that has your blood on it is worth sending somewhere else
        const sendable = n => n.status !== 'dead' && n.status !== 'retired'
            && (n.grudge > 0 || n.memories.some(m => m.event_type === 'killed_player'));
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">the drowned admiralty</div>'
            + '<div class="et-dim">' + D.nemesisRanks.slice(1).map(r => r.slots + ' × ' + r.name).join(' · ') + '. The seats are alive.</div>'
            + '<div class="et-place"><div class="et-place-name">the courier</div>'
            + '<div class="et-place-blurb">a lord that has killed you can be sent after somebody else. it arrives on their wall'
            + ' carrying your name and whatever it learned from you. when they end it, they can send a receipt back.</div>'
            + '<div class="et-abils">' + btn('lord-recv', 'somebody sent one after me', { wide: true })
            + btn('lord-receipt', 'read a receipt', { wide: true }) + '</div></div>'
            + g.roster.slice().sort((a, b) => (b.tier - a.tier) || (b.power_index - a.power_index)).map(n =>
                '<div class="et-nem-full' + (n.status === 'dead' || n.status === 'retired' ? ' dead' : '') + '">'
                + '<b>' + esc(lordDisplayName(n)) + '</b>'
                + '<span>' + esc(n.rank) + ' · ' + esc(realmById(n.current_zone).name) + ' · lv ' + n.level + ' · power ' + n.power_index + ' · ' + esc(n.status)
                + (n.sent_by ? ' · sent by ' + esc(n.sent_by) : '') + '</span>'
                + '<i>"' + esc(n.dialogue_set.intro_encounter) + '"</i>'
                + '<div class="et-nem-traits">'
                + ['immunities', 'enrage_triggers', 'vulnerabilities', 'phobias'].map(k => (n.traits[k] || []).map(id => {
                    const t = byId(D.nemesisTraits[k] || [], id);
                    return '<span title="' + esc(t ? t.text : id) + '">' + esc(t ? t.name : id) + '</span>';
                }).join('')).join('')
                + (n.grudge ? '<span>grudge ' + n.grudge + '</span>' : '')
                + '</div>'
                + (n.memories.length ? '<i>' + esc(n.memories.slice(-3).map(m => 'day ' + m.timestamp_game_day + ': ' + m.detail).join(' — ')) + '</i>' : '')
                + (sendable(n) ? '<div class="et-row">' + btn('lord-send', 'send it after somebody', { arg: n.nemesis_id }) + '</div>' : '')
                + (n.sent_by && n.status === 'dead' ? '<div class="et-row">' + btn('lord-receipt-out', 'send the receipt back', { arg: n.nemesis_id }) + '</div>' : '')
                + '</div>').join('')
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    function screenCodex(g) {
        const p = g.p;
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">codex <span class="et-dim">' + p.codex.length + ' of ' + D.codex.length + '</span></div>'
            + D.codex.map(c => p.codex.indexOf(c.id) >= 0
                ? '<details class="et-entry"><summary>' + esc(c.title) + '</summary><pre>' + esc(c.text) + '</pre></details>'
                : '<div class="et-entry et-dim">— unread —</div>').join('')
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    function screenFactions(g) {
        const p = g.p;
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">the guilds of the rigs</div>'
            + Object.keys(D.factions).map(k => {
                const f = D.factions[k];
                return '<div class="et-guild"><b>' + esc(f.name) + '</b><em>' + esc(f.leader) + ' · ' + esc(f.seat) + '</em>'
                    + '<p>' + esc(f.blurb) + '</p><i>"' + esc(f.creed) + '"</i>'
                    + '<u>' + esc(f.perk) + ' · standing ' + p.faction_reputation[k] + (f.hates ? ' · will not have ' + esc(D.factions[f.hates].short) : '') + '</u>'
                    + (p.faction === k ? '<div class="et-dim">you signed here.</div>' : '') + '</div>';
            }).join('')
            + '<div class="et-row">' + btn('screen:world', 'back') + '</div></div></div>';
    }

    // how long ago the run was last written down, in words
    function savedText(g, long) {
        if (!g.savedAt) return long ? 'not saved yet.' : 'not saved';
        const mins = Math.floor((Date.now() - g.savedAt) / 60000);
        const ago = mins < 1 ? 'just now' : mins < 60 ? mins + ' min ago' : Math.floor(mins / 60) + ' h ago';
        return long ? 'saved ' + ago + '. the run also saves itself after fights, crossings and sleeps, and when you close the window.' : 'saved ' + ago;
    }

    const KEY_HELP = [
        ['arrows / wasd', 'walk'], ['space', 'look, talk, open; next line'], ['esc', 'menu, or back'],
        ['1 – 9', 'the numbered buttons: fight moves, answers, choices'], ['enter', 'go on after a fight'],
        ['c k i m', 'character, skills, gear, chart'], ['o u n', 'codex, guilds, admiralty'],
        ['space (hold)', 'reel a fish in'], ['space', 'pull the iron, strike the anvil']
    ];

    function screenMenu(g) {
        const p = g.p;
        return '<div class="et-main"><div class="et-scroll"><div class="et-h">paused <span class="et-dim">day ' + p.world_state.current_day + '</span></div>'
            + '<div class="et-abils et-keyed">'
            + btn('menu', 'back to the game') + btn('save-now', 'save now') + btn('sound', muted() ? 'sound: off' : 'sound: on')
            + btn('export', 'export save') + btn('import', 'import a save string') + btn('newgame', 'abandon this run')
            + '</div>'
            + '<div class="et-dim">' + savedText(g, true) + '</div>'
            + '<div class="et-h4">how to play</div>'
            + '<div class="et-lore" style="font-size:14px">walk the rigs, talk to people, and take the boat out to dive a wreck. each wreck is rooms of fights, finds and rests; a boss waits at the bottom. '
            + 'the forge makes gear from what you bring up, the water gives fish and coin. the drowned admiralty remembers who killed you and who ran.</div>'
            + '<div class="et-h4">keys</div>'
            + '<div class="et-keys">' + KEY_HELP.map(k => '<kbd>' + esc(k[0]) + '</kbd><span>' + esc(k[1]) + '</span>').join('') + '</div>'
            + '</div></div>';
    }

    function toolBar(g) {
        const p = g.p;
        const where = g.dungeon ? 'wreck · floor ' + dungeonFloor(g.dungeon) + '/' + g.dungeon.floors : realmById(p.realm).name;
        return '<div class="et-tools">'
            + '<div class="et-tools-where">' + esc(where) + ' <span>· lv ' + p.level + ' · ' + p.coin + ' coin</span></div>'
            + '<span class="et-saved' + (g.savedAt && Date.now() - g.savedAt < 4000 ? ' fresh' : '') + '">' + savedText(g) + '</span>'
            + '<button class="et-tool" data-a="save-now" title="save the run now">save</button>'
            + '<button class="et-tool" data-a="sound" aria-pressed="' + (!muted()) + '" title="sound for this game">' + (muted() ? 'sound off' : 'sound on') + '</button>'
            + '<button class="et-tool" data-a="menu" data-key="esc" title="pause, keys, save and help">' + (g.screen === 'menu' ? 'close' : 'menu') + '</button>'
            + '</div>';
    }

    function screenEnding(g) {
        const e = byId(D.endings, g.ended) || D.endings[0];
        const p = g.p;
        return '<div class="et-main"><div class="et-scroll et-endscreen">'
            + '<canvas class="et-vignette" data-art="ending" data-x="' + esc(e.id) + '" width="480" height="176"></canvas>'
            + '<div class="et-title">' + esc(e.name) + '</div>'
            + '<div class="et-endtext">' + esc(e.text) + '</div>'
            + '<div class="et-dim">day ' + p.world_state.current_day + ' · level ' + p.level + ' · ' + p.stats.kills + ' kills · ' + p.stats.deaths + ' deaths · ' + p.stats.landed + ' landed · ' + p.codex.length + '/' + D.codex.length + ' codex · ' + p.stats.lords_ended + ' lords ended for good</div>'
            + '<div class="et-row">' + btn('newgame', 'begin again', { wide: true }) + '</div></div></div>';
    }

    // ---------- drawn scenes ----------
    // Small pictures over the screens that used to be text only. Each is
    // painted once per render at half size and doubled, so it sits with
    // the pixel art of the overworld; what is in it is picked from a hash of
    // the thing it illustrates, so the same event always looks the same.
    function hashStr(t) {
        let h = 2166136261;
        t = String(t);
        for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }
    const SKY = [
        ['#3a2420', '#7a4630', '#d08a4a'],     // the rust shallows: a sore orange dusk
        ['#10282c', '#1f4c4c', '#5a9a8a'],     // the reefs: green water-light
        ['#081521', '#11283a', '#2f5670'],     // the trench: cold blue
        ['#08060d', '#1a1026', '#4a2f5a']      // the abyss: no sky at all
    ];
    function paintVignette(g, cv) {
        const ctx = cv.getContext('2d');
        const W = cv.width / 2, H = cv.height / 2;
        const kind = cv.getAttribute('data-art'), key = cv.getAttribute('data-x') || kind;
        const p = g.p;
        const layer = p ? Math.max(1, realmById(p.realm).layer || 1) : 1;
        let h = hashStr(kind + ':' + key);
        const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.scale(2, 2);
        const sky = kind === 'title' ? ['#0b1220', '#1d2a3c', '#c9773a'] : kind === 'ending' ? ['#141a26', '#3a3f52', '#e6be55'] : SKY[Math.min(3, layer - 1)];
        const horizon = Math.round(H * (kind === 'talk' ? 1 : 0.56));

        // sky
        const sg = ctx.createLinearGradient(0, 0, 0, horizon);
        sg.addColorStop(0, sky[0]); sg.addColorStop(0.7, sky[1]); sg.addColorStop(1, sky[2]);
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, horizon);
        if (kind !== 'talk') {
            // a few stars where there is still a sky
            ctx.fillStyle = 'rgba(255,240,210,0.7)';
            for (let i = 0; i < 18; i++) ctx.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * horizon * 0.55), 1, 1);
            // the sea, and the light of the sun that fell into it
            const seaG = ctx.createLinearGradient(0, horizon, 0, H);
            seaG.addColorStop(0, '#16303a'); seaG.addColorStop(1, '#040a10');
            ctx.fillStyle = seaG;
            ctx.fillRect(0, horizon, W, H - horizon);
            const sx = kind === 'title' ? W * 0.62 : W * (0.3 + rnd() * 0.4);
            const glow = ctx.createRadialGradient(sx, H + 6, 2, sx, H + 6, H * 0.7);
            glow.addColorStop(0, kind === 'ending' ? 'rgba(255,226,140,0.55)' : 'rgba(240,170,80,0.42)');
            glow.addColorStop(1, 'rgba(240,170,80,0)');
            ctx.fillStyle = glow;
            ctx.fillRect(0, horizon, W, H - horizon);
            // wave dashes
            for (let y = horizon + 3; y < H; y += 4) {
                ctx.fillStyle = 'rgba(190,220,220,' + (0.10 + (y - horizon) / H * 0.18).toFixed(2) + ')';
                for (let x = Math.floor(rnd() * 14); x < W; x += 10 + Math.floor(rnd() * 16)) ctx.fillRect(x, y, 3 + Math.floor(rnd() * 4), 1);
            }
        }
        const ink = '#06090c';
        const rig = (x, base, s) => {
            // a rig: legs into the water, a deck, a derrick, a lamp
            ctx.fillStyle = ink;
            ctx.fillRect(x, base - 10 * s, 2 * s, 10 * s + 6); ctx.fillRect(x + 14 * s, base - 10 * s, 2 * s, 10 * s + 6);
            ctx.fillRect(x - 3 * s, base - 12 * s, 22 * s, 3 * s);
            ctx.fillRect(x + 3 * s, base - 18 * s, 8 * s, 6 * s);
            ctx.beginPath(); ctx.moveTo(x + 12 * s, base - 12 * s); ctx.lineTo(x + 16 * s, base - 34 * s); ctx.lineTo(x + 20 * s, base - 12 * s); ctx.fill();
            ctx.fillRect(x + 16 * s, base - 34 * s, 14 * s, 1 * s);
            ctx.fillRect(x + 29 * s, base - 34 * s, 1, 8 * s);
            ctx.fillStyle = '#f0c95a';
            ctx.fillRect(x + 5 * s, base - 16 * s, s, s); ctx.fillRect(x + 8 * s, base - 16 * s, s, s);
        };
        const ribs = (x, base, n, s) => {
            // a town on the bones of something very large
            ctx.strokeStyle = '#d8cfb8'; ctx.lineWidth = 1.5;
            for (let i = 0; i < n; i++) {
                const cx = x + i * 9 * s, r = (14 - Math.abs(i - n / 2) * 2) * s;
                ctx.beginPath(); ctx.arc(cx, base, r, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
            }
            ctx.fillStyle = ink;
            ctx.fillRect(x - 10 * s, base - 2, n * 9 * s + 14 * s, 4);
            ctx.fillStyle = '#f0c95a';
            for (let i = 0; i < n; i += 2) ctx.fillRect(x + i * 9 * s, base - 6, 1, 1);
        };
        const boat = (x, base) => {
            ctx.fillStyle = ink;
            ctx.beginPath(); ctx.moveTo(x, base - 3); ctx.lineTo(x + 22, base - 3); ctx.lineTo(x + 18, base + 2); ctx.lineTo(x + 4, base + 2); ctx.fill();
            ctx.fillRect(x + 10, base - 14, 1, 11);
            ctx.fillRect(x + 14, base - 8, 3, 5);
            ctx.fillStyle = '#f0c95a'; ctx.fillRect(x + 11, base - 13, 1, 1);
            ctx.strokeStyle = 'rgba(220,220,200,0.6)'; ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.moveTo(x + 22, base - 3); ctx.lineTo(x + 30, base + 14); ctx.stroke();
        };
        const wreck = (x, base) => {
            ctx.fillStyle = ink;
            ctx.save(); ctx.translate(x, base); ctx.rotate(-0.22);
            ctx.fillRect(-26, -6, 52, 8); ctx.fillRect(-6, -26, 2, 20); ctx.fillRect(10, -18, 2, 12); ctx.fillRect(-20, -12, 12, 6);
            ctx.restore();
        };
        const buoy = (x, base) => {
            ctx.fillStyle = ink;
            ctx.fillRect(x - 4, base - 4, 8, 6); ctx.fillRect(x - 1, base - 16, 2, 12); ctx.fillRect(x - 3, base - 18, 6, 3);
            const lg = ctx.createRadialGradient(x, base - 17, 1, x, base - 17, 14);
            lg.addColorStop(0, 'rgba(255,220,140,0.85)'); lg.addColorStop(1, 'rgba(255,220,140,0)');
            ctx.fillStyle = lg; ctx.fillRect(x - 14, base - 31, 28, 28);
        };
        const hauler = (x, base) => {
            ctx.fillStyle = ink;
            ctx.beginPath(); ctx.moveTo(x, base - 6); ctx.lineTo(x + 120, base - 6); ctx.lineTo(x + 112, base + 4); ctx.lineTo(x + 8, base + 4); ctx.fill();
            ctx.fillRect(x + 70, base - 22, 30, 16); ctx.fillRect(x + 80, base - 36, 8, 14); ctx.fillRect(x + 20, base - 30, 2, 24);
            ctx.fillRect(x + 22, base - 30, 30, 1);
            ctx.fillStyle = '#f0c95a';
            for (let i = 0; i < 5; i++) ctx.fillRect(x + 73 + i * 5, base - 17, 2, 2);
            ctx.fillStyle = 'rgba(200,200,190,0.35)';
            ctx.fillRect(x + 82, base - 44, 4, 6); ctx.fillRect(x + 86, base - 52, 5, 6);
        };

        if (kind === 'title') {
            rig(26, horizon + 2, 2);
            ribs(W - 86, horizon + 1, 8, 1);
            boat(Math.round(W * 0.44), horizon + 10);
            // the line, going down into the light
            ctx.strokeStyle = 'rgba(240,201,90,0.55)'; ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(W * 0.44 + 30, horizon + 24); ctx.lineTo(W * 0.6, H - 4); ctx.stroke();
        } else if (kind === 'ending') {
            rig(20, horizon + 2, 1.5);
            ribs(W - 70, horizon + 1, 6, 1);
            boat(Math.round(W * 0.5), horizon + 8);
        } else if (kind === 'hauler') {
            rig(14, horizon + 2, 1);
            hauler(Math.round(W * 0.36), horizon + 4);
        } else if (kind === 'event') {
            const pickN = Math.floor(rnd() * 4);
            if (pickN === 0) wreck(Math.round(W * (0.35 + rnd() * 0.3)), horizon + 4);
            else if (pickN === 1) buoy(Math.round(W * (0.3 + rnd() * 0.4)), horizon + 6);
            else if (pickN === 2) ribs(Math.round(W * 0.25), horizon + 1, 6 + Math.floor(rnd() * 4), 1);
            else rig(Math.round(W * (0.2 + rnd() * 0.5)), horizon + 2, 1.5);
            boat(Math.round(W * (rnd() < 0.5 ? 0.08 : 0.78)), horizon + 12);
        } else if (kind === 'talk') {
            // a lamp-lit cabin: planks, a porthole of the sea, a lamp, them
            ctx.fillStyle = '#1c140e'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#2a1e14';
            for (let y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 6);
            ctx.fillStyle = '#120d09';
            for (let y = 0; y < H; y += 8) ctx.fillRect(Math.floor(rnd() * W), y, 1, 6);
            const px = Math.round(W * 0.72), py = Math.round(H * 0.42);
            ctx.fillStyle = '#5a4a36'; ctx.beginPath(); ctx.arc(px, py, 15, 0, Math.PI * 2); ctx.fill();
            const pg = ctx.createLinearGradient(0, py - 12, 0, py + 12);
            pg.addColorStop(0, SKY[Math.min(3, layer - 1)][1]); pg.addColorStop(0.5, SKY[Math.min(3, layer - 1)][2]); pg.addColorStop(0.55, '#16303a'); pg.addColorStop(1, '#06101a');
            ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 12, 0, Math.PI * 2); ctx.fill();
            const lx = Math.round(W * 0.16);
            const lg = ctx.createRadialGradient(lx, 20, 2, lx, 20, 70);
            lg.addColorStop(0, 'rgba(255,200,110,0.45)'); lg.addColorStop(1, 'rgba(255,200,110,0)');
            ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = ink; ctx.fillRect(lx, 0, 1, 12); ctx.fillRect(lx - 3, 12, 7, 2);
            ctx.fillStyle = '#ffd98a'; ctx.fillRect(lx - 2, 14, 5, 5);
            ctx.fillStyle = ink; ctx.fillRect(lx - 3, 19, 7, 1);
            const spr = /^npc_|^arch_/.test(key) ? key : ['npc_smith', 'npc_dredger', 'npc_inquisitor'][hashStr(key) % 3];
            ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(W * 0.42, H - 4, 26, 4, 0, 0, Math.PI * 2); ctx.fill();
            if (SPR && SPR.draw) SPR.draw(ctx, spr, Math.round(W * 0.42) - 16, H - 4 - 48, { scale: 3 });
        }
        // a thin frame, lamp-gold
        ctx.restore();
        ctx.strokeStyle = 'rgba(230,190,85,0.35)';
        ctx.strokeRect(0.5, 0.5, cv.width - 1, cv.height - 1);
    }

    // ---------- canvas ----------
    function drawAngling(g) {
        const cv = g.body && g.body.querySelector('#et-canvas');
        if (!cv || !g.angling) return;
        const c = cv.getContext('2d'), s = g.angling, W = cv.width, H = cv.height;
        const still = document.documentElement.classList.contains('no-motion');
        const grad = c.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#16303a'); grad.addColorStop(1, '#03070b');
        c.fillStyle = grad; c.fillRect(0, 0, W, H);
        const band = s.tension > TENSION_GREEN[1] ? 'hot' : s.tension < TENSION_GREEN[0] ? 'slack' : 'good';
        const col = band === 'hot' ? '#e0584a' : band === 'slack' ? '#6fa8d8' : '#7fd07f';

        // tension gauge with the green band marked
        const bx = 24, by = 34, bw = W - 48, bh = 26;
        c.font = 'bold 15px Tahoma, Verdana, sans-serif';
        c.fillStyle = '#f4eedf';
        c.fillText('line tension ' + Math.round(s.tension), bx, by - 10);
        c.fillStyle = col;
        const call = band === 'hot' ? 'too tight — let go' : band === 'slack' ? 'too slack — it rests' : 'in the band — it tires';
        c.fillText(call, bx + bw - c.measureText(call).width, by - 10);
        c.fillStyle = '#0a1319'; c.fillRect(bx, by, bw, bh);
        c.fillStyle = 'rgba(90,190,110,0.32)';
        c.fillRect(bx + bw * (TENSION_GREEN[0] / TENSION_MAX), by, bw * ((TENSION_GREEN[1] - TENSION_GREEN[0]) / TENSION_MAX), bh);
        const t = clamp(s.tension / TENSION_MAX, 0, 1);
        c.fillStyle = col;
        c.fillRect(bx, by + 6, bw * t, bh - 12);
        c.fillStyle = '#fff'; c.fillRect(bx + bw * t - 1, by - 3, 3, bh + 6);
        c.strokeStyle = '#e0584a'; c.lineWidth = 2; c.beginPath(); c.moveTo(bx + bw, by - 5); c.lineTo(bx + bw, by + bh + 5); c.stroke(); c.lineWidth = 1;

        // the fish's stamina
        const sy = by + bh + 34;
        c.font = '14px Tahoma, Verdana, sans-serif';
        c.fillStyle = '#edc3d4';
        c.fillText('its stamina ' + Math.round(s.stamina) + ' / ' + s.max_stamina, bx, sy - 8);
        c.fillStyle = '#0a1319'; c.fillRect(bx, sy, bw, 14);
        c.fillStyle = '#b06a8a';
        c.fillRect(bx, sy, bw * clamp(s.stamina / s.max_stamina, 0, 1), 14);

        // under the surface: the line runs down to the fish, which comes
        // nearer as it tires and thrashes when it runs
        const surf = sy + 36;
        c.fillStyle = 'rgba(190,220,220,0.25)';
        for (let x = (s.ticks || 0) % 12; x < W; x += 12) c.fillRect(x, surf, 6, 1);
        const tired = 1 - clamp(s.stamina / s.max_stamina, 0, 1);
        const wob = still ? 0 : Math.sin((s.ticks || 0) * (s.burst > 0 ? 0.9 : 0.25)) * (s.burst > 0 ? 9 : 4);
        const fx = W - 70 - tired * (W - 190), fy = H - 52 + wob;
        c.strokeStyle = col; c.lineWidth = band === 'hot' ? 2 : 1;
        c.beginPath(); c.moveTo(40, surf - 12);
        c.quadraticCurveTo((40 + fx) / 2, band === 'slack' ? fy + 30 : (surf + fy) / 2, fx - 14, fy);
        c.stroke(); c.lineWidth = 1;
        c.fillStyle = '#c2d0bc'; c.fillRect(22, surf - 14, 3, 14); c.fillRect(25, surf - 14, 16, 2);
        c.fillStyle = s.burst > 0 ? '#e0a0b8' : '#8a5a72';
        c.beginPath(); c.ellipse(fx, fy, 22, 9, 0, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.moveTo(fx + 18, fy); c.lineTo(fx + 34, fy - 10 - wob * 0.5); c.lineTo(fx + 34, fy + 10 + wob * 0.5); c.fill();
        c.fillStyle = '#fff'; c.fillRect(fx - 13, fy - 3, 3, 3);

        c.font = '14px Tahoma, Verdana, sans-serif';
        c.fillStyle = s.holding ? '#f0c95a' : '#c2d0bc';
        c.fillText(s.holding ? 'reeling' : 'slack', bx, H - 14);
        c.fillStyle = '#c2d0bc';
        const gear = 'rod ' + s.rod + ' · reel ' + s.reel + ' · pull ' + s.pull;
        c.fillText(gear, W - bx - c.measureText(gear).width, H - 14);
        if (s.burst > 0) {
            c.fillStyle = 'rgba(224,88,74,' + (0.10 + 0.08 * Math.sin((s.ticks || 0) * 0.4)) + ')';
            c.fillRect(0, 0, W, H);
            c.font = 'bold 16px Tahoma, Verdana, sans-serif';
            c.fillStyle = '#ffd0dc';
            c.fillText('it is running!', W / 2 - 50, surf + 26);
        }
    }

    function drawForge(g) {
        const cv = g.body && g.body.querySelector('#et-canvas');
        if (!cv || !g.forge) return;
        const c = cv.getContext('2d'), f = g.forge, W = cv.width, H = cv.height;
        const bg = c.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#1c120c'); bg.addColorStop(1, '#0a0604');
        c.fillStyle = bg; c.fillRect(0, 0, W, H);
        const bx = 28, bw = W - 56, bh = 30;
        const glowA = f.phase === 'heat' ? clamp(f.temp / (f.window[1] * 1.2), 0, 1) : 0.4;
        const glow = c.createRadialGradient(W / 2, H, 10, W / 2, H, H * 0.9);
        glow.addColorStop(0, 'rgba(230,120,40,' + (0.35 * glowA).toFixed(2) + ')'); glow.addColorStop(1, 'rgba(230,120,40,0)');
        c.fillStyle = glow; c.fillRect(0, 0, W, H);

        // the anvil, with the work on it
        const ax = W / 2, ay = H - 54;
        c.fillStyle = '#2b2f33';
        c.fillRect(ax - 70, ay, 140, 14); c.beginPath(); c.moveTo(ax - 70, ay); c.lineTo(ax - 100, ay + 4); c.lineTo(ax - 70, ay + 10); c.fill();
        c.fillRect(ax - 30, ay + 14, 60, 18); c.fillRect(ax - 50, ay + 32, 100, 10);
        const hot = f.phase === 'heat' ? clamp(f.temp / f.window[1], 0, 1.2) : 0.8;
        c.fillStyle = hot > 0.9 ? '#ffd27a' : hot > 0.6 ? '#e8742a' : hot > 0.3 ? '#a8381c' : '#4a3a30';
        c.fillRect(ax - 44, ay - 6, 88, 6);

        c.font = 'bold 15px Tahoma, Verdana, sans-serif';
        if (f.phase === 'heat') {
            const by = 74, span = f.window[1] * 1.35;
            c.fillStyle = '#f4eedf';
            c.fillText(Math.round(f.temp) + '°C', bx, by - 14);
            const inBand = f.temp >= f.window[0] && f.temp <= f.window[1];
            const call = inBand ? 'now!' : f.temp < f.window[0] ? 'heating…' : 'over-worked — pull';
            c.fillStyle = inBand ? '#a6dca0' : f.temp > f.window[1] ? '#f29a8c' : '#c2d0bc';
            c.fillText(call, bx + bw - c.measureText(call).width, by - 14);
            c.fillStyle = '#1a1310'; c.fillRect(bx, by, bw, bh);
            c.fillStyle = 'rgba(230,190,85,0.38)';
            c.fillRect(bx + bw * (f.window[0] / span), by - 6, bw * ((f.window[1] - f.window[0]) / span), bh + 12);
            const hg = c.createLinearGradient(bx, 0, bx + bw, 0);
            hg.addColorStop(0, '#3a1a10'); hg.addColorStop(0.55, '#c9622a'); hg.addColorStop(1, '#fff3c4');
            c.fillStyle = hg; c.fillRect(bx, by + 4, bw * clamp(f.temp / span, 0, 1), bh - 8);
            c.font = '14px Tahoma, Verdana, sans-serif';
            c.fillStyle = '#e6be55';
            c.fillText('band ' + f.window[0] + '–' + f.window[1] + '°C', bx, by + bh + 22);
        } else {
            const by = 84;
            c.fillStyle = '#f4eedf';
            c.fillText('strike ' + Math.min(3, f.strike + 1) + ' of 3', bx, by - 16);
            if (f.heatCall) {
                c.fillStyle = f.heatCall === 'good heat' ? '#a6dca0' : '#f29a8c';
                c.fillText(f.heatCall + (f.pulledAt ? ' (' + f.pulledAt + '°C)' : ''), bx + bw - c.measureText(f.heatCall + (f.pulledAt ? ' (' + f.pulledAt + '°C)' : '')).width, by - 16);
            }
            c.fillStyle = '#1a1310'; c.fillRect(bx, by, bw, bh);
            c.fillStyle = 'rgba(111,168,216,0.45)';
            c.fillRect(bx + bw * f.sweet[0], by, bw * (f.sweet[1] - f.sweet[0]), bh);
            c.fillStyle = '#f0d98a';
            c.fillRect(bx + bw * f.marker - 3, by - 10, 6, bh + 20);
            // what the strikes so far came out as
            const RES = { clean: '#a6dca0', close: '#e6be55', off: '#f29a8c' };
            c.font = '14px Tahoma, Verdana, sans-serif';
            for (let i = 0; i < 3; i++) {
                const r = f.results[i];
                const x = bx + i * 92, y = by + bh + 16;
                c.fillStyle = r ? RES[r] : '#3a2e26';
                c.fillRect(x, y, 84, 22);
                c.fillStyle = r ? '#0a0604' : '#8a7a6a';
                c.fillText(r || '—', x + 8, y + 16);
            }
        }
        // sparks off the last blow
        if (f.flash > 0) {
            const ok = f.phase === 'strike' && f.results.length ? f.results[f.results.length - 1] === 'clean' : f.heatCall === 'good heat';
            c.fillStyle = ok ? '#ffe9a0' : '#e8742a';
            for (let i = 0; i < 14; i++) {
                const a = (i / 14) * Math.PI - Math.PI, r = (15 - f.flash) * 5 + (i % 3) * 4;
                c.fillRect(ax + Math.cos(a) * r, ay - 6 + Math.sin(a) * r * 0.7, 3, 3);
            }
            f.flash--;
        }
    }

    function ensureLoop(g) {
        if (g.raf) return;
        const step = () => {
            g.raf = 0;
            if (!g.open) return;
            if (g.screen === 'angling' && g.angling) { anglingStep(g); drawAngling(g); }
            else if (g.screen === 'forge' && g.forge) { forgeStep(g); drawForge(g); }
            else if (g.screen === 'world' && g.world) {
                const before = g.screen;
                worldTick(g);
                if (g.screen !== before) { render(g); return; }
                drawWorld(g);
            }
            else if (g.screen === 'combat' && g.fight) { drawBattle(g); }
            else return;
            g.raf = requestAnimationFrame(step);
        };
        g.raf = requestAnimationFrame(step);
    }

    // ---------- render ----------
    const SCREENS = {
        // the overworld replaces the hub menu: everything the buttons used
        // to do is a thing you walk up to and press a key at
        create: screenCreate, world: screenWorld,
        combat: screenCombat,
        angling: screenAngling, forge: screenForge, forge_done: screenForgeDone,
        forge_pick: screenForgePick, event: screenEvent, dialogue: screenDialogue,
        sheet: screenSheet, skills: screenSkills, gear: screenGear, chart: screenChart, berth: screenBerth,
        codex: screenCodex, factions: screenFactions, nemesis: screenNemesis, ending: screenEnding
    };
    SCREENS.angling_pick = screenAnglingPick;
    SCREENS.menu = screenMenu;

    function render(g) {
        if (!g.body) return;
        const fn = SCREENS[g.screen] || screenWorld;
        const withSide = g.screen !== 'create' && g.screen !== 'ending';
        // keep the reader's place: a re-render inside the same screen should
        // not throw the panel back to the top
        const scroller = g.body.querySelector('.et-main > .et-scroll');
        const keep = scroller && g.renderedScreen === g.screen ? scroller.scrollTop : 0;
        g.body.innerHTML = '<div class="et-body">' + (withSide && g.p ? toolBar(g) : '') + '<div class="et-two">' + (withSide ? sideBar(g) : '') + fn(g) + '</div></div>';
        // a new screen starts at its top, in the window as well as the panel
        // (on a phone it is the window that scrolls)
        if (g.renderedScreen !== g.screen) for (let el = g.body; el && el !== g.win.parentElement; el = el.parentElement) if (el.scrollTop) el.scrollTop = 0;
        g.renderedScreen = g.screen;
        if (keep) { const sc = g.body.querySelector('.et-main > .et-scroll'); if (sc) sc.scrollTop = keep; }
        // number what can be numbered, so 1-9 presses it; the number is drawn
        // by css from the attribute and never becomes part of the label
        g.body.querySelectorAll('.et-keyed').forEach(box => {
            let n = 0;
            box.querySelectorAll(':scope > [data-a]').forEach(el => { if (n < 9 && !el.hasAttribute('data-key')) el.setAttribute('data-key', String(++n)); });
        });
        g.body.querySelectorAll('.et-main [data-a="screen:world"]:not([data-key])').forEach(el => el.setAttribute('data-key', 'esc'));
        g.body.querySelectorAll('canvas[data-art]').forEach(cv => paintVignette(g, cv));
        if (['angling', 'forge', 'world', 'combat'].indexOf(g.screen) >= 0) ensureLoop(g);
        // render() replaces the whole body, so the pad goes with it and has
        // to be put back — and only on the screen that walks
        if (g.refreshPad) g.refreshPad();
        if (window.FX && FX.on() && withSide) {
            const els = g.body.querySelectorAll('.et-main .et-btn');
            if (els.length) FX.reveal(els, { each: 0.02, duration: 140 });
        }
    }

    // ---------- input ----------
    function onClick(g, e) {
        const holder = e.target.closest('[data-a]');
        if (!holder) return;
        const a = holder.getAttribute('data-a');
        const x = holder.getAttribute('data-x');
        const p = g.p;

        if (a.indexOf('screen:') === 0) {
            const target = a.slice(7);
            g.screen = target === 'angling' ? 'angling_pick' : target;
            sound('click');
            return render(g);
        }
        switch (a) {
            case 'cre+': syncCreate(g); g.create.attributes[x]++; return render(g);
            case 'cre-': syncCreate(g); g.create.attributes[x]--; return render(g);
            case 'create': return startNewGame(g);
            case 'build': {
                const b = BUILDS.find(bd => bd.id === x);
                if (!b) return;
                syncCreate(g);
                for (const at of D.attributes) g.create.attributes[at.id] = ATTR_START + (b.add[at.id] || 0);
                sound('click');
                render(g);
                const go = g.body.querySelector('[data-a="create"]');
                if (go && go.focus) go.focus();
                return;
            }
            case 'menu': return toggleMenu(g);
            case 'save-now': {
                const ok = save(g);
                log(g, ok ? 'saved.' : 'the save did not take: ' + (saves.lastError || 'storage is full or blocked') + '.', ok ? 'good' : 'bad');
                sound(ok ? 'ding' : 'error');
                return render(g);
            }
            case 'sound': setPref('mute', !muted()); return render(g);
            case 'newgame': return confirmNew(g);
            case 'export': return exportSave(g);
            case 'import': return importSave(g);
            case 'lord-send': return sendLord(g, x);
            case 'lord-recv': return receiveLordPrompt(g);
            case 'lord-receipt': return readReceiptPrompt(g);
            case 'lord-receipt-out': return sendReceipt(g, x);
            case 'story': return startDialogue(g, x);
            case 'say': return chooseOption(g, parseInt(x, 10));
            case 'event': return resolveEvent(g, parseInt(x, 10));
            case 'voyage': return startVoyage(g);
            case 'cast': return startAngling(g, x);
            case 'cut': g.angling.over = true; g.angling.result = 'snapped'; return anglingEnd(g);
            case 'leave': return leaveDungeon(g);
            case 'rest': return rest(g);
            case 'forge': return startForge(g, x);
            case 'forge-hit': return forgeInput(g);
            case 'travel': return travel(g, x);
            case 'attr': return spendAttribute(g, x);
            case 'skill-up': return spendSkill(g, x);
            case 'strike': case 'guard': case 'flee': case 'harpoon': case 'flare': return playerAction(g, a);
            case 'target': return playerAction(g, 'target', x);
            case 'skill': return playerAction(g, 'skill', x);
            case 'fight-done': return endFight(g);
            case 'equip': {
                const it = p.inventory.find(i => i.item_id === x) || (g.lastForged && g.lastForged.item_id === x ? g.lastForged : null);
                if (it) { if (p.inventory.indexOf(it) < 0) p.inventory.push(it); equip(g, it); save(g); }
                if (g.screen === 'forge_done') g.screen = 'world';
                return render(g);
            }
            case 'consume': {
                const idx = p.inventory.findIndex(i => i.item_id === x);
                if (idx >= 0) {
                    const it = p.inventory[idx];
                    const c = it.consumable || {};
                    if (c.hp) p.vitals.hp = Math.min(p.vitals.max_hp, p.vitals.hp + c.hp);
                    if (c.stamina) p.vitals.stamina = Math.min(p.vitals.max_stamina, p.vitals.stamina + c.stamina);
                    if (c.marrow) p.vitals.marrow_mana = Math.min(p.vitals.max_marrow_mana, p.vitals.marrow_mana + c.marrow);
                    if (c.sanity) p.vitals.sanity = clamp(p.vitals.sanity + c.sanity, 0, p.vitals.max_sanity);
                    if (c.empowerRandomSkill) {
                        const learned = Object.keys(p.skills).filter(k => p.skills[k] > 0 && p.skills[k] < 5);
                        if (learned.length) { const k = pick(g.rng, learned); p.skills[k]++; log(g, 'something in it knows ' + skillNode(k).name + ' better than you do. Rank ' + p.skills[k] + '.', 'good'); }
                    }
                    p.inventory.splice(idx, 1);
                    log(g, 'you eat the ' + it.name + '.', 'good');
                    save(g);
                }
                return render(g);
            }
            case 'socket': return socketRune(g, parseInt(x, 10));
        }
    }

    // the menu is a pause: whatever was running stops drawing and ticking
    // until you come back to exactly where you were
    function toggleMenu(g) {
        if (!g.p) return;
        if (g.screen === 'menu') g.screen = g.menuFrom && SCREENS[g.menuFrom] ? g.menuFrom : 'world';
        else { g.menuFrom = g.screen; if (g.angling) g.angling.holding = false; g.screen = 'menu'; }
        sound('click');
        render(g);
    }

    function syncCreate(g) {
        if (!g.body || !g.create) return;
        const n = g.body.querySelector('#et-name'), s = g.body.querySelector('#et-seed');
        if (n) g.create.name = n.value;
        if (s) g.create.seed = s.value;
    }

    function rest(g) {
        const p = g.p;
        advanceDay(g, 1);
        p.vitals.hp = Math.min(p.vitals.max_hp, p.vitals.hp + Math.round(p.vitals.max_hp * 0.5));
        p.vitals.stamina = p.vitals.max_stamina;
        p.vitals.marrow_mana = p.vitals.max_marrow_mana;
        p.vitals.sanity = Math.min(p.vitals.max_sanity, p.vitals.sanity + 15);
        log(g, 'you sleep until the tide turns. It is ' + (isBlackTide(p) ? 'black tide' : 'daylight, of a kind') + '.', 'good');
        const ambusher = rollAmbush(g, p.realm);
        if (ambusher) {
            log(g, ambusher.dialogue_set.intro_encounter, 'bad');
            return startFight(g, [lordToFoe(ambusher)], 'ambush');
        }
        save(g);
        render(g);
    }

    function travel(g, realmId) {
        const p = g.p;
        if (p.realms_unlocked.indexOf(realmId) < 0) return;
        p.realm = realmId;
        p.world_state.current_realm = realmId;
        advanceDay(g, 1);
        log(g, 'you make the crossing to ' + realmById(realmId).name + '.');
        // land first: whatever is waiting is waiting on the far side, and
        // when the fight ends the map under you is the one you sailed to
        enterWorld(g, W.REALM_MAP[realmId]);
        save(g);
        const ambusher = rollAmbush(g, realmId);
        if (ambusher) {
            log(g, ambusher.dialogue_set.intro_encounter, 'bad');
            return startFight(g, [lordToFoe(ambusher)], 'ambush');
        }
        render(g);
    }

    function spendAttribute(g, id) {
        const p = g.p;
        if (!p.attributes.unallocated_points) return;
        p.attributes.unallocated_points--;
        p.attributes[id]++;
        clampVitals(p);
        save(g);
        render(g);
    }
    function spendSkill(g, nodeId) {
        const p = g.p, node = skillNode(nodeId);
        if (!node || !p.skill_points || rankOf(p, nodeId) >= node.maxRank || !tierUnlocked(p, node.tier)) return;
        p.skill_points--;
        p.skills[nodeId] = rankOf(p, nodeId) + 1;
        log(g, node.name + ' rank ' + p.skills[nodeId] + '.', 'good');
        save(g);
        render(g);
    }
    function socketRune(g, runeIdx) {
        const p = g.p;
        const sel = g.body.querySelector('select[data-rune="' + runeIdx + '"]');
        if (!sel) return;
        const all = p.inventory.concat(SLOTS.map(s => p.equipment[s]).filter(Boolean));
        const item = all.find(i => i.item_id === sel.value);
        const runeId = p.runes[runeIdx];
        if (!item || !runeId) return;
        const socket = (item.sockets || []).find(s => !s.gem_id);
        if (!socket) { log(g, 'no open socket on that.', 'warn'); return render(g); }
        const rune = runeById(runeId);
        socket.gem_id = runeId;
        socket.bonus = rune.stat + ' +' + rune.value;
        p.runes.splice(runeIdx, 1);
        log(g, rune.name + ' set into ' + item.name + '.', 'good');
        save(g);
        render(g);
    }

    function exportSave(g) {
        save(g);
        const s = saves.exportSaveString();
        if (!s) { log(g, 'nothing to export.', 'warn'); return render(g); }
        if (window.showRetroDialog) {
            showRetroDialog({ title: 'save string', lines: ['copy this somewhere safe. It restores the run, the admiralty and the seed.'], preview: s, okLabel: 'done' });
        } else log(g, s);
    }
    function importSave(g) {
        const s = window.prompt ? window.prompt('paste a save string') : null;
        if (!s) return;
        const doc = saves.importSaveString(s);
        if (!doc) { log(g, 'that save string did not verify: ' + (saves.lastError || 'unreadable') + '.', 'bad'); return render(g); }
        if (loadInto(g)) { g.screen = g.ended ? 'ending' : 'world'; log(g, 'save imported.', 'good'); }
        render(g);
    }
    // ---------- the courier, at the wall ----------
    function sendLord(g, id) {
        const n = lordById(g.roster, id);
        if (!n) return;
        const code = packLord(g, n);
        if (window.showRetroDialog) {
            showRetroDialog({
                title: 'send ' + lordDisplayName(n),
                lines: [
                    'give this to somebody else playing. it puts ' + lordDisplayName(n) + ' on their wall, hunting them,',
                    'with your name on it and everything it learned from you.',
                    'it stays on your wall too — you are sending a copy, not giving it away.'
                ],
                preview: code, okLabel: 'done'
            });
        } else log(g, code);
        achieve('echoes-courier');
    }

    function receiveLordPrompt(g) {
        const code = window.prompt ? window.prompt('paste the lord somebody sent you') : null;
        if (!code) return;
        const got = receiveLord(g, code);
        if (!got.ok) { log(g, got.error + '.', 'bad'); sound('error'); return render(g); }
        sound('notify');
        if (window.showRetroDialog) {
            showRetroDialog({
                title: lordDisplayName(got.lord) + ' has arrived',
                lines: [
                    got.lord.sent_by + ' sent it after you.',
                    '"' + got.lord.dialogue_set.intro_encounter + '"',
                    'it is hunting in ' + realmById(got.lord.current_zone).name + ' now. it will find you.'
                ],
                okLabel: 'good'
            });
        }
        render(g);
    }

    function sendReceipt(g, id) {
        const n = lordById(g.roster, id);
        if (!n) return;
        const code = packReceipt(g, n);
        if (window.showRetroDialog) {
            showRetroDialog({
                title: 'the receipt for ' + lordDisplayName(n),
                lines: ['send this back to ' + (n.sent_by || 'whoever sent it') + '. it tells them their lord is dead and who did it.'],
                preview: code, okLabel: 'done'
            });
        } else log(g, code);
    }

    function readReceiptPrompt(g) {
        const code = window.prompt ? window.prompt('paste a receipt') : null;
        if (!code) return;
        const got = readReceipt(g, code);
        if (!got.ok) { log(g, got.error + '.', 'bad'); sound('error'); return render(g); }
        sound('ding');
        if (window.showRetroDialog) {
            showRetroDialog({
                title: lordDisplayName(got.lord) + ' is dead',
                lines: [got.ender + ' ended it, a long way from here. it does not come back.'],
                okLabel: 'good'
            });
        }
        render(g);
    }

    function confirmNew(g) {
        const go = () => { saves.clear(); g.p = null; g.ended = null; g.roster = []; g.create = freshCreate(); g.screen = 'create'; render(g); };
        if (window.showRetroDialog) {
            showRetroDialog({ title: 'abandon the run?', lines: ['the admiralty is generated from the seed. The same seed is the same twelve captains.'], okLabel: 'abandon', cancelLabel: 'stay', onOk: go });
        } else go();
    }

    // ---------- new game ----------
    function freshCreate() {
        return {
            name: 'brine diver',
            seed: String(Math.floor(Math.random() * 4294967295) >>> 0),
            attributes: { might: ATTR_START, finesse: ATTR_START, attunement: ATTR_START, fortitude: ATTR_START, perception: ATTR_START }
        };
    }

    function startNewGame(g) {
        syncCreate(g);
        const name = (g.create.name || 'brine diver').trim().slice(0, 18) || 'brine diver';
        let seed = parseInt(g.create.seed, 10);
        if (!isFinite(seed) || seed <= 0) seed = Math.floor(Math.random() * 4294967295);
        seed = seed >>> 0;

        g.rng = makeRng(seed);
        g.lordSeq = 1; g.itemSeq = 1; g.dungeonSeq = 1;
        g.p = newProfile(name, seed);
        for (const k in g.create.attributes) g.p.attributes[k] = g.create.attributes[k];
        g.p.attributes.unallocated_points = 5 - D.attributes.reduce((s, a) => s + (g.create.attributes[a.id] - ATTR_START), 0);
        g.roster = birthAdmiralty(g);
        g.ended = null;
        g.log = [];
        g.dungeon = null;

        for (const id of ['rcp_rig_hook', 'rcp_plate_vest', 'rcp_welders_hood', 'rcp_hemp_rod', 'rcp_tar_lantern']) {
            const item = makeItem(g, recipeById(id), { rarity: rarityById('sturdy'), qualityScore: 55, forged: true });
            g.p.inventory.push(item);
            if (item.slot !== 'off_hand') equip(g, item);
        }
        clampVitals(g.p);
        g.p.vitals.hp = g.p.vitals.max_hp;
        g.p.vitals.stamina = g.p.vitals.max_stamina;
        g.p.vitals.marrow_mana = g.p.vitals.max_marrow_mana;

        log(g, 'the harpoon line comes up heavy and wrong.', 'lore');
        enterWorld(g, W.REALM_MAP[g.p.realm]);
        achieve('echoes');
        bus.emit('RUN_STARTED', { seed: seed });
        save(g);
        render(g);
    }

    // ---------- boot ----------
    let current = null;

    // the game's look ships with the game, not with the desktop's boot css
    function ensureCss() {
        let l = document.getElementById('et-css');
        if (!l) {
            l = document.createElement('link');
            l.id = 'et-css'; l.rel = 'stylesheet'; l.href = 'games/echoes/echoes.css';
            document.head.appendChild(l);
        }
        return l;
    }
    // the panel stays blank until its stylesheet is in, rather than
    // flashing up as raw text first; a sheet that never comes still shows
    function whenStyled(link, body) {
        if (link.sheet) return;
        body.style.visibility = 'hidden';
        const show = () => { body.style.visibility = ''; };
        link.addEventListener('load', show, { once: true });
        link.addEventListener('error', show, { once: true });
        setTimeout(show, 2500);
    }

    function startEchoes() {
        if (current && current.win && document.getElementById(current.win.id)) {
            current.win.style.zIndex = (parseInt(current.win.style.zIndex, 10) || 200) + 1;
            return;
        }
        const css = ensureCss();
        const { body, win } = createAppWindow('echoes of the tide', { icon: 'explore', width: 820 });
        whenStyled(css, body);
        const g = {
            body: body, win: win, open: true,
            p: null, roster: [], log: [], screen: 'create',
            fight: null, dungeon: null, angling: null, forge: null, dialogue: null, pendingEvent: null,
            rng: makeRng(1), lordSeq: 1, itemSeq: 1, dungeonSeq: 1, ended: null, raf: 0,
            create: freshCreate(), lastForged: null
        };
        current = g;

        body.addEventListener('click', e => onClick(g, e));
        const hold = down => e => {
            if (!e.target.closest('[data-a="reel"]')) return;
            e.preventDefault();
            if (g.angling) g.angling.holding = down;
        };
        body.addEventListener('pointerdown', hold(true));
        body.addEventListener('pointerup', hold(false));
        body.addEventListener('pointercancel', hold(false));
        body.addEventListener('pointerleave', hold(false));
        const WALK = {
            ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
            KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right'
        };
        // the rest of the keys only count when this is the window in front,
        // nothing is being typed, and no dialog is up
        const mine = e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return false;
            const t = e.target;
            if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return false;
            if (document.querySelector('.retro-dialog-overlay')) return false;
            const z = parseInt(win.style.zIndex, 10);
            return !(typeof topWindowZ === 'function' && isFinite(z) && z < topWindowZ());
        };
        const press = el => { if (el && !el.disabled) { el.click(); return true; } return false; };
        const SHORT = { KeyC: 'sheet', KeyK: 'skills', KeyI: 'gear', KeyM: 'chart', KeyO: 'codex', KeyU: 'factions', KeyN: 'nemesis' };
        const keyDown = e => {
            if (!g.open) return;
            const inWorld = g.screen === 'world' && g.world;
            const typing = e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
            if (inWorld && WALK[e.code] && !typing) { e.preventDefault(); g.world.held[WALK[e.code]] = true; return; }
            if (e.code === 'Space' || e.code === 'Enter') {
                if (g.screen === 'angling' && g.angling) { e.preventDefault(); g.angling.holding = true; return; }
                if (g.screen === 'forge' && g.forge) { e.preventDefault(); if (!e.repeat) { forgeInput(g); render(g); } return; }
                if (inWorld) { e.preventDefault(); worldInteract(g); return; }
                // the one obvious way on: the gold button, wherever it is
                if (e.code === 'Enter' && e.target && e.target.id === 'et-name' && g.screen === 'create') { e.preventDefault(); return startNewGame(g); }
                if (!mine(e) || e.repeat || (e.target && e.target.tagName === 'BUTTON')) return;
                const go = g.screen === 'create' ? null : body.querySelector('.et-main .et-go, .et-outcome .et-btn');
                if (go && (e.code === 'Enter' || g.screen === 'combat')) { e.preventDefault(); press(go); }
                return;
            }
            if (!mine(e) || e.repeat) return;
            if (e.code === 'Escape') {
                if (!g.p || g.screen === 'create' || g.screen === 'ending') return;
                // the desktop closes the front window on escape; inside a run
                // it means pause or back, so it stops here
                e.preventDefault();
                e.stopImmediatePropagation();
                const back = body.querySelector('.et-main [data-key="esc"]');
                if (g.screen !== 'menu' && back) return void press(back);
                return toggleMenu(g);
            }
            const digit = /^(Digit|Numpad)([1-9])$/.exec(e.code);
            if (digit) {
                const el = body.querySelector('.et-body [data-key="' + digit[2] + '"]');
                if (el) { e.preventDefault(); if (el.classList.contains('et-pattern') || el.classList.contains('et-realm') || el.classList.contains('et-build')) el.click(); else press(el); }
                return;
            }
            if (g.screen === 'angling' && e.code === 'KeyX') return void press(body.querySelector('[data-a="cut"]'));
            const to = SHORT[e.code];
            if (to && g.p && (inWorld || g.screen === to || ['sheet', 'skills', 'gear', 'chart', 'codex', 'factions', 'nemesis'].indexOf(g.screen) >= 0)) {
                e.preventDefault();
                g.screen = g.screen === to ? 'world' : to;
                sound('click');
                render(g);
            }
        };
        const keyUp = e => {
            if (!g.open) return;
            if (WALK[e.code] && g.world) g.world.held[WALK[e.code]] = false;
            if ((e.code === 'Space' || e.code === 'Enter') && g.angling) g.angling.holding = false;
        };
        // capture on window, so escape is ours before the desktop's own
        window.addEventListener('keydown', keyDown, true);
        document.addEventListener('keyup', keyUp);

        // A phone has no arrow keys, so the overworld was not merely awkward
        // there — it could not be walked at all. The pad sets the same held
        // flags the keyboard sets and calls the same interact, so there is
        // one movement path and the pad is just another way of pressing it.
        const T = window.TOUCH;
        const padFor = () => {
            if (g.pad) { g.pad.destroy(); g.pad = null; }
            if (!T || g.screen !== 'world' || !g.world) return;
            g.pad = T.pad(body.querySelector('.et-padhost'), {
                onDir: (dir, down) => {
                    if (!g.world || g.screen !== 'world') return;
                    g.world.held[dir] = down;
                },
                buttons: [
                    { label: 'A', title: 'look at what you are facing', onPress: () => { if (g.screen === 'world') worldInteract(g); } },
                    { label: '☰', title: 'the menu', onPress: () => { if (g.screen === 'world') toggleMenu(g); } }
                ]
            });
        };
        g.refreshPad = padFor;

        win._cleanup = () => {
            g.open = false;
            if (g.raf) cancelAnimationFrame(g.raf);
            if (g.pad) { g.pad.destroy(); g.pad = null; }
            window.removeEventListener('keydown', keyDown, true);
            document.removeEventListener('keyup', keyUp);
            if (g.p) save(g);
            if (current === g) current = null;
        };

        if (loadInto(g)) {
            log(g, 'day ' + g.p.world_state.current_day + ' in ' + realmById(g.p.realm).name + '.');
            if (g.ended) g.screen = 'ending';
            else if (g.dungeon) enterWorld(g, DUNGEON_MAP);
            else enterWorld(g, W.REALM_MAP[g.p.realm]);
        } else {
            g.create = freshCreate();
            g.screen = 'create';
        }
        render(g);
    }

    window.startEchoes = startEchoes;

    // the headless surface the balance run drives: everything a simulation
    // needs and nothing that touches the DOM
    window.ET_ENGINE = {
        D: D, saves: saves, bus: bus, NEMESIS_SCALE: NEMESIS_SCALE, lordById: lordById,
        makeRng: makeRng, ri: ri, pick: pick, chance: chance, clamp: clamp, weighted: weighted,
        ARMOR_K: ARMOR_K, BASE_HIT_CHANCE: BASE_HIT_CHANCE, GLANCING_WINDOW: GLANCING_WINDOW,
        GLANCING_MULTIPLIER: GLANCING_MULTIPLIER, VARIANCE: VARIANCE, CRIT_BASE_MULTIPLIER: CRIT_BASE_MULTIPLIER,
        DEPTH_SCALE: DEPTH_SCALE, ROOM_SCALE: ROOM_SCALE, VOYAGE_RAMP: VOYAGE_RAMP, voyageRamp: voyageRamp, pairChance: pairChance,
        PAIR_FLOOR: PAIR_FLOOR, PAIR_CEILING: PAIR_CEILING, LORD_REACH: LORD_REACH, NODE_WEIGHTS: NODE_WEIGHTS, AMBUSH_BASE: AMBUSH_BASE,
        AMBUSH_PER_GRUDGE: AMBUSH_PER_GRUDGE, AMBUSH_CAP: AMBUSH_CAP, TENSION_GREEN: TENSION_GREEN,
        SANITY_ILLUSION: SANITY_ILLUSION, PANIC_SKIP_CHANCE: PANIC_SKIP_CHANCE, SLOTS: SLOTS,
        XP_ANCHORS: XP_ANCHORS, xpToNext: xpToNext, LEVEL_UNLOCKS: LEVEL_UNLOCKS,
        armourMitigation: armourMitigation, computeDamage: computeDamage, resolveSwing: resolveSwing,
        elementMultiplier: elementMultiplier, skillCheck: skillCheck, sanityLoss: sanityLoss, sanityTier: sanityTier,
        maxHp: maxHp, maxStamina: maxStamina, maxMarrow: maxMarrow, armourOf: armourOf, critChance: critChance,
        critMultiplier: critMultiplier, hitRating: hitRating, dodgeRating: dodgeRating, blockValue: blockValue,
        carryCapacity: carryCapacity, itemStat: itemStat, gearStat: gearStat, allAffixes: allAffixes,
        newProfile: newProfile, makeItem: makeItem, rollRarity: rollRarity, canCraft: canCraft, craftable: craftable,
        makeLord: makeLord, birthAdmiralty: birthAdmiralty, lordToFoe: lordToFoe, refreshLordProfile: refreshLordProfile,
        promoteOnKill: promoteOnKill, tryPromote: tryPromote, lordSawYouRun: lordSawYouRun,
        lordSurvived: lordSurvived, lordDefeated: lordDefeated, ambushChance: ambushChance, rollAmbush: rollAmbush,
        foeFromTemplate: foeFromTemplate, startFight: startFight, playerAction: playerAction,
        generateDungeon: generateDungeon, dungeonNode: dungeonNode, availableNodes: availableNodes,
        pickFoeTemplate: pickFoeTemplate, applyHazard: applyHazard, gainXp: gainXp, advanceDay: advanceDay,
        anglingStep: anglingStep, rodStrengthOf: rodStrengthOf, reelSpeedOf: reelSpeedOf,
        forgeStep: forgeStep, bandFor: bandFor, dialogueBody: dialogueBody, optionAvailable: optionAvailable,
        runActions: runActions, save: save, loadInto: loadInto, log: log, clampVitals: clampVitals,
        rankOf: rankOf, skillValue: skillValue, passive: passive, tierUnlocked: tierUnlocked,
        LORD_FORMAT: LORD_FORMAT, LORD_FORMAT_VERSION: LORD_FORMAT_VERSION, RECEIPT_FORMAT: RECEIPT_FORMAT,
        packLord: packLord, unpackLord: unpackLord, receiveLord: receiveLord,
        packReceipt: packReceipt, readReceipt: readReceipt, courierText: courierText, courierSum: courierSum,
        // the map the diver is standing on, generated floors included, so a
        // test can route across one without duplicating the layout rules
        map: function () { return current && current.world ? worldMap(current) : null; },
        // a known fight against the first thing in the bestiary, on the spot,
        // so a test can check how a fight reads without walking to one
        spar: function () {
            if (!current || !current.p || current.screen !== 'world') return false;
            startFight(current, [foeFromTemplate(D.bestiary[0], 1)], 'field');
            return true;
        },
        // what the overhaul put on screen that the map snapshot does not show
        ui: function () {
            const g = current;
            if (!g) return null;
            return {
                screen: g.screen, savedAt: g.savedAt || null, muted: muted(),
                fight: g.fight ? { over: g.fight.over, result: g.fight.result, pops: g.fight.popCount || 0, round: g.fight.round } : null,
                forge: g.forge ? { phase: g.forge.phase, results: g.forge.results.slice() } : null,
                attributes: g.create ? Object.assign({}, g.create.attributes) : null
            };
        },
        // a read-only snapshot of where the diver is standing, so a test can
        // walk the overworld without guessing at frame timings
        where: function () {
            const s = current && current.world;
            if (!s) return null;
            return {
                screen: current.screen,
                dungeon: current.dungeon ? { floor: dungeonFloor(current.dungeon), floors: current.dungeon.floors } : null,
                map: s.map, x: s.x, y: s.y, dir: s.dir, steps: s.steps, walking: !!s.step,
                saying: !!s.say,
                say: s.say ? { name: s.say.name, line: s.say.lines[s.say.index] || '' } : null
            };
        }
    };
})();
