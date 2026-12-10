<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from './api';

interface Tracking {
  number: number;
  workshopName: string;
  status: string;
  vehicle: { plate: string; make: string | null; model: string };
  totalCents: number;
  estimatedDeliveryAt: string | null;
  timeline: {
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }[];
  photos: { id: string; caption: string | null; createdAt: string }[];
}

const route = useRoute();
const tracking = ref<Tracking>();
const error = ref('');
const loading = ref(true);
const statusNames: Record<string, string> = {
  QUOTE: 'Orçamento criado',
  WAITING_APPROVAL: 'Aguardando sua aprovação',
  APPROVED: 'Orçamento aprovado',
  WAITING_PART: 'Aguardando peça',
  IN_SERVICE: 'Veículo em serviço',
  READY: 'Veículo pronto',
  DELIVERED: 'Veículo entregue',
  CANCELED: 'Ordem cancelada',
  REJECTED: 'Orçamento recusado',
};

onMounted(async () => {
  try {
    tracking.value = await api<Tracking>(
      `/public/tracking/${encodeURIComponent(String(route.params.token))}`,
    );
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível consultar o serviço.';
  } finally {
    loading.value = false;
  }
});

function money(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}
</script>

<template>
  <main class="tracking-page">
    <header class="tracking-header">
      <span class="mark">OF</span>
      <div>
        <strong>{{ tracking?.workshopName || 'Acompanhamento da oficina' }}</strong><small
          >Atualizações da sua ordem de serviço</small
        >
      </div>
    </header>
    <section v-if="loading" class="tracking-card center">
      <span class="spinner" />
      <p>Buscando informações…</p>
    </section>
    <section v-else-if="error" class="tracking-card center">
      <span class="warning">!</span>
      <h1>Link indisponível</h1>
      <p>{{ error }}</p>
    </section>
    <template v-else-if="tracking">
      <section class="tracking-card summary">
        <div class="summary-heading">
          <div>
            <p class="overline">Ordem de serviço #{{ tracking.number }}</p>
            <h1>{{ statusNames[tracking.status] || tracking.status }}</h1>
          </div>
          <span class="current-dot" />
        </div>
        <p class="vehicle">
          {{ tracking.vehicle.plate }} · {{ tracking.vehicle.make || '' }}
          {{ tracking.vehicle.model }}
        </p>
        <div class="summary-foot">
          <span>Valor atual do serviço</span><strong>{{ money(tracking.totalCents) }}</strong>
        </div>
        <div v-if="tracking.estimatedDeliveryAt" class="delivery">
          Previsão de entrega:
          <strong>{{
            new Date(tracking.estimatedDeliveryAt).toLocaleString('pt-BR', {
              dateStyle: 'short',
              timeStyle: 'short',
            })
          }}</strong>
        </div>
      </section>
      <section class="tracking-card">
        <p class="overline">Acompanhe cada etapa</p>
        <h2>Histórico do serviço</h2>
        <ol class="timeline">
          <li
            v-for="(event, index) in tracking.timeline"
            :key="`${event.toStatus}-${event.createdAt}`"
            :class="{ latest: index === tracking.timeline.length - 1 }"
          >
            <span class="timeline-dot" />
            <div>
              <strong>{{ statusNames[event.toStatus] || event.toStatus }}</strong>
              <p v-if="event.note">{{ event.note }}</p>
              <time>{{
                new Date(event.createdAt).toLocaleString('pt-BR', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })
              }}</time>
            </div>
          </li>
        </ol>
      </section>
      <section v-if="tracking.photos.length" class="tracking-card">
        <p class="overline">Fotos</p>
        <h2>Imagens do serviço</h2>
        <div class="photos">
          <article v-for="photo in tracking.photos" :key="photo.id">
            {{ photo.caption || 'Foto adicionada pela oficina'
            }}<time>{{ new Date(photo.createdAt).toLocaleDateString('pt-BR') }}</time>
          </article>
        </div>
      </section>
    </template>
    <footer>Se precisar de ajuda, entre em contato com a oficina.</footer>
  </main>
</template>

<style scoped>
.tracking-page {
  min-height: 100vh;
  background: #f3f6fa;
  padding: 25px 15px 35px;
  color: #1b2e49;
}
.tracking-header {
  width: min(100%, 620px);
  margin: 0 auto 20px;
  display: flex;
  align-items: center;
  gap: 11px;
}
.tracking-header > div {
  display: grid;
  gap: 3px;
}
.tracking-header strong {
  font-size: 14px;
}
.tracking-header small {
  font-size: 11px;
  color: #8190a4;
}
.mark {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: #1768d5;
  color: #fff;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 850;
}
.tracking-card {
  width: min(100%, 620px);
  margin: 0 auto 13px;
  padding: 23px;
  background: #fff;
  border: 1px solid #e4eaf1;
  border-radius: 16px;
  box-shadow: 0 15px 45px #1a35580c;
}
.summary {
  padding: 25px;
}
.summary-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.summary h1 {
  font-size: 23px;
  letter-spacing: -0.04em;
  margin: 0;
}
.overline {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  font-weight: 800;
  color: #72839a;
  margin: 0 0 8px;
}
.current-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #2382e4;
  box-shadow: 0 0 0 6px #2382e41b;
}
.vehicle {
  color: #718097;
  font-size: 13px;
  margin: 9px 0 18px;
}
.summary-foot {
  padding-top: 14px;
  border-top: 1px solid #edf1f5;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: #77869b;
  font-size: 12px;
}
.summary-foot strong {
  font-size: 17px;
  color: #1d3657;
}
.delivery {
  margin-top: 13px;
  border-radius: 9px;
  padding: 10px 12px;
  background: #edf5ff;
  color: #4f6380;
  font-size: 12px;
}
.delivery strong {
  color: #1c5fb5;
}
.tracking-card h2 {
  font-size: 17px;
  margin: 0 0 19px;
}
.timeline {
  list-style: none;
  padding: 0;
  margin: 0;
}
.timeline li {
  position: relative;
  display: flex;
  gap: 13px;
  padding: 0 0 21px;
}
.timeline li:not(:last-child):before {
  content: '';
  position: absolute;
  left: 6px;
  top: 15px;
  bottom: 0;
  width: 2px;
  background: #e5ebf2;
}
.timeline-dot {
  z-index: 1;
  flex: 0 0 14px;
  height: 14px;
  border: 3px solid #cbd6e4;
  border-radius: 50%;
  background: #fff;
  margin-top: 2px;
}
.timeline li.latest .timeline-dot {
  border-color: #2475d6;
  background: #2475d6;
  box-shadow: 0 0 0 4px #2475d61b;
}
.timeline li div {
  display: grid;
  gap: 4px;
}
.timeline strong {
  font-size: 13px;
}
.timeline p {
  margin: 0;
  color: #718097;
  font-size: 12px;
  line-height: 1.4;
}
.timeline time,
.photos time {
  font-size: 10px;
  color: #93a0b1;
}
.photos {
  display: grid;
  gap: 9px;
}
.photos article {
  padding: 12px;
  border-radius: 9px;
  background: #f6f8fb;
  font-size: 12px;
}
.photos time {
  display: block;
  margin-top: 5px;
}
.center {
  min-height: 250px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  color: #7b8ba0;
}
.warning {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #fff2e3;
  color: #a86608;
  font-weight: 800;
  font-size: 20px;
  margin-bottom: 12px;
}
.center h1 {
  font-size: 21px;
  color: #273c59;
  margin: 0;
}
.center p {
  font-size: 13px;
  line-height: 1.5;
}
.spinner {
  width: 27px;
  height: 27px;
  border: 3px solid #dce6f1;
  border-top-color: #1768d5;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
footer {
  width: min(100%, 620px);
  margin: 14px auto 0;
  text-align: center;
  color: #8491a3;
  font-size: 11px;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 480px) {
  .tracking-page {
    padding: 18px 11px 28px;
  }
  .tracking-card {
    padding: 20px 17px;
  }
  .summary {
    padding: 22px 18px;
  }
  .summary h1 {
    font-size: 21px;
  }
}
</style>
