<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from './api';

interface QuoteItem {
  id: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  totalCents: number;
}
interface Quote {
  number: number;
  workshopName: string;
  vehicle: { plate: string; make: string | null; model: string };
  items: QuoteItem[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  expiresAt: string;
}

const route = useRoute();
const quote = ref<Quote>();
const loading = ref(true);
const submitting = ref(false);
const error = ref('');
const result = ref('');
const note = ref('');
const token = String(route.params.token);

onMounted(async () => {
  try {
    quote.value = await api<Quote>(`/public/quotes/${encodeURIComponent(token)}`);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível abrir este orçamento.';
  } finally {
    loading.value = false;
  }
});

async function respond(approved: boolean): Promise<void> {
  submitting.value = true;
  error.value = '';
  try {
    const response = await api<{ message: string }>(
      `/public/quotes/${encodeURIComponent(token)}/respond`,
      {
        method: 'POST',
        body: JSON.stringify({ approved, note: note.value || undefined }),
      },
    );
    result.value = response.message;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível enviar sua resposta.';
  } finally {
    submitting.value = false;
  }
}

function money(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}
</script>

<template>
  <main class="quote-page">
    <header class="quote-brand">
      <span class="mark">OF</span><span>Orçamento da oficina</span>
    </header>
    <section v-if="loading" class="quote-card centered">
      <span class="spinner" />
      <p>Carregando orçamento…</p>
    </section>
    <section v-else-if="error && !quote" class="quote-card centered">
      <span class="state-icon">!</span>
      <h1>Link indisponível</h1>
      <p>{{ error }}</p>
    </section>
    <section v-else-if="result" class="quote-card centered">
      <span class="state-icon success-icon">✓</span>
      <h1>{{ result }}</h1>
      <p>Sua resposta foi registrada e a oficina será avisada.</p>
    </section>
    <section v-else-if="quote" class="quote-card">
      <p class="overline">Orçamento #{{ quote.number }}</p>
      <h1>{{ quote.workshopName }}</h1>
      <p class="vehicle">
        {{ quote.vehicle.plate }} · {{ quote.vehicle.make || '' }} {{ quote.vehicle.model }}
      </p>
      <div class="item-list">
        <article v-for="item in quote.items" :key="item.id" class="item">
          <div>
            <strong>{{ item.description }}</strong><span
              >{{ item.quantity }} × {{ money(item.unitPriceCents) }}</span
            >
          </div>
          <strong>{{ money(item.totalCents) }}</strong>
        </article>
      </div>
      <div class="totals">
        <div>
          <span>Subtotal</span><strong>{{ money(quote.subtotalCents) }}</strong>
        </div>
        <div v-if="quote.discountCents">
          <span>Desconto</span><strong>− {{ money(quote.discountCents) }}</strong>
        </div>
        <div class="grand-total">
          <span>Total do orçamento</span><strong>{{ money(quote.totalCents) }}</strong>
        </div>
      </div>
      <label class="note-field"
        >Comentário (opcional)<textarea
          v-model="note"
          rows="3"
          maxlength="1000"
          placeholder="Deixe uma observação para a oficina"
        />
      </label>
      <p v-if="error" class="error-message" role="alert">{{ error }}</p>
      <div class="quote-actions">
        <button class="approve" :disabled="submitting" @click="respond(true)">
          {{ submitting ? 'Enviando…' : 'Aprovar orçamento' }}</button><button
          class="decline"
          :disabled="submitting"
          @click="respond(false)"
        >
          Recusar orçamento
        </button>
      </div>
      <p class="expiry">
        Este link expira em {{ new Date(quote.expiresAt).toLocaleDateString('pt-BR') }}.
      </p>
    </section>
    <footer>Se tiver dúvidas, fale diretamente com a oficina.</footer>
  </main>
</template>

<style scoped>
.quote-page {
  min-height: 100vh;
  padding: 26px 16px 34px;
  background: #f3f6fa;
  color: #1b2e49;
}
.quote-brand {
  width: min(100%, 560px);
  margin: 0 auto 22px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 750;
}
.mark {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: #1768d5;
  color: #fff;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 850;
}
.quote-card {
  width: min(100%, 560px);
  margin: 0 auto;
  background: #fff;
  border: 1px solid #e4eaf1;
  border-radius: 18px;
  padding: 28px;
  box-shadow: 0 18px 55px #1a355813;
}
.quote-card h1 {
  font-size: 25px;
  letter-spacing: -0.04em;
  margin: 0;
}
.overline {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  font-weight: 800;
  color: #72839a;
  margin: 0 0 7px;
}
.vehicle {
  margin: 7px 0 23px;
  color: #6d7c91;
}
.item-list {
  border-top: 1px solid #edf1f5;
}
.item {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  padding: 14px 0;
  border-bottom: 1px solid #edf1f5;
}
.item > div {
  display: grid;
  gap: 5px;
}
.item strong {
  font-size: 13px;
}
.item span {
  font-size: 12px;
  color: #8290a3;
}
.totals {
  display: grid;
  gap: 11px;
  padding: 17px 0 20px;
}
.totals > div {
  display: flex;
  justify-content: space-between;
  gap: 15px;
  font-size: 13px;
  color: #66768d;
}
.totals strong {
  color: #293c58;
}
.grand-total {
  border-top: 1px solid #e7edf4;
  padding-top: 13px;
  font-size: 15px !important;
  font-weight: 750;
  color: #1c304d !important;
}
.grand-total strong {
  font-size: 20px;
  color: #165fc4;
}
.note-field {
  display: grid;
  gap: 7px;
  font-size: 13px;
  font-weight: 700;
  color: #364962;
}
.note-field textarea {
  resize: vertical;
  border: 1px solid #dbe3ed;
  border-radius: 10px;
  padding: 11px;
  font: inherit;
  font-weight: 400;
  outline: none;
}
.note-field textarea:focus {
  border-color: #3178d9;
  box-shadow: 0 0 0 3px #3178d91c;
}
.quote-actions {
  display: grid;
  gap: 10px;
  margin-top: 19px;
}
.quote-actions button {
  min-height: 48px;
  border: 0;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 750;
}
.quote-actions button:disabled {
  opacity: 0.6;
}
.approve {
  background: #1768d5;
  color: #fff;
}
.decline {
  background: #f1f4f8;
  color: #53647b;
}
.expiry {
  font-size: 11px;
  text-align: center;
  color: #8a97a8;
  margin: 15px 0 0;
}
.centered {
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}
.centered p {
  color: #78869a;
  line-height: 1.5;
}
.state-icon {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #fff2e3;
  color: #ae6b09;
  font-size: 20px;
  font-weight: 800;
  margin-bottom: 16px;
}
.success-icon {
  background: #e8f7ee;
  color: #16804b;
}
.spinner {
  width: 28px;
  height: 28px;
  border: 3px solid #dce6f1;
  border-top-color: #1768d5;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
.error-message {
  background: #fff0ef;
  color: #b43630;
  border-radius: 8px;
  padding: 10px;
  font-size: 12px;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
footer {
  width: min(100%, 560px);
  margin: 16px auto 0;
  text-align: center;
  color: #8290a3;
  font-size: 12px;
}
@media (max-width: 480px) {
  .quote-page {
    padding: 18px 11px 28px;
  }
  .quote-card {
    padding: 22px 18px;
    border-radius: 15px;
  }
  .quote-card h1 {
    font-size: 22px;
  }
}
</style>
