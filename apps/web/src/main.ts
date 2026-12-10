import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { router } from './router';
import Root from './Root.vue';
import './design-system.css';

createApp(Root).use(createPinia()).use(router).mount('#app');

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
