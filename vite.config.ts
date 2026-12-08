import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const mqttProxy = {
  '/mqtt-mosquitto': {
    target: 'https://test.mosquitto.org:8081',
    ws: true,
    changeOrigin: true,
    rewrite: () => '/',
  },
  '/mqtt-emqx': {
    target: 'https://broker.emqx.io:8084',
    ws: true,
    changeOrigin: true,
    rewrite: () => '/mqtt',
  },
  '/mqtt-hivemq': {
    target: 'https://broker.hivemq.com:8884',
    ws: true,
    changeOrigin: true,
    rewrite: () => '/mqtt',
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    host: '0.0.0.0',
    proxy: mqttProxy,
  },
  preview: {
    proxy: mqttProxy,
  },
})
