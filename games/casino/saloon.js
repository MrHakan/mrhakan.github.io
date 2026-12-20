// the tea buffet and the long windows of the night owl
import * as THREE from 'three';

// a tiny reflection of the cabin: cool windows, amber lamps and a dark floor
export function cabinLight() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 64);
    sky.addColorStop(0, '#9a6547'); sky.addColorStop(0.52, '#482c23'); sky.addColorStop(1, '#261418');
    g.fillStyle = sky; g.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 128; i += 32) {
        g.fillStyle = '#ffdb98'; g.fillRect(i, 18, 4, 13);
        g.fillStyle = '#91bcde'; g.fillRect(i + 9, 24, 15, 9);
    }
    g.fillStyle = '#fff1ce'; g.fillRect(0, 0, 128, 13);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
}

export function fitSaloon(room, M, wood, pano, tex, tea) {
    const brass = M.brass;
    const frame = new THREE.MeshStandardMaterial({ color: 0x381818, roughness: 0.42 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffe5a4, toneMapped: false });
    function put(geo, mat, x, y, z) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z); room.add(m);
        return m;
    }
    const box = (mat, w, h, d, x, y, z) => put(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
    const disc = (mat, radius, h, x, y, z) => put(new THREE.CylinderGeometry(radius, radius, h, 20), mat, x, y, z);
    function wash(color, blend, opacity) {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, 'white'); grad.addColorStop(0.35, '#ffffff66'); grad.addColorStop(1, '#ffffff00');
        g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
        return new THREE.MeshBasicMaterial({ map: tex(c), color, blending: blend, transparent: true, opacity, fog: false, depthWrite: false, toneMapped: false });
    }
    const amber = wash(0xff942f, THREE.AdditiveBlending, 0.45);
    const shade = wash(0x100710, THREE.NormalBlending, 0.93);
    const shadow = (x, y, z, w, d) => { put(new THREE.PlaneGeometry(w, d), shade, x, y + 0.002, z).rotation.x = -Math.PI / 2; };
    shadow(0, 0, 0, 5, 4.8);
    shadow(-2.92, 0, -2.8, 3.4, 2.3);
    shadow(0.52, 0, -3.45, 6, 2.4);
    shadow(3.3, 0, -2.65, 2, 1.6);

    // one horizon across three lights. the broken reflection slips a little
    // faster than the land; neither strip needs uploading again at sea
    const shore = pano, water = pano.clone();
    const sill = 1.02, height = 1.33, horizon = sill + height * 0.38;
    function strip(t, y, h, v, span) {
        t.wrapS = THREE.RepeatWrapping; t.repeat.set(0.535, span); t.offset.y = v;
        const mat = new THREE.MeshBasicMaterial({ map: t, toneMapped: false, fog: false });
        put(new THREE.PlaneGeometry(5.1, h), mat, 0.48, y + h / 2, -3.965);
    }
    strip(shore, horizon, height * 0.62, 0.38, 0.62);
    strip(water, sill, height * 0.38, 0, 0.38);
    for (let i = 0; i <= 3; i++) {
        const x = -2.07 + i * 1.7;
        box(frame, 0.14, height, 0.12, x, 1.685, -3.92);
        for (const s of [-1, 1]) box(brass, 0.016, height, 0.03, x + s * 0.066, 1.685, -3.85);
    }
    for (const y of [sill, sill + height]) {
        box(wood, 5.36, 0.105, 0.22, 0.48, y, -3.89);
        box(brass, 5.36, 0.018, 0.025, 0.48, y + 0.032, -3.77);
    }
    box(brass, 5.13, 0.026, 0.026, 0.48, 1.19, -3.79);
    // brass-capped opal lamps, with the light on the wood baked into quads
    for (const x of [-2.08, 3.04, -3.99]) {
        box(frame, 0.22, 2.75, 0.15, x, 1.375, -3.87);
        put(new THREE.PlaneGeometry(1.14, 2.26), amber, x, 1.7, -3.77);
        box(brass, 0.06, 0.09, 0.22, x, 1.77, -3.7);
        disc(glow, 0.078, 0.27, x, 1.77, -3.61);
        for (const y of [1.62, 1.92]) disc(brass, 0.102, 0.048, x, y, -3.61);
        put(new THREE.PlaneGeometry(0.84, 0.86), amber, x, 1.77, -3.52);
    }
    // a high lip running round the counter keeps the glasses aboard
    box(wood, 1.96, 0.93, 0.58, -2.93, 0.465, -2.65);
    box(frame, 2.08, 0.08, 0.69, -2.93, 0.96, -2.65);
    for (const y of [0.94, 0.84, 0.17]) box(brass, 2.04, 0.024, 0.06, -2.93, y, -2.32);
    for (const x of [-3.84, -3.24, -2.62, -2.02]) box(frame, 0.068, 0.65, 0.07, x, 0.505, -2.35);
    disc(brass, 0.026, 0.11, -3.65, 2.14, -3.46).rotation.x = Math.PI / 2;
    disc(brass, 0.026, 0.11, -2.35, 2.14, -3.46).rotation.x = Math.PI / 2;
    box(glow, 1.42, 0.026, 0.042, -3, 2.14, -3.4);
    put(new THREE.PlaneGeometry(2.05, 0.73), amber, -3, 2.09, -3.35);
    for (const x of [-2.66, -2.49, -2.32]) {
        const glass = tea(); glass.position.set(x, 1.005, -2.52); room.add(glass);
    }
    shadow(-3.43, 1, -2.65, 0.62, 0.47);
    for (const x of [0.44, 2.46]) {
        disc(wood, 0.34, 0.07, x, 0.665, -2.7);
        disc(brass, 0.345, 0.018, x, 0.66, -2.7);
        disc(brass, 0.04, 0.61, x, 0.335, -2.7);
        disc(frame, 0.22, 0.045, x, 0.023, -2.7);
        shadow(x, 0, -2.7, 1.22, 0.85);
    }
    const glass = tea(); glass.position.set(0.44, 0.705, -2.7); room.add(glass);
    shadow(2.46, 0.7, -2.7, 0.6, 0.36);

    // low keeps the two big silhouettes. only ask for the rest on high,
    // even when the picture setting changes while a file is on the way
    const places = {
        buffet: [[-3, 0, -3.68, 0]],
        banquette: [[-0.48, 0, -3.52, 0], [1.36, 0, -3.52, 0]],
        samovar: [[-3.43, 1, -2.65, 0.39]],
        radio: [[2.46, 0.7, -2.7, -0.49]],
        palm: [[3.38, 0, -2.73, -0.35]]
    };
    const base = new URL('models/props/', import.meta.url);
    const loading = new Map(), extra = new THREE.Group(), fittings = [];
    room.add(extra);
    let assets;
    function quality(low) {
        extra.visible = !low;
        for (const f of fittings) f.mesh.material = low ? f.paint : f.lit;
        assets ??= Promise.all([fetch(new URL('props.json', base)).then(r => r.json()), import('three/addons/loaders/GLTFLoader.js')]);
        const wanted = low ? ['buffet', 'banquette'] : Object.keys(places);
        return Promise.allSettled(wanted.map(key => {
            if (!loading.has(key)) loading.set(key, assets.then(async ([manifest, { GLTFLoader }]) => {
                const { scene } = await new GLTFLoader().loadAsync(new URL(manifest[key].file, base).href);
                scene.traverse(o => {
                    if (!o.isMesh) return;
                    const m = o.material;
                    m.metalness = Math.min(m.metalness, 0.1);
                    m.roughness = key === 'samovar' ? 0.34 : 0.68;
                    m.emissiveMap = m.map;
                    m.emissive.setHex(key === 'buffet' ? 0xcf9660 : 0x765445);
                });
                const parent = key === 'buffet' || key === 'banquette' ? room : extra;
                let paint;
                places[key].forEach(([x, y, z, angle], i) => {
                    const prop = i ? scene.clone() : scene;
                    prop.position.set(x, y, z); prop.rotation.y = angle; parent.add(prop);
                    // the paint already carries the light from the shelves on a phone
                    if (parent === room) prop.traverse(mesh => {
                        if (!mesh.isMesh) return;
                        paint ??= new THREE.MeshBasicMaterial({ map: mesh.material.map, color: key === 'buffet' ? 0xffd9ae : 0xaf8474, toneMapped: false });
                        fittings.push({ mesh, lit: mesh.material, paint });
                    });
                });
                if (!extra.visible) for (const f of fittings) f.mesh.material = f.paint;
            }));
            return loading.get(key);
        }));
    }
    return {
        quality,
        update(t) {
            shore.offset.x = 0.035 + t * 0.0024;
            water.offset.x = shore.offset.x + Math.sin(t * 1.7) * 0.0017;
            water.offset.y = -(1 + Math.sin(t * 1.1)) * 0.006;
        }
    };
}
