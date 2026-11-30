const fs = require('node:fs');
const { marked } = require('../js/vendor/marked.min.js');

const documents = JSON.parse(fs.readFileSync(0, 'utf8'));
const site = 'https://writecabin.com';
const articles = documents.map(({ markdown, source }) => marked.parse(markdown, {
    walkTokens(token) {
        if (token.type !== 'image' || !token.href || /^(?:[a-z][a-z\d+.-]*:|[\/#])/i.test(token.href)) return;
        const url = new URL(token.href, new URL(source, site));
        token.href = `${url.pathname}${url.search}${url.hash}`;
    },
}));
process.stdout.write(JSON.stringify(articles));
