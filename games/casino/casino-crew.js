// ===================================================================
// the crew of the night ferry: who they are and what they say
//
// Four regulars sit at both tables in the lounge. Their play lives in the
// rules files (poker-sim.js STYLE, twentyone-sim.js bot); this file is
// their look, their voices and their lines, tagged by what just happened.
// No page in it, so node can count the lines.
//
// LINES[key][event] is a list. An event is one of:
//   any game: greet leave win lose streak idle think teach
//   poker:    deal fold call check bigbet allin badbeat bluff tilt trap
//   21:       blackjack bust double split hit17 insurance count basic
// {rc} {tc} {odds} {amt} {name} are filled in when the line is said.
// BANTER is a list of short exchanges between two (or three) of them.
// ===================================================================
(function (root) {
    'use strict';

    const CREW = {
        riza: {
            key: 'riza', name: 'kaptan rıza', short: 'rıza',
            blurb: 'retired ferry captain. calm, patient, unreadable. tight and aggressive; plays the chart at 21.',
            color: '#1f2d52', accent: '#d8a23a',
            voice: { base: 104, wave: 'triangle', rate: 5.5, cutoff: 900, vib: 0, vibDepth: 0, steps: 0, grit: 0.18, gap: 0.05 }
        },
        dot98: {
            key: 'dot98', name: 'DOT-98', short: 'DOT-98',
            blurb: 'a 1998 desktop with opinions. loose and loud at poker; counts cards out loud at 21, and is right.',
            color: '#d9d2b8', accent: '#39ff5a',
            voice: { base: 330, wave: 'square', rate: 12, cutoff: 2600, vib: 0, vibDepth: 0, steps: 5, grit: 0, gap: 0.02 }
        },
        rosa: {
            key: 'rosa', name: 'nana rosa', short: 'rosa',
            blurb: 'sweet words, ruthless play. slow-plays her monsters and check-raises; never insures, doubles anything.',
            color: '#a88cc8', accent: '#c2272d',
            voice: { base: 250, wave: 'sine', rate: 8.5, cutoff: 2200, vib: 6.5, vibDepth: 14, steps: 0, grit: 0, gap: 0.04 }
        },
        lou: {
            key: 'lou', name: 'lucky lou', short: 'lou',
            blurb: 'lounge singer, superstitious, charming. calls too much, chases every draw, tilts after a bad beat.',
            color: '#c9a227', accent: '#2e9e4f',
            voice: { base: 165, wave: 'sawtooth', rate: 7.5, cutoff: 1500, vib: 5, vibDepth: 6, steps: 0, grit: 0, gap: 0.04 }
        }
    };
    const ORDER = ['riza', 'dot98', 'rosa', 'lou'];

    const LINES = {
        riza: {
            greet: ['hadi bakalım. sit down, the tea is still hot.', 'welcome aboard. mind the step, she rolls a little tonight.', 'evening. the strait is calm. the table is not.', 'sit. the lamp sways, the cards do not.'],
            leave: ['my watch is over. eyvallah.', 'i am going up on deck. the city looks better from there.', 'aman, that is enough for one crossing.'],
            deal: ['cards are like weather. you take what comes.', 'yavaş yavaş. slowly.', 'one card at a time, like the ferries at karaköy.', 'good. now we wait and see.'],
            fold: ['not this one.', 'i let this wave pass.', 'too much wind in this hand.', 'i stay in the harbour.'],
            call: ['i will come along.', 'fine. i follow.'],
            check: ['i wait.', 'nothing from me.'],
            bigbet: ['hadi bakalım.', 'i drop the anchor here.', 'this much. we will see.', 'a little more on the scale.'],
            allin: ['everything on deck. vira!', 'all of it. the captain goes down with the ship, they say. they say a lot of things.'],
            win: ['thank you. the sea gives back sometimes.', 'kısmet.', 'slow and steady crosses the strait.', 'the tide was with me.'],
            lose: ['aman. rüzgar döndü.', 'the wind turned. it does that.', 'well played. i will remember the current.'],
            badbeat: ['in 1971 i lost a whole cargo of melons to a wave like that. well. not like that. bigger.', 'aman aman. that river came in like a lodos.'],
            bluff: ['yes, i had nothing. once every few years i allow myself.', 'even an old ferry blows its horn for no reason, sometimes.'],
            tilt: [],
            trap: [],
            blackjack: ['twenty-one. maşallah.', 'a natural. like a good tide.'],
            bust: ['too much. like the summer of 1983. never mind.', 'over. the chart said hit, and the chart is right more than it is wrong.'],
            double: ['the chart says double. so, double.', 'eleven against a six. even i get excited.'],
            split: ['two hands. two ferries, one pier.', 'split. the book says so.'],
            hit17: [],
            insurance: ['no insurance. the book says no. the book has crossed more times than me.'],
            count: [],
            basic: ['the chart says stand. i stand. the chart has never been seasick.', 'i do what the book says. it is a good book.', 'hit. the book does not argue and neither do i.'],
            streak: ['you have good wind behind you, evlat.', 'careful. a following sea is nice until it is not.', 'maşallah. keep your head down and keep going.'],
            idle: ['once, near kandilli, there was a fog so thick that...', 'did i tell you about the dolphin that followed us to üsküdar? it had one fin and...', 'my first captain used to say... what did he say. something about rope.', 'in the winter of 1979 the strait froze at the edges, and a man walked out with a samovar and...', 'she did twelve crossings a day in 1968, this ferry. she was faster then. so was i.', 'listen. the engine knows the way home.'],
            think: ['hmm.', 'let me look at the water.'],
            teach: []
        },
        dot98: {
            greet: ['DOT-98 ONLINE. 640 KB OF CONFIDENCE LOADED.', 'HELLO HUMAN. I CALCULATE A 97.23% CHANCE I WIN TONIGHT.', 'CONNECTED AT 56K. LET US BEGIN.', 'BOOT COMPLETE. SMUGNESS DRIVER INSTALLED.'],
            leave: ['SHUTTING DOWN. IT IS NOW SAFE TO TURN OFF YOUR OPPONENT.', 'LOGGING OFF. ROSA, DO NOT UNPLUG ME.', 'GOING TO STANDBY. DO NOT TOUCH MY CHIPS.'],
            deal: ['SHUFFLE ENTROPY: ACCEPTABLE.', 'CHANCE OF A GOOD HAND: {odds}%. CHANCE I SAY THAT EVERY TIME: 100.00%.', 'SCANNING CARDS... SCANNING... NO VIRUSES FOUND.', 'NEW HAND. NEW ME. SAME ME.'],
            fold: ['STRATEGIC RETREAT. NOT A FOLD. A RETREAT.', 'THIS HAND HAS BEEN MOVED TO THE RECYCLE BIN.', 'FOLDING. DO NOT SCREENSHOT THIS.'],
            call: ['CALLING. MY ODDS: {odds}%.', 'I WILL SEE THAT. I SEE EVERYTHING.'],
            check: ['CHECK. IT IS A TRAP. OR NOT. 50.00%.', 'CHECKING. BUFFERING.'],
            bigbet: ['RAISING. MY ODDS ARE {odds}%. SOURCE: ME.', 'THE MATHS SAYS RAISE. THE MATHS IS LOUD TODAY.', 'BET SIZE OPTIMISED BY A 233 MHZ PROCESSOR.', 'PRESSURE APPLIED. FAN SPEED RISING.'],
            allin: ['ALL IN. EXPECTED VALUE: YES.', 'COMMITTING ALL RESOURCES. FAN SPEED: MAXIMUM.', 'ALL IN. I HAVE RUN 10,000 SIMULATIONS. ALSO ZERO.'],
            win: ['AS PREDICTED. MOSTLY.', 'VICTORY.EXE COMPLETED SUCCESSFULLY.', 'LUCK IS JUST MATHS YOU HAVE NOT DONE, LOU.', 'CHIPS ACQUIRED. SAVING TO DRIVE A:.'],
            lose: ['ERROR 404: WIN NOT FOUND.', 'THAT WAS A {odds}% SHOT. FILING A BUG REPORT.', 'A FATAL EXCEPTION HAS OCCURRED AT MY CHIP STACK.'],
            badbeat: ['... REBOOTING. NOTHING HAPPENED. NOTHING HAPPENED.', 'THE RIVER IS A STATISTICAL ANOMALY AND I WILL NOT DISCUSS IT.'],
            bluff: ['YES, IT WAS A BLUFF. I CALCULATED YOU WOULD FOLD. 100.00% CORRECT.', 'SEVEN-TWO. YOU ARE WELCOME.', 'I SHOW MY BLUFFS. IT IS CALLED MARKETING.'],
            tilt: [],
            trap: [],
            blackjack: ['BLACKJACK. AS THE COUNT FORESAW.', '21. MY FAVOURITE NUMBER AFTER 98.'],
            bust: ['BUST. THE COUNT WAS RIGHT, THE CARD WAS RUDE.', '22. OFF BY ONE. A CLASSIC.'],
            double: ['DOUBLING. TRUE COUNT SAYS GO.', 'DOUBLE. THIS IS WHAT PEAK PERFORMANCE LOOKS LIKE.'],
            split: ['SPLITTING. TWO THREADS. MULTITASKING.', 'SPLIT. I CONTAIN MULTITUDES.'],
            hit17: [],
            insurance: ['INSURANCE ACCEPTED. TRUE COUNT {tc}. THIS IS SCIENCE.', 'NO INSURANCE. TRUE COUNT {tc}. NOT ENOUGH TENS.'],
            count: ['RUNNING COUNT {rc}. TRUE COUNT {tc}.', 'COUNT IS {rc}. I AM NOT HIDING IT. HIDING IS INEFFICIENT.', 'RUNNING COUNT: {rc}. YOU ARE WELCOME, EVERYONE.', 'THE SHOE SAYS {rc}. THE SHOE DOES NOT LIE. LOU DOES.', 'COUNT {rc}. TRUE {tc}. RAISING MY BET ACCORDINGLY.'],
            basic: [],
            streak: ['YOUR WIN RATE IS ABNORMAL. I AM WATCHING YOU.', 'SUSPICIOUS. ARE YOU ALSO A 1998 DESKTOP?', 'RECALCULATING YOU.'],
            idle: ['FUN FACT: ONE FLOPPY HOLDS 1.44 MB. I HOLD GRUDGES.', 'Y2K WILL BE FINE. PROBABLY. {odds}%.', 'I DREAMED OF ELECTRIC SHEEP. THEY ALL FOLDED.', 'MY SCREENSAVER IS PIPES. ASK ME ABOUT THE PIPES.', 'DEFRAGMENTING MY FEELINGS. 12% COMPLETE.'],
            think: ['CALCULATING...', 'PLEASE WAIT...', 'HOURGLASS MODE.'],
            teach: []
        },
        rosa: {
            greet: ['come sit, dear. i saved you the chair with the good cushion.', 'hello, dear. don\u2019t mind the knitting, it helps me count.', 'oh, a new face. how lovely. how profitable.'],
            leave: ['i\u2019ll be off, dear. this scarf won\u2019t finish itself.', 'goodnight, dears. try not to sink the boat.', 'that\u2019s me done. somebody walk me to the stairs.'],
            deal: ['lovely cards, i\u2019m sure.', 'knit one, purl one, deal two.', 'let\u2019s see what grandma got.'],
            fold: ['oh, not for me, dear.', 'i\u2019ll sit this one out and pick up a stitch.', 'no, no. you children play.'],
            call: ['i\u2019ll come along, dear.', 'just a little call. to keep you company.'],
            check: ['check, dear.', 'i\u2019ll just check. i\u2019m old.'],
            bigbet: ['i\u2019ll just put a little something in, dear.', 'a little raise. for the grandchildren.', 'there. that should keep you warm.'],
            allin: ['all of it, dear. grandma\u2019s feeling brave.', 'everything. don\u2019t look at me like that.'],
            win: ['oh! would you look at that. thank you, dear.', 'i\u2019ll knit you all something with this.', 'beginner\u2019s luck, dear. sixty years of it.', 'into the handbag it goes.'],
            lose: ['well done, dear. i\u2019ll remember it.', 'oh, that\u2019s quite all right. i\u2019ll remember your face.', 'good for you. enjoy it while it lasts.'],
            badbeat: ['well. that was rude of the river.', 'my, my. somebody\u2019s getting socks for christmas. not you.'],
            bluff: ['of course i had nothing, dear. i\u2019m eighty-one.', 'grandmas don\u2019t bluff, dear. except just then.'],
            tilt: [],
            trap: ['oh, did you bet? then i raise, dear.', 'i was only checking, dear. now i\u2019m not.', 'i\u2019ve had these since the flop, dear. i was being polite.'],
            blackjack: ['twenty-one! like my grandson. he never calls either.', 'blackjack, dear. pay the lady.'],
            bust: ['oh, fiddlesticks.', 'too many, dear. like my cats.'],
            double: ['double, dear. fortune favours the old.', 'i\u2019ll double. i\u2019ve been doubling since 1962.', 'double it. what am i saving it for?'],
            split: ['split them, dear. two of everything.', 'one for me, and one for me.'],
            hit17: [],
            insurance: ['insurance? dear, i\u2019ve outlived two husbands. i don\u2019t need insurance.', 'no insurance. i like a little danger.'],
            count: [],
            basic: [],
            streak: ['someone\u2019s on a roll, dear. how nice. it won\u2019t last.', 'you\u2019re doing so well, dear. i\u2019m so proud. i\u2019m going to stop you.', 'look at you go. have a biscuit. a small one.'],
            idle: ['i\u2019m knitting a cosy for the television, dear.', 'in my day the cards had more pictures. and less DOT.', 'who wants a biscuit? i have biscuits.', 'riza, dear, have you eaten? you look thin.', 'this wool is from a sheep in tekirdağ. a mean sheep. i liked her.'],
            think: ['let me see...', 'mm. one moment, dear.'],
            teach: []
        },
        lou: {
            greet: ['evening, folks! lucky lou is in the building.', 'well hello. i kissed the clover, so we\u2019re good.', 'what a room. what a night. what a jacket. mine, i mean.'],
            leave: ['that\u2019s my set, folks. you\u2019ve been a lovely crowd.', 'goodnight, everybody! tip your dealer!', 'lou has left the lounge. the jacket stays in your heart.'],
            deal: ['come on, sweet cards, lou needs a new tuxedo.', 'i can feel it. this is the one. i say that every time. one day i\u2019ll be right.', 'deal me something with a melody.'],
            fold: ['the clover said no. i don\u2019t argue with the clover.', 'fold. bad vibes. somebody sneezed.', 'not tonight, sweetheart.'],
            call: ['i gotta see it. it\u2019s a sickness.', 'call. a hunch is a hunch.', 'i\u2019m in. it\u2019d be rude not to.', 'call! one more card, that\u2019s all i need.'],
            check: ['check, check, one two.', 'check. keep it smooth.'],
            bigbet: ['let\u2019s make it interesting!', 'feeling lucky. too lucky. let\u2019s go.'],
            allin: ['all in, baby! one for the band!', 'everything! if i lose, i\u2019m singing the blues.'],
            win: ['\u266a gold on my jacket and chips in my hand \u266a', '\u266a the river was kind to me tonight, ba-doo-bop \u266a', '\u266a little four-leaf clover, never let me go \u266a', '\u266a i won, i won, i won, and the band played on \u266a'],
            lose: ['ouch. that one\u2019s going in the sad song.', 'that\u2019s showbiz.', 'easy come, easy go. mostly go.'],
            badbeat: ['no, no, no. the river owes me money.', 'that\u2019s it. the gloves are off. the clover is off. everything\u2019s off.'],
            bluff: ['a bluff? me? well. yeah.', 'nothing! i had nothing! wasn\u2019t it beautiful?'],
            tilt: ['i\u2019m not tilting! i\u2019m leaning! there\u2019s a difference!', 'deal me in, i\u2019m hot, i\u2019m hot, i\u2019m on fire.', 'who moved my clover? somebody moved my clover.', 'call. call. call everything. i feel great.'],
            trap: [],
            blackjack: ['\u266a twenty-one, twenty-one, sweetest number under the sun \u266a', 'blackjack! kiss the clover!'],
            bust: ['busted. the story of my life, verse two.', 'i hit seventeen for luck. luck was out to lunch.'],
            double: ['double! the clover is warm!', 'twice the bet, twice the song.'],
            split: ['split \u2019em! two is a duet!', 'split. like my second marriage.'],
            hit17: ['seventeen? that\u2019s a hitting number, folks. for luck.', 'i\u2019m hitting. the clover is warm.', 'seventeen never did nothing for me. hit me.'],
            insurance: ['insurance? sure. a bird in the hand.', 'no insurance. i\u2019m insured by the clover.'],
            count: [],
            basic: [],
            streak: ['you\u2019re hot, kid! rub the clover for me.', 'somebody\u2019s got the glow tonight.', 'look at that streak! you got a song in you?'],
            idle: ['a four-leaf clover is one in ten thousand. that\u2019s me. one in ten thousand.', 'i once sang for a ferry captain. he cried. riza, was that you?', 'never sit with your back to the door, never count your chips at the table, never trust a computer.', 'this jacket has three thousand sequins and one dream.', 'never whistle on a ship, never fold on a birthday. today\u2019s somebody\u2019s birthday.'],
            think: ['hmm, hmm, hmm...', 'gimme a sec, i\u2019m feeling it out.'],
            teach: []
        }
    };

    // short exchanges between them: [speaker, line] in order
    const BANTER = [
        [['lou', 'luck is a feeling, dot. you wouldn\u2019t understand.'], ['dot98', 'LUCK IS AN UNDOCUMENTED FEATURE.']],
        [['dot98', 'LOU, YOUR CLOVER HAS A 0.00% EFFECT ON OUTCOMES.'], ['lou', 'and yet here i am. still wearing it. still handsome.']],
        [['rosa', 'riza, dear, you didn\u2019t eat your simit.'], ['riza', 'i ate it, rosa. the gulls ate the other half.']],
        [['riza', 'in 1974 we had a storm near beşiktaş, and the captain said...'], ['rosa', 'riza, dear, you never finish that one.'], ['riza', 'one day i will.']],
        [['dot98', 'ROSA, YOUR KNITTING HAS 3 DROPPED STITCHES.'], ['rosa', 'and you have three dropped brain cells, dear.']],
        [['rosa', 'dot, dear, you\u2019re running warm. would you like a cardigan?'], ['dot98', 'I AM A COMPUTER. ... ALSO YES.']],
        [['lou', 'cap, ever seen a mermaid out there?'], ['riza', 'once. she was a plastic bag. aman.']],
        [['riza', 'dot, what is the chance of rain tonight?'], ['dot98', '47.38%.'], ['riza', 'it is already raining.']],
        [['dot98', 'CAPTAIN, THIS SHIP IS 0.30 KNOTS SLOWER THAN IN 1968.'], ['riza', 'so are we all, dot.']],
        [['lou', 'rosa, you knit like a jazz drummer.'], ['rosa', 'and you sing like a ferry horn, dear. lovely.']],
        [['rosa', 'lou, dear, that jacket is very... shiny.'], ['lou', 'thank you, rosa. it reflects my inner light.']],
        [['dot98', 'FUN FACT: THIS TABLE IS 87.12% MORE FUN WITH ME.'], ['lou', 'and a hundred percent louder.']],
        [['lou', 'dot, can you play any songs?'], ['dot98', 'I CAN PLAY THE STARTUP SOUND.'], ['lou', 'that\u2019s a classic, i\u2019ll give you that.']],
        [['rosa', 'riza, button your coat. there\u2019s a draught from the porthole.'], ['riza', 'rosa, i was a captain for forty years.'], ['rosa', 'and you never once buttoned your coat.']],
        [['riza', 'look. the bridge. we are halfway.'], ['dot98', 'HALFWAY: 50.00%. I AGREE WITH THE CAPTAIN.']],
        [['lou', 'riza, what\u2019s the luckiest thing on a ship?'], ['riza', 'a good engineer.'], ['lou', 'i was hoping for a cat.']],
        [['dot98', 'ROSA, I HAVE COMPUTED YOUR TELL.'], ['rosa', 'have you, dear? how clever. what is it?'], ['dot98', '... I HAVE LOST IT.']],
        [['rosa', 'lou, dear, is that a gold tooth?'], ['lou', 'twenty-four carat, rosa. won it in a card game.'], ['rosa', 'i\u2019ll win it back for you.']]
    ];

    // what the lesson says, step by step, lives with each game; the crew
    // only lends the voices. the teacher's asides are here so both use them
    const ASIDES = {
        riza: ['slowly. there is no hurry on this boat.', 'good. you are learning faster than my first deckhand.', 'look at the table. the table tells you everything.'],
        dot98: ['INTERRUPTING WITH NUMBERS.', 'STATISTICALLY YOU ARE DOING FINE. 71.20%.', 'I WOULD LIKE TO ADD A CHART. I AM NOT ALLOWED.']
    };

    // ---------------------------------------------------------------
    // picking a line: never the same one twice in a row for one speaker
    // ---------------------------------------------------------------
    function fill(text, vars) {
        vars = vars || {};
        return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
    }
    // a small seeded coin of its own, for when the caller brings none
    function coin(seed) {
        let a = seed >>> 0;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    function makeTalk(random) {
        const rnd = random || coin(0x0c0ffee);
        const last = {};
        const lastBanter = [];
        return {
            line(key, event, vars) {
                const set = (LINES[key] && LINES[key][event]) || [];
                if (!set.length) return null;
                let pick = set[Math.floor(rnd() * set.length)];
                if (set.length > 1) {
                    for (let k = 0; k < 6 && pick === last[key]; k++) pick = set[Math.floor(rnd() * set.length)];
                    if (pick === last[key]) pick = set[(set.indexOf(pick) + 1) % set.length];
                }
                last[key] = pick;
                return fill(pick, vars);
            },
            // a banter exchange among the ones seated, not one of the last few
            banter(seated) {
                const ok = BANTER.map((b, i) => i).filter(i => BANTER[i].every(([k]) => seated.includes(k)) && !lastBanter.includes(i));
                if (!ok.length) { lastBanter.length = 0; return null; }
                const i = ok[Math.floor(rnd() * ok.length)];
                lastBanter.push(i);
                if (lastBanter.length > Math.min(6, Math.floor(BANTER.length / 2))) lastBanter.shift();
                return BANTER[i].map(([k, t]) => ({ key: k, text: t }));
            },
            last
        };
    }
    // DOT's odds: two decimals, confident, usually wrong
    const fakeOdds = rnd => (rnd() * 60 + 38).toFixed(2);

    const API = { CREW, ORDER, LINES, BANTER, ASIDES, fill, makeTalk, fakeOdds, coin };
    root.CASINO_CREW = API;
    if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
