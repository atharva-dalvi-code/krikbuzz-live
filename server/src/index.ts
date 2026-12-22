import { app } from './app.js';
import { initDb } from './db.js';

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
await initDb();
const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`API on :${port}`));
