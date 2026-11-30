export function mount(scope) {
    const article = document.querySelector('[data-article-mount]');
    if (!article) return;

    const content = article.querySelector('.article-content');
    const share = article.querySelector('[data-copy-post-link]');
    const progress = article.querySelector('[data-article-progress] span');
    const { requestAnimationFrame, ResizeObserver, setTimeout, clearTimeout } = scope.env;

    function onCopy(button, label, getText) {
        let timer;
        scope.listen(button, 'click', async () => {
            clearTimeout(timer);
            try {
                await copyText(getText());
                button.textContent = 'Copied';
            } catch {
                button.textContent = 'Copy failed';
            }
            timer = setTimeout(() => { button.textContent = label; }, 1800);
        });
    }

    share.hidden = false;
    onCopy(share, 'Copy article link', () => window.location.href);
    content.querySelectorAll('pre code').forEach(code => {
        window.hljs?.highlightElement(code);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'text-button code-copy-button';
        button.textContent = 'Copy code';
        button.setAttribute('aria-live', 'polite');
        code.parentElement.append(button);
        onCopy(button, 'Copy code', () => code.textContent);
    });

    let frame = null;
    const updateProgress = () => {
        if (frame !== null) return;
        frame = requestAnimationFrame(() => {
            frame = null;
            const viewport = window.visualViewport;
            const top = window.scrollY + (viewport?.offsetTop ?? 0);
            const bottom = (content.lastElementChild ?? content).getBoundingClientRect().bottom;
            const travel = window.scrollY + bottom - (viewport?.height ?? window.innerHeight);
            const ratio = travel <= 1 ? 1 : Math.min(1, Math.max(0, top / travel));
            progress.style.transform = `scaleX(${ratio})`;
        });
    };
    scope.listen(window, 'scroll', updateProgress, { passive: true });
    scope.listen(window, 'resize', updateProgress, { passive: true });
    if (window.visualViewport) {
        scope.listen(window.visualViewport, 'scroll', updateProgress, { passive: true });
        scope.listen(window.visualViewport, 'resize', updateProgress, { passive: true });
    }
    new ResizeObserver(updateProgress).observe(article);
    updateProgress();

    const images = [...content.querySelectorAll('img')].filter(image => !image.closest('a, button'));
    if (images.length && typeof HTMLDialogElement !== 'undefined') mountLightbox(scope, images);
}

async function copyText(value) {
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(value);
            return;
        } catch {
            // A denied clipboard permission can still allow the selection-based fallback.
        }
    }
    const previous = document.activeElement;
    const input = document.createElement('textarea');
    input.value = value;
    input.readOnly = true;
    input.className = 'sr-only';
    document.body.append(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    previous?.focus();
    if (!copied) throw new Error('Clipboard unavailable');
}

function mountLightbox(scope, images) {
    const dialog = document.createElement('dialog');
    dialog.className = 'article-lightbox';
    dialog.setAttribute('aria-label', 'Enlarged article image');
    dialog.innerHTML = '<button type="button" class="text-button">Close image</button><img alt="">';
    const close = dialog.querySelector('button');
    const preview = dialog.querySelector('img');
    scope.body.append(dialog);
    scope.onCleanup(() => dialog.remove());
    scope.listen(close, 'click', () => dialog.close());
    scope.listen(dialog, 'click', event => {
        if (event.target !== dialog) return;
        const bounds = dialog.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });

    images.forEach(image => {
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'article-image-trigger';
        trigger.setAttribute('aria-label', image.alt ? `Enlarge image: ${image.alt}` : 'Enlarge image');
        image.before(trigger);
        trigger.append(image);
        scope.listen(trigger, 'click', () => {
            preview.src = image.currentSrc || image.src;
            preview.alt = image.alt;
            dialog.showModal();
        });
    });
}
