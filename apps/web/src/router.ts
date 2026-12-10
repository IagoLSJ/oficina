import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import PublicQuote from './PublicQuote.vue';
import PublicTracking from './PublicTracking.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: App },
    { path: '/quote/:token', component: PublicQuote },
    { path: '/track/:token', component: PublicTracking },
  ],
});
