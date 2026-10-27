import { openDatabase } from './db.js';
import { createApp } from './app.js';
const db = openDatabase();
const server = createApp(db).listen(Number(process.env.PORT || 3001), '0.0.0.0', () =>
  console.log(`Frame API ready at http://localhost:${process.env.PORT || 3001}`),
);
function close() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
