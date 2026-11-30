import * as T from '../vendor/three.module.js';
import { loadMaterials } from './materials.js?v=2';
import { installHeightFog } from './atmosphere.js?v=2';

export async function stage(scope, root, create) {
    const screen = root.querySelector('[data-world-screen]');
    const host = root.querySelector('[data-world-host]');
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = () => preference.matches || new URLSearchParams(location.search).has('reduced-motion');
    const compact = matchMedia('(max-width: 740px)').matches || (navigator.deviceMemory ?? 8) <= 4;
    const cleanups = [];
    let renderer, scene, camera, world, f = 0, visible = true, closed = false;
    let lastPaint = -1, previousProgress = -1, lastTime = 0, visibleTime = 0;

    function dispose() {
        if (closed) return;
        closed = true;
        cancelAnimationFrame(f);
        root.classList.remove('world-live');
        scope.body.classList.remove('has-world');
        delete root.dataset.camera;
        cleanups.reverse().forEach(cleanup => cleanup());
        releaseScene(scene);
        renderer?.domElement.remove();
        renderer?.dispose();
        renderer?.forceContextLoss();
    }
    scope.onCleanup(dispose);

    try {
        renderer = new T.WebGLRenderer({ antialias: !compact, powerPreference: 'high-performance' });
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.11;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        renderer.shadowMap.autoUpdate = false;
        scene = new T.Scene();
        camera = new T.PerspectiveCamera(47, 1, .045, 650);
        const materials = await loadMaterials(renderer, root.dataset.world);
        if (closed || !scope.active) { releaseMaterials(materials); return; }
        cleanups.push(() => releaseMaterials(materials));
        world = await create({ T, renderer, scene, camera, materials, compact, onCleanup: fn => cleanups.push(fn) });
        if (closed || !scope.active) { releaseScene(scene); return; }
        installHeightFog(scene);
        // Compile all levels of detail before any of them can enter the scroll path.
        uploadTextures(renderer, scene);
        renderer.compile(scene, camera);
        world.prime?.();

        const syncPosition = () => {
            const viewport = host.clientHeight;
            const distance = Math.max(1, root.offsetHeight - viewport);
            for (const anchor of root.querySelectorAll('[data-world-point]')) {
                anchor.style.top = Math.round(Number(anchor.dataset.worldPoint) * distance) + 'px';
            }
        };

        function measure() {
            const width = host.clientWidth;
            const height = host.clientHeight;
            if (!width || !height) return;
            const budget = compact ? 470000 : 1220000;
            const density = Math.min(devicePixelRatio || 1, compact ? 1 : 1.32, Math.sqrt(budget / (width * height)));
            renderer.setDrawingBufferSize(width, height, density);
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
            syncPosition();
            world.resize?.();
            lastPaint = -1;
            previousProgress = -1;
            schedule();
        }

        function paint(now) {
            f = 0;
            if (closed || !scope.active || !visible || document.hidden) return;
            const box = root.getBoundingClientRect();
            const distance = Math.max(1, root.offsetHeight - host.clientHeight);
            const progress = reduce() ? world.rest ?? 0 : T.MathUtils.clamp(-box.top / distance, 0, 1);
            const moved = progress !== previousProgress;
            const activeMotion = world.animated && !reduce();
            if (!moved && lastPaint >= 0 && (!activeMotion || now - lastPaint < (compact ? 49 : 33))) {
                if (activeMotion) schedule();
                return;
            }
            if (activeMotion && lastTime) visibleTime += Math.min(now - lastTime, 70) * .001;
            lastTime = now;
            lastPaint = now;
            if (moved) {
                const needsShadow = world.move(progress);
                camera.updateMatrixWorld();
                if (previousProgress < 0 || needsShadow) renderer.shadowMap.needsUpdate = true;
                root.dataset.camera = camera.position.toArray().map(value => value.toFixed(3)).join(',');
                root.dataset.progress = progress.toFixed(4);
                previousProgress = progress;
            }
            world.animate?.(visibleTime);
            world.beforeRender?.(moved);
            renderer.render(scene, camera);
            root.dataset.triangles = String(renderer.info.render.triangles);
            if (activeMotion) schedule();
        }

        function schedule() {
            if (!closed && !f) f = requestAnimationFrame(paint);
        }

        function syncMotion() {
            root.classList.toggle('world-motion', !reduce());
            previousProgress = -1;
            measure();
        }

        const canvas = renderer.domElement;
        canvas.setAttribute('aria-hidden', 'true');
        host.append(canvas);
        const visibility = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            lastTime = 0;
            if (visible) schedule();
        });
        visibility.observe(screen);
        cleanups.push(() => visibility.disconnect());
        new scope.env.ResizeObserver(measure).observe(host);
        scope.listen(window, 'scroll', schedule, { passive: true });
        scope.listen(document, 'visibilitychange', () => { lastTime = 0; schedule(); });
        scope.listen(preference, 'change', syncMotion);
        scope.listen(canvas, 'webglcontextlost', event => {
            event.preventDefault();
            dispose();
            root.dataset.spatialState = 'fallback';
        });
        root.classList.add('world-live');
        if (root.dataset.world === 'refuge') scope.body.classList.add('has-world');
        syncMotion();
        cancelAnimationFrame(f);
        paint(performance.now());
        root.dataset.spatialState = 'live';
    } catch (error) {
        dispose();
        root.dataset.spatialState = 'fallback';
        if (scope.active) console.info('Cabin is showing its static scene.', error.message);
    }
}

function uploadTextures(renderer, scene) {
    const textures = new Set();
    scene.traverse(node => {
        for (const material of [].concat(node.material || [])) {
            for (const value of Object.values(material)) {
                if (value?.isTexture && value.image) textures.add(value);
            }
        }
    });
    textures.forEach(texture => renderer.initTexture(texture));
}

function releaseScene(scene) {
    if (!scene) return;
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set([scene.environment]);
    scene.traverse(node => {
        if (node.geometry) geometries.add(node.geometry);
        if (node.isInstancedMesh) node.dispose();
        if (node.isLight) node.shadow?.dispose();
        for (const material of [].concat(node.material || [])) materials.add(material);
    });
    for (const material of materials) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        material.dispose();
    }
    geometries.forEach(value => value.dispose());
    textures.forEach(value => value?.dispose());
}

function releaseMaterials(materials) {
    for (const material of Object.values(materials)) {
        for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
        material.dispose();
    }
}
