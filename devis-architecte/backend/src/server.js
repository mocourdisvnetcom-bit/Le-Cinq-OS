import { config } from './config.js';
import { createApp } from './app.js';

createApp().listen(config.port, () => {
  console.log(`API devis-architecte sur http://localhost:${config.port}`);
});
