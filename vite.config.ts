import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { tokenEndpoint } from './server/vite-token-plugin'
import { reconstructEndpoint } from './server/vite-reconstruct-plugin'
import { mockAudio2Exp } from './server/vite-mock-audio2exp-plugin'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Load every var (no VITE_ prefix filter) so the server middleware can read
  // OPENAI_API_KEY without it leaking into the client bundle.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      tokenEndpoint(env),
      reconstructEndpoint(env),
      // Dev-only fake audio2expression service; enable with MOCK_AUDIO2EXP=1.
      ...(env.MOCK_AUDIO2EXP ? [mockAudio2Exp()] : []),
    ],
  }
})
