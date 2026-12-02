import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DB_PATH = ':memory:';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'devis-test-'));
process.env.JWT_SECRET ||= 'secret-de-test-suffisamment-long';
process.env.ANTHROPIC_API_KEY = '';
