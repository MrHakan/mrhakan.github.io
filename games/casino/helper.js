// clip, the coach: a paperclip with opinions, hakan's own meshy model.
// he does not sit at the table. with the coach on he stands in the
// corner of the picture, above the player's panel, and the page hangs his
// tips under a balloon over his head. he is drawn after the room, in a
// pass of his own with his own light, so the rail never cuts through him
// and the room's lamps never leave him in the dark. the model loads the
// first time he is asked for
import * as THREE from 'three';

const { sin, PI } = Math;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const easeBack = t => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);

export function makeHelper(renderer, camera, envMap) {
    const scene = new THREE.Scene();
    // the rig follows the camera, so everything under it is in screen terms
    const rig = new THREE.Group();
    scene.add(rig);
    rig.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2618, 1.5));
    const key = new THREE.DirectionalLight(0xffe2b8, 2.2);
    key.position.set(-1.2, 1.6, 1.4);
    rig.add(key, key.target);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 0.8);
    rim.position.set(1.5, 0.6, -1.2);
    rig.add(rim, rim.target);
    const body = new THREE.Group();       // the feet at its origin
    rig.add(body);
    const st = { on: false, x: 0.9, y: 0.75, h: 0.22, loaded: false, failed: false, loading: null, tall: 1, shownAt: -9, hiddenAt: -9, hopAt: -9, k: 0 };
    let clock = 0;
    const D = 1;                        // metres in front of the camera
    function load() {
        if (st.loading) return st.loading;
        st.loading = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new Promise(res => {
            new GLTFLoader().load(new URL('models/clip.glb', import.meta.url).href, gltf => {
                const m = gltf.scene;
                const box = new THREE.Box3().setFromObject(m);
                st.tall = box.max.y - box.min.y || 1;
                m.position.y = -box.min.y;
                m.position.x = -(box.min.x + box.max.x) / 2;
                m.traverse(o => {
                    if (!o.isMesh) return;
                    o.frustumCulled = false;
                    if (o.material && envMap) { o.material.envMap = envMap; o.material.envMapIntensity = 0.9; }
                });
                body.add(m);
                st.loaded = true;
                res(true);
            }, undefined, () => { st.failed = true; res(false); });
        })).catch(() => { st.failed = true; return false; });
        return st.loading;
    }
    // where the feet go and how tall he is, as parts of the picture
    function set(o) {
        o = o || {};
        if (o.x !== undefined) st.x = o.x;
        if (o.y !== undefined) st.y = o.y;
        if (o.h !== undefined) st.h = o.h;
        if (o.on !== undefined && !!o.on !== st.on) {
            st.on = !!o.on;
            if (st.on) { st.shownAt = clock; load(); } else st.hiddenAt = clock;
        }
        if (o.hop && st.on) st.hopAt = clock;
        return !st.failed;
    }
    const local = new THREE.Vector3();
    function frame(t) {
        clock = t;
        rig.position.copy(camera.position);
        rig.quaternion.copy(camera.quaternion);
        // pop in with a bounce, drop out quickly
        st.k = st.on ? easeBack(clamp((t - st.shownAt) / 0.45, 0, 1)) : 1 - clamp((t - st.hiddenAt) / 0.2, 0, 1);
        body.visible = st.loaded && st.k > 0.01;
        if (!body.visible) return;
        const visH = 2 * D * Math.tan(camera.fov * PI / 360), visW = visH * camera.aspect;
        const tall = st.h * visH;
        const hop = clamp((t - st.hopAt) / 0.7, 0, 1), hopping = hop < 1;
        const s = tall / st.tall;
        const sq = hopping ? sin(hop * PI * 2) * 0.09 : sin(t * 2.1) * 0.012;
        body.scale.set(s * st.k * (1 - sq * 0.5), s * st.k * (1 + sq), s * st.k * (1 - sq * 0.5));
        body.position.set((st.x - 0.5) * visW, (0.5 - st.y) * visH + (hopping ? sin(hop * PI) * 0.14 * tall : sin(t * 1.7) * 0.01 * tall), -D);
        // turned a little towards the table; square on to the player for a tip
        const yaw = hopping ? -0.35 * (1 - sin(hop * PI)) : -0.35 + sin(t * 0.6) * 0.06;
        body.rotation.set(hopping ? -sin(hop * PI) * 0.12 : 0, yaw, sin(t * 1.1) * 0.045 + (hopping ? sin(hop * PI * 3) * 0.06 : 0));
    }
    function draw() {
        if (!body.visible) return;
        const auto = renderer.autoClear;
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(scene, camera);
        renderer.autoClear = auto;
    }
    // the top of his head, for the balloon
    function head(project) {
        if (!body.visible) return null;
        const visH = 2 * D * Math.tan(camera.fov * PI / 360);
        rig.updateMatrixWorld(true);
        local.set(body.position.x, body.position.y + st.h * visH * st.k * 0.97, -D);
        return project(rig.localToWorld(local));
    }
    function stats() { return { on: st.on, loaded: st.loaded, failed: st.failed, visible: body.visible }; }
    return { set, frame, draw, head, stats, load };
}
