import app from './app';
import { env } from './lib/env';
import { startJobs } from './jobs';

app.listen(env.port, () => { console.log(`API ready on http://localhost:${env.port}`); startJobs(); });
