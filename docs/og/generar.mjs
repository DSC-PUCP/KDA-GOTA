// Genera KDA_front/assets/og.png a partir de og.html.  Uso: node docs/og/generar.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tipos = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const servidor = createServer(async (req, res) => {
	try {
		const archivo = path.join(raiz, new URL(req.url, 'http://x').pathname);
		res.setHeader('Content-Type', tipos[path.extname(archivo)] || 'application/octet-stream');
		res.end(await readFile(archivo));
	} catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => servidor.once('listening', ok));

const navegador = await chromium.launch();
try {
	const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
	await pagina.goto(`http://127.0.0.1:${servidor.address().port}/docs/og/og.html`);
	await pagina.waitForSelector('body[data-listo]', { timeout: 30_000 });
	await pagina.evaluate(() => document.fonts.ready);
	await pagina.screenshot({ path: path.join(raiz, 'KDA_front/assets/og.png') });
} finally {
	await navegador.close();
	servidor.close();
}
