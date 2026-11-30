const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const mix = (start, end, amount) => start + (end - start) * amount;
const ease = (value, start, end) => {
    const amount = clamp((value - start) / (end - start));
    return amount * amount * (3 - 2 * amount);
};

export function mount(scope) {
    const story = document.querySelector('[data-film]');
    const stage = story.querySelector('.film-stage');
    const index = story.querySelector('.film-index');
    const links = [...index.querySelectorAll('a')];
    const page = story.querySelector('.film-page-wash');
    const writing = document.querySelector('.writing-layout');
    const cut = story.querySelector('.film-cut');
    const stepInside = story.querySelector('[data-step-inside]');
    const markers = [...story.querySelectorAll('[data-film-point]')];
    const fallbackPositions = markers.map(marker => marker.nextElementSibling);
    const plates = Object.fromEntries([...story.querySelectorAll('[data-film-plate]')].map(plate => [
        plate.dataset.filmPlate, { plate, image: plate.querySelector('img') },
    ]));
    const copies = Object.fromEntries([...story.querySelectorAll('[data-film-copy]')].map(copy => [
        copy.dataset.filmCopy, { copy, links: [...copy.querySelectorAll('a')] },
    ]));
    const extras = [index, page, cut, story.querySelector('.film-approach'),
        story.querySelector('.film-paper'), plates.door.plate];
    const preference = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 480px)');
    const mobile = matchMedia('(max-width: 640px)');
    const explicitReduction = new URLSearchParams(location.search).has('reduced-motion');
    const enabled = () => preference.matches && !explicitReduction && !navigator.connection?.saveData;
    const { requestAnimationFrame, ResizeObserver } = scope.env;
    let assets;
    let active = false;
    let scheduled = false;
    let currentChapter = -1;
    let box;

    function measure() {
        if (!active) return;
        const { clientWidth: width, clientHeight: height } = stage;
        const travel = story.offsetHeight - height;
        box = { width, height, travel };
        markers.forEach(marker => { marker.style.top = `${travel * Number(marker.dataset.filmPoint)}px`; });

        for (const shot of Object.values(plates)) {
            const aspect = shot.image.naturalWidth / shot.image.naturalHeight || 1672 / 941;
            shot.width = Math.max(width, height * aspect);
            shot.height = Math.max(height, width / aspect);
        }
        paint();
    }

    function lens(shot, zoom, x = .5, y = .5) {
        const { width, height } = box;
        const marginX = (zoom - 1) * width / 2;
        const marginY = (zoom - 1) * height / 2;
        const shiftX = clamp((.5 - x) * shot.width * zoom, -marginX, marginX);
        const shiftY = clamp((.5 - y) * shot.height * zoom, -marginY, marginY);
        shot.plate.style.transform = `translate3d(${shiftX.toFixed(2)}px, ${shiftY.toFixed(2)}px, 0) scale(${zoom.toFixed(4)})`;
    }

    function opacity(element, amount) {
        element.style.opacity = amount.toFixed(3);
    }

    function showCopy(shot, amount, rise = 0) {
        opacity(shot.copy, amount);
        shot.copy.style.transform = `translateY(${rise.toFixed(2)}px)`;
        const available = amount > .72;
        shot.copy.toggleAttribute('data-available', available);
        shot.links.forEach(link => { link.tabIndex = available ? 0 : -1; });
    }

    function paint() {
        scheduled = false;
        if (!active || !box?.travel) return;
        const top = story.getBoundingClientRect().top;
        const t = clamp(-top / box.travel);
        scope.body.classList.toggle('is-past-film', t >= .9);
        writing.style.setProperty('--writing-entry', ease(t, .918, .995).toFixed(3));
        writing.toggleAttribute('data-writing-available', t >= .96);
        if (top < -box.travel - box.height || top > box.height) return;

        const portrait = mobile.matches;
        const lakeMove = ease(t, 0, .25);
        const approachMove = ease(t, .13, .395);
        const doorMove = ease(t, .495, .686);
        const deskMove = ease(t, .762, .87);
        const pageMove = ease(t, .855, 1);
        const fadeToDoor = ease(t, .312, .402);
        const settleAtDesk = ease(t, .652, .685);
        const openPaper = ease(t, .861, .883);

        lens(plates.lake, mix(1, portrait ? 1.46 : 1.67, lakeMove), mix(.5, portrait ? .55 : .67, lakeMove), .505);
        opacity(plates.approach.plate, ease(t, .126, .2));
        lens(plates.approach, mix(1.04, portrait ? 1.32 : 1.47, approachMove),
            mix(.5, portrait ? .62 : .70, approachMove), mix(.5, .54, approachMove));

        // The doorway and the room share the same three panes. Match their position as the jamb passes the lens.
        const doorZoom = clamp(box.width / (plates.door.width * (portrait ? .72 : .303)), 1.6, 3.45);
        opacity(plates.door.plate, fadeToDoor);
        lens(plates.door, mix(1, doorZoom * 1.04, doorMove), mix(.5, portrait ? .555 : .594, doorMove), mix(.5, .452, doorMove));
        const desk = plates.desk.plate;
        opacity(desk, settleAtDesk);
        desk.parentElement.style.setProperty('--desk-light', settleAtDesk.toFixed(3));
        lens(plates.desk, mix(1.045, portrait ? 2.46 : 3.2, deskMove),
            mix(.5, .48, deskMove), mix(.5, .718, deskMove));

        opacity(plates.paper.plate, openPaper);
        lens(plates.paper, mix(1, portrait ? 1.72 : 2.19, pageMove), mix(.5, portrait ? .32 : .505, pageMove), .5);
        opacity(page, ease(t, .938, .994));

        // Let the dark timbers cover the edit between the shore path and the front step.
        opacity(cut, ease(t, .297, .354) * (1 - ease(t, .361, .43)) * .78);
        showCopy(copies.lake, 1 - ease(t, .027, .128), -30 * ease(t, .027, .17));
        showCopy(copies.door, ease(t, .389, .437) * (1 - ease(t, .501, .571)), 18 * (1 - ease(t, .381, .437)));
        showCopy(copies.desk, ease(t, .675, .725) * (1 - ease(t, .787, .838)), 14 * (1 - ease(t, .675, .725)));

        const indexAmount = 1 - ease(t, .855, .938);
        opacity(index, indexAmount);
        index.toggleAttribute('inert', indexAmount < .75);
        const chapter = t < .368 ? 0 : t < .647 ? 1 : t < .886 ? 2 : 3;
        if (currentChapter !== chapter) {
            links[currentChapter]?.removeAttribute('aria-current');
            links[chapter].setAttribute('aria-current', 'step');
            currentChapter = chapter;
        }
    }

    function schedule() {
        if (!active || scheduled) return;
        scheduled = true;
        requestAnimationFrame(paint);
    }

    function prepareAssets() {
        const pending = Object.values(plates).filter(shot => shot.image.dataset.src).map(({ plate, image }) =>
            new Promise((resolve, reject) => {
                scope.onCleanup(resolve);
                scope.listen(image, 'load', resolve, { once: true });
                scope.listen(image, 'error', reject, { once: true });
                plate.querySelectorAll('source[data-srcset]').forEach(source => { source.srcset = source.dataset.srcset; });
                image.src = image.dataset.src;
            }));
        return Promise.all(pending);
    }

    function disable() {
        active = false;
        extras.forEach(element => { element.hidden = true; });
        story.classList.remove('film-ready');
        scope.body.classList.remove('has-film', 'is-past-film');
        for (let index = markers.length - 1; index >= 0; index--) {
            fallbackPositions[index].before(markers[index]);
        }
        writing.style.removeProperty('--writing-entry');
        stepInside.href = '#inside';
        Object.values(plates).forEach(({ plate }) => {
            plate.style.removeProperty('opacity');
            plate.style.removeProperty('transform');
        });
        Object.values(copies).forEach(({ copy, links: controls }) => {
            copy.style.removeProperty('opacity');
            copy.style.removeProperty('transform');
            controls.forEach(anchor => anchor.removeAttribute('tabindex'));
        });
    }

    async function updateMode() {
        if (!enabled()) { if (active) disable(); return; }
        if (active) return;
        try {
            await (assets ??= prepareAssets());
        } catch {
            return; // The static journey already has all of its copy and stops.
        }
        if (!scope.active || !enabled() || active) return;
        if (scrollY > stage.clientHeight * .65 && !location.hash) return;

        active = true;
        extras.forEach(element => { element.hidden = false; });
        // Waypoints follow the document while the camera stays pinned to the viewport.
        story.append(...markers);
        scope.body.classList.add('has-film');
        story.classList.add('film-ready');
        stepInside.href = '#approach';
        measure();
    }

    new ResizeObserver(measure).observe(stage);
    Object.values(plates).forEach(({ image }) => scope.listen(image, 'load', measure));
    scope.listen(window, 'scroll', schedule, { passive: true });
    scope.listen(preference, 'change', updateMode);
    return updateMode();
}
