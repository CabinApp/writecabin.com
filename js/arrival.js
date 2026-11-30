const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const mix = (start, end, amount) => start + (end - start) * amount;
function ease(value, start, end) {
    const amount = clamp((value - start) / (end - start));
    return amount * amount * (3 - 2 * amount);
}

export function mount(scope) {
    const story = document.querySelector('[data-film]');
    const stage = story.querySelector('.film-stage');
    const exterior = stage.querySelector('[data-film-plate="lake"]');
    const interior = stage.querySelector('[data-film-plate="desk"]');
    const interiorImage = interior.querySelector('img');
    const shoreCopy = makeCopy(stage.querySelector('[data-film-copy="lake"]'));
    const roomCopy = makeCopy(stage.querySelector('[data-film-copy="desk"]'));
    const paper = story.querySelector('.film-page-wash');
    const cut = story.querySelector('.film-cut');
    const writing = document.querySelector('.writing-layout');
    const workspace = document.querySelector('.workspace');
    const header = document.querySelector('.site-header');
    const markers = [...story.querySelectorAll('[data-film-point]')];
    const fallbackPositions = markers.map(marker => marker.nextElementSibling);
    const preference = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 600px)');
    const mobile = matchMedia('(max-width: 640px)');
    const explicitReduction = new URLSearchParams(location.search).has('reduced-motion');
    const enabled = () => preference.matches && !explicitReduction && !navigator.connection?.saveData;
    const { requestAnimationFrame, ResizeObserver } = scope.env;
    let cover;
    let desk;
    let prepared;
    let active = false;
    let scheduled = false;
    let stageWidth;
    let stageHeight;
    let travel;

    function frame(plate) {
        const image = plate.querySelector('img');
        const aspect = image.naturalWidth / image.naturalHeight || 1672 / 941;
        return { plate, width: Math.max(stageWidth, stageHeight * aspect), height: Math.max(stageHeight, stageWidth / aspect) };
    }

    function measure() {
        if (!active) return;
        stageWidth = stage.clientWidth;
        stageHeight = stage.clientHeight;
        travel = story.offsetHeight - stageHeight;
        cover = frame(exterior);
        desk = frame(interior);
        markers.forEach(marker => { marker.style.top = `${travel * Number(marker.dataset.filmPoint)}px`; });
        paint();
    }

    function move({ plate, width, height }, scale, x, y) {
        const marginX = (scale - 1) * stageWidth / 2;
        const marginY = (scale - 1) * stageHeight / 2;
        const shiftX = clamp((.5 - x) * width * scale, -marginX, marginX);
        const shiftY = clamp((.5 - y) * height * scale, -marginY, marginY);
        plate.style.transform = `translate3d(${shiftX.toFixed(2)}px, ${shiftY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    }

    function paint() {
        scheduled = false;
        if (!active || !travel) return;
        const top = story.getBoundingClientRect().top;
        const t = clamp(-top / travel);
        const inRoom = t >= .354;
        const onPage = t >= .823;
        const portrait = mobile.matches;
        story.dataset.scene = onPage ? 'page' : inRoom ? 'room' : 'shore';
        scope.body.classList.toggle('is-past-film', onPage && workspace.getBoundingClientRect().top > header.offsetHeight / 2);
        writing.style.setProperty('--writing-entry', ease(t, .842, .931).toFixed(3));
        writing.toggleAttribute('data-writing-available', t >= .91);
        if (top < -travel - stageHeight || top > stageHeight) return;

        const walk = ease(t, .012, .354);
        const lean = ease(t, .606, .838);
        move(cover, mix(1, portrait ? 1.31 : 1.58, walk), mix(.5, portrait ? .54 : .70, walk), .479);
        move(desk, mix(1.004, portrait ? 1.52 : 1.81, lean), mix(.5, portrait ? .54 : .67, lean), mix(.5, .64, lean));

        // Cut while dark. Outside and inside never overlap as two photographs.
        opacity(cut, ease(t, .294, .351) * (1 - ease(t, .361, .423)));
        opacity(interior, inRoom ? 1 : 0);
        interior.parentElement.style.setProperty('--desk-light', inRoom ? '1' : '0');
        showCopy(shoreCopy, 1 - ease(t, .074, .222), -18 * walk);
        const arrive = ease(t, .416, .481);
        showCopy(roomCopy, arrive * (1 - ease(t, .622, .749)), 14 * (1 - arrive));

        const open = ease(t, .767, .87);
        paper.style.setProperty('--paper-radius', `${mix(0, 135, open).toFixed(2)}%`);
        opacity(paper, ease(t, .783, .824));
    }

    function schedule() {
        if (!active || scheduled) return;
        scheduled = true;
        requestAnimationFrame(paint);
    }

    function prepareRoom() {
        if (interiorImage.complete && interiorImage.naturalWidth) return Promise.resolve(true);
        return new Promise(resolve => {
            scope.onCleanup(() => resolve(false));
            scope.listen(interiorImage, 'load', () => resolve(true), { once: true });
            scope.listen(interiorImage, 'error', () => resolve(false), { once: true });
            interiorImage.loading = 'eager';
        });
    }

    function disable() {
        active = false;
        cut.hidden = paper.hidden = true;
        story.classList.remove('film-ready');
        scope.body.classList.remove('has-film', 'is-past-film');
        delete story.dataset.scene;
        for (let index = markers.length - 1; index >= 0; index--) fallbackPositions[index].before(markers[index]);
        writing.style.removeProperty('--writing-entry');
        for (const plate of [exterior, interior]) {
            plate.style.removeProperty('opacity');
            plate.style.removeProperty('transform');
        }
        for (const { copy, links } of [shoreCopy, roomCopy]) {
            copy.style.removeProperty('opacity');
            copy.style.removeProperty('transform');
            links.forEach(link => link.removeAttribute('tabindex'));
        }
    }

    async function updateMode() {
        if (!enabled()) { if (active) disable(); return; }
        if (active) return;
        if (!await (prepared ??= prepareRoom()) || !scope.active || !enabled() || active) return;
        if (scrollY > stage.clientHeight * .65 && !location.hash) return;
        active = true;
        cut.hidden = paper.hidden = false;
        // Waypoints follow the document while the camera stays pinned to the viewport.
        story.append(...markers);
        scope.body.classList.add('has-film');
        story.classList.add('film-ready');
        measure();
    }

    new ResizeObserver(measure).observe(stage);
    scope.listen(exterior.querySelector('img'), 'load', measure);
    scope.listen(interiorImage, 'load', measure);
    scope.listen(window, 'scroll', schedule, { passive: true });
    scope.listen(preference, 'change', updateMode);
    return updateMode();
}

function opacity(element, amount) {
    element.style.opacity = amount.toFixed(3);
}

function makeCopy(copy) {
    return { copy, links: [...copy.querySelectorAll('a')] };
}

function showCopy({ copy, links }, amount, rise) {
    opacity(copy, amount);
    copy.style.transform = `translateY(${rise.toFixed(2)}px)`;
    const available = amount > .72;
    copy.toggleAttribute('data-available', available);
    links.forEach(link => { link.tabIndex = available ? 0 : -1; });
}
