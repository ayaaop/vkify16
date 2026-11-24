// Checks that the messenger override still preserves the selector contracts
// stock IM handlers query (see .devin/adapting_messages.md "Selectors we have
// to keep"). Run: `node tools/check-im-contracts.mjs`.
// Exits non-zero listing any missing contract.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsRoot = path.join(__dirname, '..', 'res', 'js');

const contracts = [
    'id="write"',
    'small-textarea',
    'content-editable',
    'messenger-app--input---messagebox',
    'post-horizontal',
    'post-vertical',
    'emoji_picker_entrypoint',
    'post-buttons',
    'messenger-app-end',
    // NOTE: 'm-mountain' is intentionally NOT here. Upstream 4c462220 owns
    // that class via updateMountainButton() (covered below); the IM sources must
    // not emit it statically or the pill pins visible. Covered instead:
    'messenger-mountain',
    'im-to-end',
    'messenger-app--header-wrap',
    'messages--peers-header-wrap',
    'im-new-interface-banner',
    // upstream 4c462220 parity smoke signals (JS method/prop names must be
    // present in the IM sources, not DOM selectors)
    'updateMountainButton',
    'isLoadingMore',
    'conversations.convs',
];

const imRoot = path.join(jsRoot, 'messenger');
const sources = [path.join(jsRoot, 'features', 'im.js'), ...fs.readdirSync(imRoot, { recursive: true })
    .filter(name => name.endsWith('.js')).map(name => path.join(imRoot, name))];
const src = sources.map(file => fs.readFileSync(file, 'utf8')).join('\n');

const missing = contracts.filter((s) => !src.includes(s));
if (missing.length > 0) {
    console.error(`[im-contracts] FAIL: missing selector contracts in source:\n  - ${missing.join('\n  - ')}`);
    process.exit(1);
}
console.log(`[im-contracts] OK: ${contracts.length} selector contracts present.`);
