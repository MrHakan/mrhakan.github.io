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
//   21:       blackjack bust double split hunch insurance count basic
// {rc} {tc} {odds} {amt} {name} are filled in when the line is said.
// BANTER is a list of short exchanges between two (or three) of them.
// ===================================================================
(function (root) {
    'use strict';

    const CREW = {
        reed: {
            key: 'reed', name: 'old cap reed', short: 'reed',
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
        patron: {
            key: 'patron', name: 'patron', short: 'patron',
            blurb: 'owns the lounge, and maybe the boat. polite to a fault; slow-plays his monsters and check-raises; never insures, doubles anything.',
            color: '#15151a', accent: '#d4af37',
            voice: { base: 86, wave: 'sine', rate: 4.6, cutoff: 1200, vib: 3.5, vibDepth: 3, steps: 0, grit: 0.06, gap: 0.07 }
        },
        crazyjoe: {
            key: 'crazyjoe', name: 'crazy joe', short: 'joe',
            blurb: 'looks lost, is not. plays far too many hands, bluffs far too often, will not let go of a pot and tilts after a bad beat; at 21 he plays hunches.',
            color: '#b8892a', accent: '#c0182a',
            voice: { base: 215, wave: 'sawtooth', rate: 10.5, cutoff: 1900, vib: 9, vibDepth: 24, steps: 0, grit: 0.05, gap: 0.03 }
        }
    };
    const ORDER = ['reed', 'dot98', 'patron', 'crazyjoe'];

    const LINES = {
        reed: {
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
            hunch: [],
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
            leave: ['SHUTTING DOWN. IT IS NOW SAFE TO TURN OFF YOUR OPPONENT.', 'LOGGING OFF. JOE, DO NOT UNPLUG ME AGAIN.', 'GOING TO STANDBY. DO NOT TOUCH MY CHIPS.'],
            deal: ['SHUFFLE ENTROPY: ACCEPTABLE.', 'CHANCE OF A GOOD HAND: {odds}%. CHANCE I SAY THAT EVERY TIME: 100.00%.', 'SCANNING CARDS... SCANNING... NO VIRUSES FOUND.', 'NEW HAND. NEW ME. SAME ME.'],
            fold: ['STRATEGIC RETREAT. NOT A FOLD. A RETREAT.', 'THIS HAND HAS BEEN MOVED TO THE RECYCLE BIN.', 'FOLDING. DO NOT SCREENSHOT THIS.'],
            call: ['CALLING. MY ODDS: {odds}%.', 'I WILL SEE THAT. I SEE EVERYTHING.'],
            check: ['CHECK. IT IS A TRAP. OR NOT. 50.00%.', 'CHECKING. BUFFERING.'],
            bigbet: ['RAISING. MY ODDS ARE {odds}%. SOURCE: ME.', 'THE MATHS SAYS RAISE. THE MATHS IS LOUD TODAY.', 'BET SIZE OPTIMISED BY A 233 MHZ PROCESSOR.', 'PRESSURE APPLIED. FAN SPEED RISING.'],
            allin: ['ALL IN. EXPECTED VALUE: YES.', 'COMMITTING ALL RESOURCES. FAN SPEED: MAXIMUM.', 'ALL IN. I HAVE RUN 10,000 SIMULATIONS. ALSO ZERO.'],
            win: ['AS PREDICTED. MOSTLY.', 'VICTORY.EXE COMPLETED SUCCESSFULLY.', 'LUCK IS JUST MATHS YOU HAVE NOT DONE, JOE.', 'CHIPS ACQUIRED. SAVING TO DRIVE A:.'],
            lose: ['ERROR 404: WIN NOT FOUND.', 'THAT WAS A {odds}% SHOT. FILING A BUG REPORT.', 'A FATAL EXCEPTION HAS OCCURRED AT MY CHIP STACK.'],
            badbeat: ['... REBOOTING. NOTHING HAPPENED. NOTHING HAPPENED.', 'THE RIVER IS A STATISTICAL ANOMALY AND I WILL NOT DISCUSS IT.'],
            bluff: ['YES, IT WAS A BLUFF. I CALCULATED YOU WOULD FOLD. 100.00% CORRECT.', 'SEVEN-TWO. YOU ARE WELCOME.', 'I SHOW MY BLUFFS. IT IS CALLED MARKETING.'],
            tilt: [],
            trap: [],
            blackjack: ['BLACKJACK. AS THE COUNT FORESAW.', '21. MY FAVOURITE NUMBER AFTER 98.'],
            bust: ['BUST. THE COUNT WAS RIGHT, THE CARD WAS RUDE.', '22. OFF BY ONE. A CLASSIC.'],
            double: ['DOUBLING. TRUE COUNT SAYS GO.', 'DOUBLE. THIS IS WHAT PEAK PERFORMANCE LOOKS LIKE.'],
            split: ['SPLITTING. TWO THREADS. MULTITASKING.', 'SPLIT. I CONTAIN MULTITUDES.'],
            hunch: [],
            insurance: ['INSURANCE ACCEPTED. TRUE COUNT {tc}. THIS IS SCIENCE.', 'NO INSURANCE. TRUE COUNT {tc}. NOT ENOUGH TENS.'],
            count: ['RUNNING COUNT {rc}. TRUE COUNT {tc}.', 'COUNT IS {rc}. I AM NOT HIDING IT. HIDING IS INEFFICIENT.', 'RUNNING COUNT: {rc}. YOU ARE WELCOME, EVERYONE.', 'THE SHOE SAYS {rc}. THE SHOE DOES NOT LIE. JOE DOES.', 'COUNT {rc}. TRUE {tc}. RAISING MY BET ACCORDINGLY.'],
            basic: [],
            streak: ['YOUR WIN RATE IS ABNORMAL. I AM WATCHING YOU.', 'SUSPICIOUS. ARE YOU ALSO A 1998 DESKTOP?', 'RECALCULATING YOU.'],
            idle: ['FUN FACT: ONE FLOPPY HOLDS 1.44 MB. I HOLD GRUDGES.', 'Y2K WILL BE FINE. PROBABLY. {odds}%.', 'I DREAMED OF ELECTRIC SHEEP. THEY ALL FOLDED.', 'MY SCREENSAVER IS PIPES. ASK ME ABOUT THE PIPES.', 'DEFRAGMENTING MY FEELINGS. 12% COMPLETE.'],
            think: ['CALCULATING...', 'PLEASE WAIT...', 'HOURGLASS MODE.'],
            teach: []
        },
        patron: {
            greet: ['good evening, my friend. do sit. the chair is mine, but tonight it is yours.', 'welcome to my lounge. the drinks are on the house. the house is me.', 'ah, a new face. how delightful. bring your whole stack, please.', 'come in, come in. we were just talking about money.'],
            leave: ['i must see to the accounts. do keep my seat warm.', 'goodnight, my friends. the captain will see you ashore. he usually does.', 'i shall retire to the upper deck. it is also mine.'],
            deal: ['deal, please. slowly. i like to savour it.', 'new cards. old money.', 'let us see what the evening owes me.', 'the deck is fresh. the felt is pressed. everything as it should be.'],
            fold: ['i shall pass, with my compliments.', 'not this one. one must know when to let the staff win.', 'i decline, politely.'],
            call: ['i will see it, my friend. how generous of you.', 'a call. merely to keep the conversation going.', 'very well. i come along.'],
            check: ['i check. after you, naturally.', 'check. do go on.', 'nothing from me. for now.'],
            bigbet: ['a modest sum. for the upkeep of the boat.', 'let us make it worth the evening.', 'i raise. do not take it personally. i never do.', 'a little more. i insist.'],
            allin: ['all of it, my friend. i can afford to be wrong. can you?', 'everything in. consider it an investment in your education.'],
            win: ['thank you. i shall put it toward a new chandelier.', 'how kind. everything comes back to the house eventually.', 'splendid. do keep playing.', 'into the safe it goes.'],
            lose: ['well played, my friend. i will remember it. fondly. for a long time.', 'congratulations. enjoy it on my boat.', 'take it. i have a great deal of it.'],
            badbeat: ['how very unlikely. i shall have a word with the river.', 'remarkable. i will be making some enquiries.'],
            bluff: ['nothing at all, my friend. it was the hat that was betting.', 'i had air. very expensive air.'],
            tilt: [],
            trap: ['oh, you bet? how kind. then i raise.', 'i was merely checking, my friend. now i am not.', 'i have had it since the flop. it seemed rude to mention it.', 'thank you for building the pot. i will take it from here.'],
            blackjack: ['twenty-one. the house wins, as it should.', 'blackjack. pay the gentleman, please. the gentleman is me.'],
            bust: ['too many. a rare lapse.', 'over. put it on my tab.'],
            double: ['double, naturally. one does not tiptoe on one\u2019s own boat.', 'double it. money is only paper with a better hat.', 'i double. i always double.'],
            split: ['split them. two investments are better than one.', 'one for me, and one for me as well.'],
            hunch: [],
            insurance: ['insurance? my friend, i own the insurance company.', 'no insurance. i prefer to be the one insuring.'],
            count: [],
            basic: [],
            streak: ['you are doing very well, my friend. it is noticed.', 'what a run. i do hope it lasts. i am sure it will not.', 'splendid streak. i will be sending a man to watch you.'],
            idle: ['did i ever tell you how i won this boat? a pair of nines and a great deal of patience.', 'the chandelier is from vienna. the man who sold it to me is still sad.', 'captain, the brass wants polishing. not you, the rail.', 'i do so enjoy a quiet evening of taking money.', 'my grandfather said: never bluff a man in a better hat. i have the best hat.', 'joe, your elbow is on my felt.'],
            think: ['let me consider it...', 'one moment, my friend.', 'hmm. how interesting.'],
            teach: []
        },
        crazyjoe: {
            greet: ['huh? oh! hi! is this the card table or the lifeboats?', 'hey hey! joe\u2019s here! which chair is mine? this one? great.', 'nobody told me there\u2019d be cards! i love cards! i have some!', 'evenin\u2019! don\u2019t mind me, i\u2019m just here for the free peanuts.'],
            leave: ['okay, bye, i\u2019m gonna go look at the water. it\u2019s wet.', 'joe\u2019s off! nobody check my sleeves.', 'gotta go, i left my other visor somewhere. maybe on the moon.'],
            deal: ['ooh, cards! which ones are mine again?', 'gimme gimme. these are the good ones, i can feel \u2019em.', 'shuffle shuffle. i love that noise.', 'wait, are we playing go fish? no? okay, okay.'],
            fold: ['nah. these cards look sad.', 'fold! i think. is that the one where i give up? yeah.', 'okay okay, you win this one. this one.'],
            call: ['i\u2019m in! what are we betting on?', 'call! i wanna see what happens!', 'sure, why not. money\u2019s just round paper.', 'i\u2019m not going anywhere, pal.'],
            check: ['check! that\u2019s the free one, right?', 'check check check.', 'i\u2019ll check. i\u2019m very sneaky.'],
            bigbet: ['raise! big! bigger! is that big enough?', 'let\u2019s push some chips around, whee!', 'raise. i have a feeling. it\u2019s in my elbow.', 'ooh, i\u2019ll make it more. more is fun.'],
            allin: ['all of \u2019em! all the chips! go go go!', 'all in! wait. yes. all in!'],
            win: ['\u266a whee-hoo, look what joe found \u266a', 'i won? i won! how\u2019d that happen? don\u2019t answer that.', '\u266a doo-dee-doo, chips for me \u266a', 'hehe. beginner\u2019s luck. i\u2019ve been a beginner for thirty years.'],
            lose: ['aw, shucks. the cards are being mean.', 'oh well! easy come, easy fly away.', 'that\u2019s fine. i have more. somewhere. in a sock.'],
            badbeat: ['what?! that card came outta nowhere! i\u2019m the one who does that!', 'no no no no. somebody shuffled wrong. not me. somebody.'],
            bluff: ['nothin\u2019! i had nothin\u2019! hehehe.', 'seven, two. my lucky numbers. also my bad numbers.', 'you folded to THAT? aw, you\u2019re sweet.'],
            tilt: ['that\u2019s it! i\u2019m mad now! mad joe! raise everything!', 'i\u2019m fine. i\u2019m great. i\u2019m calling everything forever.', 'who took my good cards? was it the boat?', 'gimme those chips back, river!'],
            trap: [],
            blackjack: ['twenty-one! that\u2019s the number, right? yeah!', 'blackjack! hey, how\u2019d an ace get there? hehe.'],
            bust: ['twenty-five! is that good? it\u2019s not, is it.', 'bust. my hunch was hungry.'],
            double: ['double! because two is more than one!', 'double down, joe goes up!', 'twice the chips, twice the fun.'],
            split: ['split \u2019em! more hands, more fun!', 'two hands! i only have two hands! perfect!'],
            hunch: ['hit me. my left eyebrow says so.', 'the chart? never met her. hit!', 'seventeen\u2019s a boring number. one more!', 'i got a hunch. hunches are free.'],
            insurance: ['insurance? sure! wait, what\u2019s it for?', 'no insurance. i\u2019m a dangerous man.'],
            count: [],
            basic: [],
            streak: ['whoa, you\u2019re on fire! can i borrow your chair?', 'hey, teach me that! no, don\u2019t, i\u2019ll forget.', 'you\u2019re hot! careful, the boat\u2019s made of wood.'],
            idle: ['i once won a goat in a card game. the goat won it back.', 'is this boat moving or is it me? it\u2019s me, isn\u2019t it.', 'this visor\u2019s green so the cards can\u2019t see me.', 'i have an ace up my sleeve. hehe. no i don\u2019t. hehe.', 'patron, can i have your hat when you\u2019re done with it?', 'my socks are striped so i don\u2019t lose \u2019em.'],
            think: ['uhhhh...', 'hold on, i\u2019m counting my fingers.', 'hmm hmm hmm.'],
            teach: []
        }
    };

    // short exchanges between them: [speaker, line] in order
    const BANTER = [
        [['crazyjoe', 'hey dot, what\u2019s the chance i win this one?'], ['dot98', '11.04%.'], ['crazyjoe', 'that\u2019s like a hundred percent, but small!']],
        [['dot98', 'JOE, YOUR PLAY HAS NO PATTERN.'], ['crazyjoe', 'thank you!'], ['dot98', 'IT WAS NOT A COMPLIMENT. ... OR WAS IT.']],
        [['dot98', 'JOE, WHY IS THERE AN ACE IN YOUR CUFF?'], ['crazyjoe', 'what ace? oh, that ace. it lives there.']],
        [['patron', 'captain, how long have you sailed this boat?'], ['reed', 'forty years.'], ['patron', 'and i have owned it for six. we make a fine pair.']],
        [['reed', 'in 1974 we had a storm near beşiktaş, and the captain said...'], ['patron', 'do go on, captain.'], ['reed', '... i forgot. one day it will come back.']],
        [['dot98', 'PATRON, YOUR MONOCLE REFLECTS YOUR CARDS.'], ['patron', 'does it? how careless of me.'], ['dot98', '... THEY WERE FAKE CARDS. HOW.']],
        [['patron', 'dot, my friend, you are running rather warm.'], ['dot98', 'I AM A COMPUTER. I RUN AT THE TEMPERATURE I CHOOSE.'], ['patron', 'then do choose a cooler one. the felt is new.']],
        [['crazyjoe', 'cap, you ever seen a sea monster?'], ['reed', 'once. it was a plastic bag. aman.']],
        [['reed', 'dot, what is the chance of rain tonight?'], ['dot98', '47.38%.'], ['reed', 'it is already raining.']],
        [['dot98', 'CAPTAIN, THIS SHIP IS 0.30 KNOTS SLOWER THAN IN 1968.'], ['reed', 'so are we all, dot.']],
        [['crazyjoe', 'patron, nice hat. how much?'], ['patron', 'more than this table, my friend.'], ['crazyjoe', 'how about this table plus a peanut?']],
        [['patron', 'joe, your elbow is on my felt.'], ['crazyjoe', 'sorry! it does that. it\u2019s a free elbow.']],
        [['dot98', 'FUN FACT: THIS TABLE IS 87.12% MORE FUN WITH ME.'], ['crazyjoe', 'and a hundred percent more beepy.']],
        [['crazyjoe', 'dot, can you play any songs?'], ['dot98', 'I CAN PLAY THE STARTUP SOUND.'], ['crazyjoe', 'play it again! no, again!']],
        [['patron', 'captain, the brass rail wants polishing.'], ['reed', 'patron, i was a captain for forty years.'], ['patron', 'and you were so good at polishing.']],
        [['reed', 'look. the bridge. we are halfway.'], ['dot98', 'HALFWAY: 50.00%. I AGREE WITH THE CAPTAIN.']],
        [['crazyjoe', 'cap, what\u2019s the luckiest thing on a ship?'], ['reed', 'a good engineer.'], ['crazyjoe', 'i was hoping for a pickle.']],
        [['dot98', 'PATRON, I HAVE COMPUTED YOUR TELL.'], ['patron', 'have you, my friend? how clever. what is it?'], ['dot98', '... I HAVE LOST IT.']],
        [['reed', 'joe, the cards in your sleeve. they are falling out.'], ['crazyjoe', 'what sleeve?'], ['reed', 'aman. never mind.']],
        [['patron', 'joe, where did you learn to play?'], ['crazyjoe', 'on a train. or a goat. one of those.'], ['patron', 'it shows. somehow it works.']]
    ];

    // what the lesson says, step by step, lives with each game; the crew
    // only lends the voices. the teacher's asides are here so both use them
    const ASIDES = {
        reed: ['slowly. there is no hurry on this boat.', 'good. you are learning faster than my first deckhand.', 'look at the table. the table tells you everything.'],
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
