// Punto único de acceso a la BD. "#database" se resuelve según la plataforma
// (ver "imports" en package.json): SQLite en archivo con Node, D1 en Cloudflare.
export { default, connectToDatabase } from '#database';
