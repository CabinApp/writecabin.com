const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

const origin = 'http://127.0.0.1:8766';
const postSlugs = [
    'giving-cabin-its-shape', 'the-minimum-lovable-cabin', 'defining-cabin', 'welcome-to-cabin',
];

async function navigate(page, path) {
    const response = await page.goto(origin + path);
    assert.equal(response.status(), 200, path);
}

async function assertLayout(page) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
    assert.equal(await page.locator('main h1').count(), 1);
    await page.waitForFunction(() => [...document.querySelectorAll('img[fetchpriority="high"]')]
        .every(image => image.complete && image.naturalWidth));
}

async function pose(locator) {
    await locator.evaluate(el => new Promise(resolve => {
        function read() {
            if (el.dataset.camera) resolve();
            else requestAnimationFrame(read);
        }
        read();
    }));
    return (await locator.getAttribute('data-camera')).split(',').map(Number);
}

async function positionAt(locator, progress) {
    await locator.evaluate((element, value) => {
        const height = element.querySelector('[data-world-host]').clientHeight;
        const top = element.getBoundingClientRect().top + scrollY;
        scrollTo({ top: top + value * (element.offsetHeight - height), behavior: 'instant' });
    }, progress);
}

async function waitForProgress(page, world, expected) {
    await page.waitForFunction(([name, progress]) => {
        const actual = document.querySelector('[data-world="' + name + '"]')?.dataset.progress;
        return actual !== undefined && Math.abs(Number(actual) - progress) < .022;
    }, [world, expected], { timeout: 20000 });
}

async function run() {
    const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
        headless: true,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await navigate(page, '/');
        const lake = page.locator('[data-world="refuge"]');
        await lake.locator('canvas').waitFor({ state: 'attached' });
        const opening = await pose(lake);
        assert.ok(opening[2] > 35 && opening[1] < 2.4, 'The journey starts at eye level on open water');
        assert.ok(Number(await lake.getAttribute('data-triangles')) > 20000);
        await lake.locator('canvas').evaluate(canvas => { canvas.dataset.testSurface = 'same'; });
        await page.getByRole('link', { name: 'Cross the lake' }).click();
        await page.waitForURL('**/#approach');
        await waitForProgress(page, 'refuge', .30);
        const water = await pose(lake);
        assert.ok(water[2] > 17 && water[2] < opening[2]);
        assert.notEqual(water[0], opening[0], 'The lake route bends in physical space');
        await page.goBack();
        await page.waitForFunction(() => scrollY < 3);
        await positionAt(lake, .56);
        await waitForProgress(page, 'refuge', .56);
        const dock = await pose(lake);
        assert.ok(dock[2] > 3.46 && dock[2] < 9);
        await positionAt(lake, .74);
        await waitForProgress(page, 'refuge', .74);
        const interior = await pose(lake);
        assert.ok(interior[2] < 3.46 && interior[2] > -3.46);
        assert.ok(Number(await lake.getAttribute('data-door')) > .98, 'Both panels clear the entry');
        await positionAt(lake, .95);
        await waitForProgress(page, 'refuge', .95);
        const desk = await pose(lake);
        assert.ok(desk[0] > interior[0] + 1 && desk[2] < 0);
        assert.equal(await lake.locator('canvas').getAttribute('data-test-surface'), 'same');
        assert.equal(await lake.locator('canvas').evaluate(canvas => {
            const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
            return !!gl && !gl.isContextLost();
        }), true);
        await page.getByRole('link', { name: 'Write a line' }).click();
        await page.waitForURL('**/#your-page');
        const manuscript = page.getByRole('textbox', { name: 'Your page' });
        await manuscript.fill('The lake held the last of the light.');
        await page.reload();
        await page.waitForFunction(() => document.querySelector('#manuscript-text').value === 'The lake held the last of the light.');
        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Save as text' }).click();
        const download = await downloadPromise;
        assert.equal(await fs.readFile(await download.path(), 'utf8'), 'The lake held the last of the light.');
        await page.getByRole('tab', { name: 'Deep Writing' }).focus();
        await page.keyboard.press('ArrowDown');
        assert.equal(await page.getByRole('tab', { name: 'Manuscript' }).getAttribute('aria-selected'), 'true');
        await page.keyboard.press('End');
        assert.equal(await page.getByRole('tabpanel', { name: 'Notes' }).count(), 1);
        await page.getByRole('tabpanel', { name: 'Notes' }).getByRole('img').scrollIntoViewIfNeeded();
        await page.waitForFunction(() => document.querySelector('#view-notes img').naturalWidth > 0);
        console.log('WebGL lake camera, physical doorway, desk pose, local writing, download and preview tabs passed');

        await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Blog' }).click();
        const cards = page.locator('.blog-card');
        await cards.first().waitFor();
        assert.deepEqual(await cards.evaluateAll(entries => entries.map(el => el.getAttribute('href'))), postSlugs.map(slug => '/blog/' + slug));
        await cards.first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        const scrollBefore = await page.evaluate(() => scrollY);
        await cards.first().click();
        await page.waitForURL('**/blog/giving-cabin-its-shape');
        await page.locator('.article-content').waitFor();
        assert.match(await page.locator('link[rel="canonical"]').getAttribute('href'), /writecabin\.com\/blog\/giving-cabin-its-shape$/);
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.getByRole('button', { name: 'Copy article link' }).click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), page.url());
        const enlarge = page.getByRole('button', { name: /^Enlarge image/ }).first();
        await enlarge.focus();
        await page.keyboard.press('Enter');
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        assert.equal(await enlarge.evaluate(button => button === document.activeElement), true);
        await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
        await page.waitForFunction(() => document.querySelector('.article-progress span').style.transform === 'scaleX(1)');
        await page.goBack();
        await cards.first().waitFor();
        await page.waitForFunction(y => Math.abs(scrollY - y) < 3, scrollBefore);
        await navigate(page, '/blog.html?post=defining-cabin');
        await page.waitForURL('**/blog/defining-cabin');
        await page.locator('.article-content').waitFor();
        console.log('Article URLs, clipboard, lightbox, reading progress, legacy links and history passed');

        await navigate(page, '/roadmap/');
        const trail = page.locator('[data-world="trail"]');
        await trail.locator('canvas').waitFor({ state: 'attached' });
        assert.equal(await trail.getAttribute('data-waymarks'), '12');
        const foot = await pose(trail);
        await page.getByRole('link', { name: 'Find the current stage' }).click();
        await page.waitForURL('**/roadmap#stage-6');
        await page.waitForFunction(() => document.querySelector('[data-world="trail"]')?.dataset.nearStage === '6');
        assert.equal(await page.locator('.trail-focus h2').textContent(), 'Prototype');
        const middle = await pose(trail);
        await positionAt(trail, .9);
        await waitForProgress(page, 'trail', .9);
        const ridge = await pose(trail);
        assert.ok(foot[2] - middle[2] > 35 && middle[2] - ridge[2] > 29);
        assert.ok(ridge[1] > foot[1] + 13, 'The camera climbs the terrain');
        assert.notEqual(middle[0], ridge[0], 'The camera follows the winding footpath');
        console.log('Mountain camera climbs and follows the trail through 12 physical signposts');
        await navigate(page, '/about/');
        const maker = page.locator('[data-world="maker"]');
        await maker.evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
        await maker.locator('canvas').waitFor({ state: 'attached' });
        await positionAt(maker, .32);
        await waitForProgress(page, 'maker', .32);
        const notebook = await pose(maker);
        await positionAt(maker, .88);
        await waitForProgress(page, 'maker', .88);
        assert.notDeepEqual(await pose(maker), notebook);
        console.log('Maker-desk camera moves between the original model’s physical objects');

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await navigate(page, '/');
        await page.locator('[data-world="refuge"] canvas').waitFor({ state: 'attached' });
        assert.equal(await page.locator('.world-motion').count(), 0);
        assert.equal(await page.getByRole('heading', { name: 'A quiet place for stories to grow.' }).isVisible(), true);
        await page.setViewportSize({ width: 390, height: 844 });
        const menu = page.getByRole('button', { name: 'Menu' });
        await menu.focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        await menu.click();
        await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Roadmap' }).click();
        await page.waitForURL('**/roadmap');
        await page.getByRole('link', { name: 'Find the current stage' }).click();
        await page.waitForURL('**/roadmap#stage-6');
        assert.equal(await page.locator('.trail-stop.complete').count(), 5);
        assert.equal(await page.locator('.trail-stop[aria-current="step"] h2').textContent(), 'Prototype');
        assert.equal(await page.locator('.trail-stop.future').count(), 6);

        const response = await page.goto(origin + '/wrong-turn');
        assert.equal(response.status(), 404);
        await page.getByRole('link', { name: 'Back to Cabin' }).click();
        await page.waitForURL(origin + '/');
        console.log('Reduced motion, keyboard navigation, roadmap and 404 recovery passed');

        await context.addInitScript(() => {
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
                if (/^webgl|experimental-webgl$/.test(kind)) return null;
                return original.call(this, kind, ...args);
            };
        });
        for (const width of [320, 390, 768, 1024, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            for (const path of ['/', '/about/', '/philosophy/', '/roadmap/', '/blog/']) {
                await navigate(page, path);
                await assertLayout(page);
                if (path === '/' || path === '/roadmap/' || path === '/about/') {
                    await page.waitForFunction(() => document.querySelector('[data-world]')?.dataset.spatialState === 'fallback');
                    assert.equal(await page.locator('[data-world] canvas').count(), 0);
                }
            }
        }
        assert.deepEqual(errors, []);
        await context.close();

        const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
        const staticPage = await staticContext.newPage();
        for (const slug of postSlugs) {
            await navigate(staticPage, `/blog/${slug}/`);
            assert.ok((await staticPage.locator('.article-content').innerText()).length > 300);
        }
        await navigate(staticPage, '/');
        assert.equal(await staticPage.locator('[data-workspace] figure').count(), 4);
        assert.equal(await staticPage.getByRole('navigation', { name: 'Primary navigation' }).isVisible(), true);
        console.log('Responsive layouts, readable static routes and browser error checks passed');
        await staticContext.close();
    } finally {
        await browser.close();
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
