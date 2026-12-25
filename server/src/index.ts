import { app } from './app.js';
import { startCommentary } from './commentary.js';
import { initDb } from './db.js';
import { startSimulator } from './engine.js';
import { attachHub } from './hub.js';
import { startSummaries } from './summary.js';

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
await initDb();
const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, () => console.log(`API and WebSocket on :${port}`));
attachHub(server);
startCommentary();
startSummaries();
startSimulator();
