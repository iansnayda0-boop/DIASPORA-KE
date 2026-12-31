import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function assertValidProductionEnv(env: Record<string, string | undefined>): void {
  const problems: string[] = [];

  const url = (env.VITE_SUPABASE_URL ?? '').trim();
  const key = (env.VITE_SUPABASE_ANON_KEY ?? '').trim() ||
    (env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const apiUrl = (env.VITE_API_URL ?? '').trim();

  if (!url) {
    problems.push('VITE_SUPABASE_URL is missing');
  } else {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        problems.push('VITE_SUPABASE_URL must be an http(s) URL');
      }
    } catch {
      problems.push('VITE_SUPABASE_URL is not a valid URL');
    }
  }

  if (!key) {
    problems.push('VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) is missing');
  } else if (key.startsWith('sb_secret_')) {
    problems.push('VITE_SUPABASE_ANON_KEY contains a secret key; use the public publishable/anon key');
  }

  if (!apiUrl) {
    problems.push('VITE_API_URL is missing (set it to the deployed backend URL ending in /api)');
  } else {
    try {
      const parsed = new URL(apiUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        problems.push('VITE_API_URL must be an http(s) URL');
      }
    } catch {
      problems.push('VITE_API_URL is not a valid URL');
    }
  }

  if (problems.length > 0) {
    throw new Error(
      'Frontend production build stopped because required configuration is missing or invalid:\n' +
        problems.map((problem) => `  - ${problem}`).join('\n') +
        '\nSet these values in frontend/.env for local builds, or in GitHub Actions repository secrets for GitHub Pages.',
    );
  }
}

export default defineConfig(({ command, mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const env = { ...fileEnv, ...process.env } as Record<string, string | undefined>;

  if (command === 'build') {
    assertValidProductionEnv(env);
  }

  return {
    // GitHub Pages serves this repository below /DIASPORA-KE/.
    base: process.env.GITHUB_ACTIONS === 'true' ? '/DIASPORA-KE/' : '/',
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const modulePath = id.replaceAll('\\', '/');
            if (
              modulePath.includes('/node_modules/react/') ||
              modulePath.includes('/node_modules/react-dom/') ||
              modulePath.includes('/node_modules/scheduler/')
            ) {
              return 'react-vendor';
            }
            if (
              modulePath.includes('/node_modules/react-router/') ||
              modulePath.includes('/node_modules/react-router-dom/')
            ) {
              return 'router-vendor';
            }
            if (modulePath.includes('/node_modules/@supabase/')) return 'supabase-vendor';
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});
