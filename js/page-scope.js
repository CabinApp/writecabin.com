// A replaced document body releases its listeners, observers and scheduled work together.
export class PageScope {
    active = true;
    body = document.body;
    controller = new AbortController();
    cleanups = [];
    frames = new Set();
    timers = new Set();

    constructor() {
        const scope = this;
        this.env = {
            requestAnimationFrame(callback) {
                const id = requestAnimationFrame(time => {
                    scope.frames.delete(id);
                    callback(time);
                });
                scope.frames.add(id);
                return id;
            },
            setTimeout(callback, delay) {
                if (!scope.active) return undefined;
                const id = setTimeout(() => {
                    scope.timers.delete(id);
                    callback();
                }, delay);
                scope.timers.add(id);
                return id;
            },
            clearTimeout(id) {
                scope.timers.delete(id);
                clearTimeout(id);
            },
            ResizeObserver: class extends ResizeObserver {
                constructor(callback) {
                    super((...args) => { if (scope.active) callback(...args); });
                    scope.onCleanup(() => this.disconnect());
                }
            },
        };
    }

    listen(target, type, listener, options) {
        target.addEventListener(type, listener, { ...options, signal: this.controller.signal });
    }

    onCleanup(callback) {
        this.cleanups.push(callback);
    }

    cleanup() {
        if (!this.active) return;
        this.active = false;
        this.controller.abort();
        this.frames.forEach(cancelAnimationFrame);
        this.timers.forEach(clearTimeout);
        this.cleanups.reverse().forEach(callback => callback());
    }
}
