const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const home = 'http://127.0.0.1:8766';
const journey = '[data-refuge-journey]';
const video = '[data-refuge-video]';
const motion = '[data-refuge-motion]';
const visibleVideo = journey + ' video.is-current';
const mediaPath = media => new URL(media.currentSrc).pathname;

async function seek(page, progress) {
    await page.locator(journey).evaluate((section, fraction) => {
        const stage = section.querySelector('.refuge-stage');
        const top = section.getBoundingClientRect().top + scrollY;
        const travel = section.offsetHeight - stage.offsetHeight;
        scrollTo({ top: top + travel * fraction, behavior: 'instant' });
    }, progress);
    await page.waitForFunction(({ selector, expected }) => {
        const media = document.querySelector(selector);
        return media && !media.seeking && media.readyState >= 2 && Math.abs(media.currentTime - expected) < 0.07;
    }, { selector: visibleVideo, expected: progress * 359 / 30 });
}

async function main() {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const desktopWebm = url => url.pathname.endsWith('/lake-arrival-desktop.webm');
        let releaseDetail;
        const detailGate = new Promise(resolve => { releaseDetail = resolve; });
        await page.route(desktopWebm, async route => {
            await detailGate;
            await route.continue();
        });

        await page.goto(home);
        await page.waitForSelector(journey + '.is-live');
        await page.waitForSelector(motion + '[src]');
        assert.equal(await page.locator(video).getAttribute('src'), null);
        assert.equal(await page.locator(visibleVideo).count(), 0);
        assert.equal(await page.locator('.paper-grain').count(), 0);
        assert.match(await page.locator('.refuge-fallback img').evaluate(image => new URL(image.currentSrc).pathname), /desktop\.webp$/);
        try {
            await seek(page, 0.28);
            await page.waitForSelector('[data-walk-copy="1"]:visible');
            assert.match(await page.locator(visibleVideo).evaluate(mediaPath), /motion\.mp4$/);
            await seek(page, 0.96);
            await seek(page, 0.28);
        } finally {
            releaseDetail();
        }
        await page.waitForSelector(video + '.is-current');
        await page.unroute(desktopWebm);
        const desktopStream = await page.locator(video).evaluate(media => ({
            path: new URL(media.currentSrc).pathname, width: media.videoWidth, height: media.videoHeight,
        }));
        assert.match(desktopStream.path, /desktop\.webm$/);
        assert.deepEqual([desktopStream.width, desktopStream.height], [1920, 1080]);
        await seek(page, 0.96);
        await page.waitForSelector('[data-walk-copy="3"]:visible');
        await seek(page, 0.12);
        await page.waitForSelector('[data-walk-copy="0"]:visible');
        assert.equal(await page.locator(journey + ' canvas').count(), 0);
        await page.locator('.refuge-skip').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => location.hash === '#room-assembles' && Math.abs(
            document.querySelector('#room-assembles').getBoundingClientRect().top -
            document.querySelector('[data-header]').getBoundingClientRect().height
        ) < 8);
        console.log('Desktop scrub, reverse, and keyboard skip passed');

        await page.evaluate(() => CabinRouter.navigate('/blog'));
        await page.waitForSelector('.blog-card');
        assert.equal(await page.locator(video).count(), 0);
        await page.evaluate(() => scrollTo(0, 600));
        const before = await page.evaluate(() => scrollY);
        await page.locator('.blog-card').first().click();
        await page.waitForSelector('.article-content');
        assert.ok(await page.locator('.article-content').innerText());
        await page.goBack();
        await page.waitForFunction(expected => Math.abs(scrollY - expected) < 3, before);
        console.log('Blog click and scroll restoration passed');

        for (let visit = 0; visit < 3; visit += 1) {
            await page.evaluate(() => CabinRouter.navigate('/about'));
            await page.waitForSelector('[data-maker-desk-world] canvas');
            assert.equal(await page.locator('[data-maker-desk-world] canvas').count(), 1);
            await page.evaluate(() => CabinRouter.navigate('/philosophy'));
            assert.equal(await page.locator('[data-maker-desk-world] canvas').count(), 0);
        }
        console.log('Repeated scene cleanup passed');

        await page.goto(home + '/roadmap');
        await page.locator('.site-nav a[href="/about"]').click();
        await page.waitForSelector('[data-maker-desk].is-live');
        console.log('Roadmap navigation passed');

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.reload();
        await page.waitForSelector('[data-maker-desk].is-static');
        assert.ok(await page.locator('.maker-desk-transcript').evaluate(element => element.getBoundingClientRect().width > 300));
        await page.goto(home);
        await page.waitForSelector(journey + '.is-static');
        assert.equal(await page.locator(video).getAttribute('src'), null);
        assert.equal(await page.locator(motion).getAttribute('src'), null);
        await page.waitForSelector('#home-title:visible');
        console.log('Reduced motion passed for both experiences');

        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.route(url => url.pathname.endsWith('/lake-arrival-desktop.webm'), route => route.abort());
        await page.goto(home);
        await page.waitForSelector(journey + '.is-live');
        await seek(page, 0.42);
        await page.waitForSelector(video + '.is-current');
        assert.match(await page.locator(video).evaluate(mediaPath), /desktop\.mp4$/);
        await page.route(url => url.pathname.endsWith('/lake-arrival-desktop.mp4'), route => route.abort());
        await page.reload();
        await page.waitForSelector(journey + '.is-live');
        await seek(page, 0.42);
        assert.match(await page.locator(visibleVideo).evaluate(mediaPath), /motion\.mp4$/);
        await seek(page, 0.16);
        await page.route(url => url.pathname.endsWith('/lake-arrival-motion.mp4'), route => route.abort());
        await page.reload();
        await page.waitForSelector(journey + '.is-live');
        await page.evaluate(() => scrollTo(0, 350));
        await page.waitForSelector(journey + '.is-static');
        assert.equal(await page.locator(video).getAttribute('src'), null);
        assert.ok(await page.locator('.refuge-fallback img').evaluate(image => image.complete && image.naturalWidth > 0));
        assert.ok(await page.locator('.refuge-skip').isVisible());
        console.log('Alternate codec and poster fallback passed');

        await page.route('**/maker-desk.glb', route => route.abort());
        await page.goto(home + '/about');
        await page.waitForSelector('[data-maker-desk].is-static');
        assert.ok(await page.locator('.maker-desk-fallback img').evaluate(image => image.complete && image.naturalWidth > 0));
        const response = await page.goto(home + '/no-page');
        assert.equal(response.status(), 404);
        assert.equal(await page.locator('header').count(), 0);
        assert.deepEqual(errors, []);
        console.log('Desk failure fallback and direct 404 passed');

        const phone = await browser.newPage({
            viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        });
        await phone.goto(home);
        await phone.waitForSelector(journey + '.is-live');
        assert.match(await phone.locator('.refuge-fallback img').evaluate(image => new URL(image.currentSrc).pathname), /mobile\.webp$/);
        assert.equal(await phone.locator(video).getAttribute('src'), null);
        await seek(phone, 0.74);
        await phone.waitForSelector(video + '.is-current');
        assert.match(await phone.locator(video).evaluate(mediaPath), /mobile\.(mp4|webm)$/);
        await seek(phone, 0.06);
        assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth === innerWidth));
        const phoneSkip = await phone.locator('.refuge-skip').boundingBox();
        assert.ok(phoneSkip.x >= 0 && phoneSkip.x + phoneSkip.width <= 390);
        console.log('Mobile poster, rendition, reverse and overflow checks passed');

        await phone.setViewportSize({ width: 320, height: 568 });
        await phone.reload();
        await phone.waitForSelector(journey + '.is-live');
        assert.ok(await phone.locator('.site-nav').evaluate(nav => nav.scrollWidth === nav.clientWidth));
        const smallSkip = await phone.locator('.refuge-skip').boundingBox();
        assert.ok(smallSkip.x + smallSkip.width <= 320 && smallSkip.y + smallSkip.height <= 568);
        console.log('Small phone navigation and workspace link are fully visible');

        const noScript = await browser.newPage({ javaScriptEnabled: false });
        await noScript.goto(home);
        await noScript.waitForSelector(journey + '.is-static #home-title');
        assert.ok(await noScript.locator('.refuge-skip').isVisible());
        console.log('No-script poster and workspace link passed');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
