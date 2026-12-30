import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// This repo ships its secrets in `env.local` (no leading dot). Vite only reads
// `.env*` files, so promote values from `env.local` into process.env first.
const loadRepoEnvFile = () => {
    for (const fileName of ['env.local', '.env.local', '.env']) {
        const filePath = path.resolve(process.cwd(), fileName);
        if (!fs.existsSync(filePath)) continue;
        try {
            for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
                const line = rawLine.trim();
                if (!line || line.startsWith('#')) continue;
                const eq = line.indexOf('=');
                if (eq <= 0) continue;
                const key = line.slice(0, eq).trim();
                let value = line.slice(eq + 1).trim();
                if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                    value = value.slice(1, -1);
                }
                if (process.env[key] === undefined) process.env[key] = value;
            }
        } catch (err) {
            console.warn(`Could not read ${fileName}:`, err);
        }
        break;
    }
};

loadRepoEnvFile();

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': '/',
        }
      }
    };
});
