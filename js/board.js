// ===================================================================
// board.js — signing the guestbook and shouting in the shoutbox
//
// index.js fetches this the first time somebody touches either form, so a
// visit that only reads never downloads it, or Turnstile. The entry goes
// straight to the board Worker (server/board/) with a Turnstile token; the
// Worker checks the same limits (js/guestbook.js), the token and a rate
// limit, and the wall is read again from it once the entry is in.
//
// Turnstile runs in managed mode with appearance "interaction-only": most
// people never see it, and the few it is unsure about get a box to tick
// inside the form. It is rendered on first focus so a token is usually
// waiting by the time "sign it!" is pressed.
// ===================================================================

const BOARD = (function () {
    'use strict';

    const SITEKEY = '0x4AAAAAAG2xBisp5IGEE7u3';
    const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    const states = new WeakMap();

    let script = null;
    function turnstile() {
        if (window.turnstile) return Promise.resolve(window.turnstile);
        script = script || new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = TURNSTILE;
            s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
            // forgotten, so the next try is a real try
            s.onerror = () => { script = null; s.remove(); reject(new Error('turnstile')); };
            document.head.appendChild(s);
        });
        return script;
    }

    function stateOf(form) {
        let st = states.get(form);
        if (!st) states.set(form, st = { widget: null, token: '', waiting: [], busy: false });
        return st;
    }
    function settle(st, token) {
        st.token = token;
        st.waiting.splice(0).forEach(resolve => resolve(token));
    }
    function tokenFor(st) {
        if (st.token) return Promise.resolve(st.token);
        // long enough to tick a box, short enough not to hang forever
        return new Promise(resolve => {
            st.waiting.push(resolve);
            setTimeout(() => resolve(''), 90000);
        });
    }

    // put the (usually invisible) challenge in the form, once
    async function prepare(kind, form) {
        const st = stateOf(form);
        if (st.widget !== null || form.hasAttribute('data-down')) return st;
        st.widget = 'loading';
        try {
            const ts = await turnstile();
            st.widget = ts.render(form.querySelector('[data-challenge]'), {
                sitekey: SITEKEY,
                action: kind,
                appearance: 'interaction-only',
                size: kind === 'shouts' ? 'compact' : 'flexible',
                theme: 'light',
                callback: token => settle(st, token),
                'expired-callback': () => { st.token = ''; },
                // handled: the form says so, and the widget retries on its own
                'error-callback': () => { settle(st, ''); return true; }
            });
        } catch (e) {
            st.widget = null;
            throw e;
        }
        return st;
    }

    function wait(seconds) {
        const s = Math.max(1, Math.round(seconds) || 1);
        return s < 60 ? s + ' s' : Math.ceil(s / 60) + ' min';
    }
    function limitsLine(kind) {
        const l = GUESTBOOK.limitsFor(kind);
        return 'a name (' + l.name + ' characters tops) and a message (' + l.message + ' tops), please.';
    }

    async function submit(kind, form) {
        const st = stateOf(form);
        const status = form.querySelector('[role="status"]');
        const button = form.querySelector('button[type="submit"]');
        const say = text => { status.textContent = text; };
        if (st.busy) return;
        if (form.hasAttribute('data-down')) {
            say('posting is down right now. this is the old gist copy, read only...');
            return;
        }
        const field = name => (form.elements[name] ? form.elements[name].value : '');
        const fields = { name: field('name'), message: field('message') };
        if (kind !== 'shouts') fields.website = field('website');
        // the form takes a bare domain; the wire wants a whole link
        const { entry, error } = GUESTBOOK.validate(kind, fields, true);
        if (error) {
            say(error === 'website'
                ? 'that website is not a link i can open. http or https, ' + GUESTBOOK.limitsFor(kind).website + ' characters tops.'
                : limitsLine(kind));
            return;
        }
        st.busy = true;
        if (button) button.disabled = true;
        try {
            say('sending...');
            await prepare(kind, form);
            if (!st.token) say('checking you are a person and not a very polite robot...');
            const token = await tokenFor(st);
            if (!token) {
                say('the robot check did not go through. try again?');
                return;
            }
            say('sending...');
            // a token is good for one post, whatever happens to it
            st.token = '';
            let res, data = {};
            try {
                res = await fetch(BOARD_API + '/' + kind, {
                    method: 'POST', credentials: 'omit',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(Object.assign({}, entry, { turnstile: token }))
                });
                data = await res.json().catch(() => ({}));
            } finally {
                try { window.turnstile.reset(st.widget); } catch (e) { }
            }
            if (res.status === 201) {
                say(kind === 'shouts' ? 'shouted. you are on the wall now.' : 'signed. thanks for stopping by bradar.');
                form.elements.message.value = '';
                if (typeof playSound === 'function') playSound('ding');
                if (kind === 'guestbook') {
                    try {
                        if (typeof unlockAchievement === 'function') unlockAchievement('signer');
                        else if (window.parent !== window && window.parent.unlockAchievement) window.parent.unlockAchievement('signer');
                    } catch (e) { }
                }
                if (kind === 'shouts') fetchShoutbox();
                else loadGuestbook();
            } else if (res.status === 429) {
                say('slow down bradar. ' + (kind === 'shouts' ? 'one shout per 20 s' : 'three signatures an hour')
                    + ', try again in ' + wait(data.retryAfter) + '.');
            } else if (data.error === 'blocked') {
                say('my spam filter did not like that one. reword it?');
            } else if (data.error === 'turnstile') {
                say('the robot check said no. give it another go?');
            } else if (res.status === 400) {
                say(data.error === 'website' ? 'that website is not a link i can open.' : limitsLine(kind));
            } else {
                say('the board did not answer... try again in a bit.');
            }
        } catch (e) {
            say('could not reach the board... check the cable and try again.');
        } finally {
            st.busy = false;
            if (button) button.disabled = false;
        }
    }

    return { prepare, submit };
})();
