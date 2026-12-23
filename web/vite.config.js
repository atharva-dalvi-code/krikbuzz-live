import react from '@vitejs/plugin-react';
export default {
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:4000', '/ws': { target: 'ws://localhost:4000', ws: true } } },
};
