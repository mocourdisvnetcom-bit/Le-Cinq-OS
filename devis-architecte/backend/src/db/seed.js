import { getDb, seedMateriaux } from './index.js';

const db = getDb();
const ajout = seedMateriaux(db);
const { n } = db.prepare('SELECT COUNT(*) AS n FROM materiaux WHERE cabinet_id IS NULL').get();
console.log(`Matériaux ajoutés : ${ajout} — total bibliothèque par défaut : ${n}`);
