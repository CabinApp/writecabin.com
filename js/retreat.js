const manuscriptKey = 'cabin.retreat.manuscript';

export function mount(scope) {
    if (new URLSearchParams(location.search).has('reduced-motion')) document.body.classList.add('is-reduced');
    mountMenu(scope);

    const back = document.querySelector('[data-router-back]');
    if (back) back.hidden = false;

    const manuscript = document.querySelector('#manuscript-text');
    if (manuscript) mountManuscript(scope, manuscript);

    const workspace = document.querySelector('[data-workspace]');
    if (workspace) mountWorkspace(scope, workspace);
}

function mountMenu(scope) {
    const button = document.querySelector('.menu-toggle');
    const header = button.closest('.site-header');
    const menu = document.getElementById(button.getAttribute('aria-controls'));
    const setExpanded = expanded => button.setAttribute('aria-expanded', String(expanded));
    const isExpanded = () => button.getAttribute('aria-expanded') === 'true';

    button.hidden = false;
    header.classList.add('has-menu');
    scope.listen(button, 'click', () => setExpanded(!isExpanded()));
    scope.listen(menu, 'click', event => {
        if (event.target.closest('a')) {
            if (isExpanded()) button.focus();
            setExpanded(false);
        }
    });
    scope.listen(header, 'keydown', event => {
        if (event.key !== 'Escape' || !isExpanded()) return;
        setExpanded(false);
        button.focus();
    });
    scope.listen(document, 'pointerdown', event => {
        if (!header.contains(event.target) && isExpanded()) setExpanded(false);
    });
    scope.listen(window.matchMedia('(max-width: 640px)'), 'change', event => {
        if (!event.matches) setExpanded(false);
    });
}

function mountManuscript(scope, text) {
    const status = document.getElementById('manuscript-status');
    const download = document.querySelector('[data-download-page]');
    const unavailable = 'Browser storage is unavailable. Save a text copy to keep your page.';

    try {
        text.value = localStorage.getItem(manuscriptKey) ?? '';
        status.textContent = text.value ? 'Saved in this browser.' : 'Saves as you write.';
    } catch {
        status.textContent = unavailable;
    }

    text.disabled = false;
    download.hidden = false;
    download.disabled = !text.value;

    scope.listen(text, 'input', () => {
        let message;
        try {
            if (text.value) localStorage.setItem(manuscriptKey, text.value);
            else localStorage.removeItem(manuscriptKey);
            message = text.value ? 'Saved in this browser.' : 'Saves as you write.';
        } catch {
            message = unavailable;
        }
        if (status.textContent !== message) status.textContent = message;
        download.disabled = !text.value;
    });

    scope.listen(window, 'storage', event => {
        if (event.key !== manuscriptKey || document.activeElement === text) return;
        text.value = event.newValue ?? '';
        status.textContent = text.value ? 'Saved in this browser.' : 'Saves as you write.';
        download.disabled = !text.value;
    });

    scope.listen(download, 'click', () => {
        const url = URL.createObjectURL(new Blob([text.value], { type: 'text/plain;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'my-cabin-page.txt';
        link.click();
        // Let the browser start the download before releasing its source.
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
}

function mountWorkspace(scope, workspace) {
    const list = workspace.querySelector('[role="tablist"]');
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
    const layout = workspace.querySelector('.layout');
    const cinematic = matchMedia('(min-width: 1000px) and (min-height: 700px) and (prefers-reduced-motion: no-preference)');
    let selected = -1;
    let manual = false;
    let scheduled = false;

    function select(index) {
        if (selected === index) return;
        selected = index;
        tabs.forEach((tab, position) => {
            const active = position === index;
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
            panels[position].hidden = !active;
        });
    }

    panels.forEach((panel, index) => {
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tabs[index].id);
        panel.tabIndex = 0;
    });
    select(0);
    list.hidden = false;

    function advance() {
        scheduled = false;
        if (!workspace.hasAttribute('data-cinematic-workspace')) return;
        const bounds = workspace.getBoundingClientRect();
        if (bounds.top > window.innerHeight || bounds.bottom < 0) {
            manual = false;
            return;
        }
        if (manual || workspace.contains(document.activeElement)) return;
        const travel = Math.max(1, bounds.height - layout.offsetHeight);
        const progress = Math.min(1, Math.max(0, -bounds.top / travel));
        select(Math.min(tabs.length - 1, Math.floor(progress * tabs.length)));
    }

    function setLayout() {
        const animated = cinematic.matches && !scope.body.classList.contains('is-reduced') && !navigator.connection?.saveData;
        workspace.toggleAttribute('data-cinematic-workspace', animated);
        list.setAttribute('aria-orientation', animated ? 'vertical' : 'horizontal');
        advance();
    }

    scope.listen(cinematic, 'change', setLayout);
    scope.listen(window, 'scroll', () => {
        if (scheduled || !workspace.hasAttribute('data-cinematic-workspace')) return;
        scheduled = true;
        scope.env.requestAnimationFrame(advance);
    }, { passive: true });
    setLayout();

    tabs.forEach((tab, index) => {
        scope.listen(tab, 'click', () => { manual = true; select(index); });
        scope.listen(tab, 'keydown', event => {
            const vertical = list.getAttribute('aria-orientation') === 'vertical';
            const targets = {
                [vertical ? 'ArrowDown' : 'ArrowRight']: (index + 1) % tabs.length,
                [vertical ? 'ArrowUp' : 'ArrowLeft']: (index + tabs.length - 1) % tabs.length,
                Home: 0,
                End: tabs.length - 1,
            };
            const target = targets[event.key];
            if (typeof target !== 'number') return;
            event.preventDefault();
            manual = true;
            select(target);
            tabs[target].focus();
        });
    });
}
