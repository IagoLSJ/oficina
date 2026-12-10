<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api, saveSession, type Session } from './api';
import BusinessScreens from './BusinessScreens.vue';

interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  document: string | null;
}
interface Vehicle {
  id: string;
  plate: string;
  make: string | null;
  model: string;
  customer: { id: string; name: string };
}
interface ServiceOrder {
  id: string;
  number: number;
  status: string;
  totalCents: number;
  customer: { name: string; contactConsent: boolean };
  vehicle: { plate: string; model: string };
}
interface ListResult<T> {
  items: T[];
  total: number;
}

const signedIn = ref(Boolean(localStorage.getItem('accessToken')));
const authMode = ref<'login' | 'register'>('login');
type AppTab =
  | 'inicio'
  | 'clientes'
  | 'ordens'
  | 'vendas'
  | 'produtos'
  | 'compras'
  | 'caixa'
  | 'equipe'
  | 'relatorios';
const tab = ref<AppTab>('inicio');
const businessType = ref<'WORKSHOP' | 'STORE' | 'HYBRID'>('WORKSHOP');
const isWorkshop = computed(() => businessType.value !== 'STORE');
const isStore = computed(() => businessType.value !== 'WORKSHOP');
const canManageTeam = computed(() =>
  ['OWNER', 'ADMIN'].includes(localStorage.getItem('userRole') || ''),
);
const mobileMenuOpen = ref(false);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const customers = ref<Customer[]>([]);
const vehicles = ref<Vehicle[]>([]);
const orders = ref<ServiceOrder[]>([]);
const customerDialog = ref(false);
const vehicleDialog = ref(false);
const orderDialog = ref(false);
const auth = ref({
  name: '',
  businessName: '',
  businessType: 'WORKSHOP' as 'WORKSHOP' | 'STORE' | 'HYBRID',
  tenantSlug: '',
  email: '',
  password: '',
});
const customerForm = ref({
  type: 'INDIVIDUAL',
  name: '',
  phone: '',
  email: '',
  contactConsent: false,
});
const vehicleForm = ref({
  customerId: '',
  plate: '',
  make: '',
  model: '',
  modelYear: undefined as number | undefined,
});
const orderForm = ref({ customerId: '', vehicleId: '', description: '', price: 0, quantity: 1 });
const currentName = computed(() => localStorage.getItem('userName') ?? 'Equipe da oficina');
const tenantSlug = computed(() => localStorage.getItem('tenantSlug') ?? '');
const title = computed(
  () =>
    ({
      inicio: 'Painel',
      clientes: 'Clientes',
      ordens: 'Ordens de serviço',
      vendas: 'Vendas e PDV',
      produtos: 'Produtos e estoque',
      compras: 'Compras',
      caixa: 'Caixa',
      equipe: 'Equipe',
      relatorios: 'Relatórios',
    })[tab.value],
);
const openOrders = computed(
  () =>
    orders.value.filter((order) => !['DELIVERED', 'CANCELED', 'REJECTED'].includes(order.status))
      .length,
);

onMounted(() => {
  window.addEventListener('session-expired', () => {
    signedIn.value = false;
    error.value = 'Sua sessão expirou. Entre novamente.';
  });
  businessType.value =
    (localStorage.getItem('businessType') as 'WORKSHOP' | 'STORE' | 'HYBRID') || 'WORKSHOP';
  if (signedIn.value) void loadData();
});

async function submitAuth(): Promise<void> {
  busy.value = true;
  error.value = '';
  try {
    const path = authMode.value === 'login' ? '/auth/login' : '/auth/register';
    const body =
      authMode.value === 'login'
        ? {
            tenantSlug: auth.value.tenantSlug,
            email: auth.value.email,
            password: auth.value.password,
          }
        : {
            name: auth.value.name,
            businessName: auth.value.businessName,
            businessType: auth.value.businessType,
            email: auth.value.email,
            password: auth.value.password,
          };
    const session = await api<Session>(path, { method: 'POST', body: JSON.stringify(body) });
    saveSession(session);
    businessType.value = session.businessType;
    signedIn.value = true;
    await loadData();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível entrar.';
  } finally {
    busy.value = false;
  }
}

async function loadData(): Promise<void> {
  try {
    const [customerData, vehicleData, orderData] = await Promise.all([
      api<ListResult<Customer>>('/customers?limit=100'),
      api<Vehicle[]>('/customers/vehicles'),
      api<ListResult<ServiceOrder>>('/service-orders?limit=100'),
    ]);
    customers.value = customerData.items;
    vehicles.value = vehicleData;
    orders.value = orderData.items;
    error.value = '';
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível carregar os dados.';
  }
}

async function createCustomer(): Promise<void> {
  await perform(async () => {
    await api('/customers', { method: 'POST', body: JSON.stringify(customerForm.value) });
    customerForm.value = {
      type: 'INDIVIDUAL',
      name: '',
      phone: '',
      email: '',
      contactConsent: false,
    };
    customerDialog.value = false;
    notice.value = 'Cliente cadastrado.';
  });
}

async function createVehicle(): Promise<void> {
  await perform(async () => {
    await api('/customers/vehicles', {
      method: 'POST',
      body: JSON.stringify({
        ...vehicleForm.value,
        modelYear: vehicleForm.value.modelYear || undefined,
      }),
    });
    vehicleForm.value = { customerId: '', plate: '', make: '', model: '', modelYear: undefined };
    vehicleDialog.value = false;
    notice.value = 'Veículo cadastrado.';
  });
}

async function createOrder(): Promise<void> {
  await perform(async () => {
    await api('/service-orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId: orderForm.value.customerId,
        vehicleId: orderForm.value.vehicleId,
        items: [
          {
            type: 'OTHER',
            description: orderForm.value.description,
            unitPriceCents: Math.round(orderForm.value.price * 100),
            quantity: orderForm.value.quantity,
          },
        ],
      }),
    });
    orderForm.value = { customerId: '', vehicleId: '', description: '', price: 0, quantity: 1 };
    orderDialog.value = false;
    tab.value = 'ordens';
    notice.value = 'Orçamento criado.';
  });
}

async function changeStatus(order: ServiceOrder, status: string): Promise<void> {
  await perform(async () => {
    await api(`/service-orders/${order.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    notice.value = `OS #${order.number} atualizada.`;
  });
}

async function createApprovalLink(order: ServiceOrder): Promise<void> {
  await perform(async () => {
    const result = await api<{ url: string }>(`/service-orders/${order.id}/approval-link`, {
      method: 'POST',
    });
    try {
      await navigator.clipboard.writeText(result.url);
      notice.value = 'Link de aprovação copiado. Envie ao cliente.';
    } catch {
      notice.value = `Link para enviar ao cliente: ${result.url}`;
    }
  });
}

async function createTrackingLink(order: ServiceOrder): Promise<void> {
  await perform(async () => {
    const result = await api<{ url: string }>(`/service-orders/${order.id}/tracking-link`, {
      method: 'POST',
    });
    try {
      await navigator.clipboard.writeText(result.url);
      notice.value = 'Link de acompanhamento copiado. Envie ao cliente.';
    } catch {
      notice.value = `Link de acompanhamento: ${result.url}`;
    }
  });
}

async function openWhatsApp(order: ServiceOrder): Promise<void> {
  const popup = window.open('about:blank', '_blank');
  if (!popup) {
    error.value = 'Permita abrir uma nova janela para continuar no WhatsApp.';
    return;
  }
  popup.opener = null;
  busy.value = true;
  error.value = '';
  try {
    const result = await api<{ url: string }>(`/service-orders/${order.id}/whatsapp-link`, {
      method: 'POST',
    });
    popup.location.href = result.url;
  } catch (cause) {
    popup.close();
    error.value = cause instanceof Error ? cause.message : 'Não foi possível preparar a mensagem.';
  } finally {
    busy.value = false;
  }
}

async function perform(action: () => Promise<void>): Promise<void> {
  busy.value = true;
  error.value = '';
  try {
    await action();
    await loadData();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Não foi possível concluir esta ação.';
  } finally {
    busy.value = false;
  }
}

async function logout(): Promise<void> {
  const refreshToken = localStorage.getItem('refreshToken');
  try {
    if (refreshToken) {
      await api('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    }
  } catch {
    // Limpa a sessão local mesmo se a oficina estiver sem conexão.
  } finally {
    for (const key of ['accessToken', 'refreshToken', 'tenantSlug', 'userName', 'userRole']) {
      localStorage.removeItem(key);
    }
    signedIn.value = false;
    error.value = '';
  }
}

function money(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

function statusLabel(status: string): string {
  return (
    {
      QUOTE: 'Orçamento',
      WAITING_APPROVAL: 'Aguardando aprovação',
      APPROVED: 'Aprovada',
      WAITING_PART: 'Aguardando peça',
      IN_SERVICE: 'Em serviço',
      READY: 'Concluída',
      DELIVERED: 'Entregue',
      CANCELED: 'Cancelada',
      REJECTED: 'Reprovada',
    }[status] ?? status
  );
}

function nextStatuses(status: string): string[] {
  return (
    {
      QUOTE: ['WAITING_APPROVAL', 'CANCELED'],
      WAITING_APPROVAL: ['APPROVED', 'REJECTED', 'CANCELED'],
      APPROVED: ['IN_SERVICE', 'WAITING_PART', 'CANCELED'],
      WAITING_PART: ['IN_SERVICE', 'CANCELED'],
      IN_SERVICE: ['READY', 'WAITING_PART', 'CANCELED'],
      READY: ['DELIVERED', 'IN_SERVICE', 'CANCELED'],
    }[status] ?? []
  );
}
</script>

<template>
  <main v-if="!signedIn" class="login-screen">
    <section class="auth-brand" aria-label="Oficina e peças">
      <div class="auth-brand-wordmark">OFICINA&amp;PEÇAS</div>
      <div class="auth-brand-copy">
        <p class="overline">Gestão para o setor automotivo</p>
        <h2>Seu negócio em movimento.</h2>
        <p>
          Oficina, loja de peças ou os dois juntos. Clientes, estoque, vendas e serviços no mesmo
          lugar.
        </p>
        <span class="auth-plate">ABC-1D23</span>
      </div>
    </section>
    <section class="login-card">
      <div class="logo-mark">OF</div>
      <p class="overline">Acesso seguro ao seu negócio</p>
      <h1>{{ authMode === 'login' ? 'Acesse sua oficina' : 'Cadastre sua oficina' }}</h1>
      <p class="subtle">Entre para acompanhar vendas, clientes e serviços da sua empresa.</p>
      <form class="form" @submit.prevent="submitAuth">
        <template v-if="authMode === 'register'"
          ><label
            >Seu nome<input v-model="auth.name" autocomplete="name" minlength="2" required /></label
          ><label
            >Nome da oficina<input
              v-model="auth.businessName"
              autocomplete="organization"
              minlength="2"
              required
          /></label>
          <fieldset class="business-type">
            <legend>Tipo de negócio (obrigatório)</legend>
            <label
              ><input v-model="auth.businessType" type="radio" value="WORKSHOP" />Oficina</label
            >
            <label><input v-model="auth.businessType" type="radio" value="STORE" />Loja</label>
            <label
              ><input v-model="auth.businessType" type="radio" value="HYBRID" />Oficina e
              loja</label
            >
          </fieldset>
        </template>
        <label v-else
          >Identificador da oficina<input
            v-model="auth.tenantSlug"
            autocomplete="organization"
            placeholder="oficina-estrela-a12b3c"
            minlength="2"
            required
        /></label>
        <label
          >E-mail<input v-model="auth.email" autocomplete="email" type="email" required
        /></label>
        <label
          >Senha<input
            v-model="auth.password"
            autocomplete="current-password"
            type="password"
            minlength="10"
            required
        /></label>
        <p v-if="error" class="alert error" role="alert">{{ error }}</p>
        <button class="button primary full" :disabled="busy">
          {{ busy ? 'Aguarde…' : authMode === 'login' ? 'Entrar' : 'Criar minha oficina' }}
        </button>
      </form>
      <button
        class="link-button"
        @click="
          authMode = authMode === 'login' ? 'register' : 'login';
          error = '';
        "
      >
        {{
          authMode === 'login' ? 'Primeiro acesso? Cadastre sua oficina' : 'Já tem conta? Entrar'
        }}
      </button>
    </section>
  </main>

  <div v-else class="layout">
    <button
      v-if="mobileMenuOpen"
      class="nav-scrim"
      aria-label="Fechar menu"
      @click="mobileMenuOpen = false"
    />
    <aside class="sidebar" :class="{ 'mobile-open': mobileMenuOpen }">
      <button class="brand" @click="tab = 'inicio'">
        <span class="logo-mark mini">OF</span><span>Oficina&amp;Peças</span>
      </button>
      <nav id="menu-principal" aria-label="Menu principal">
        <button
          :class="{ active: tab === 'inicio' }"
          @click="
            tab = 'inicio';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">⌂</span>Início
        </button>

        <button
          v-if="isWorkshop"
          :class="{ active: tab === 'ordens' }"
          @click="
            tab = 'ordens';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">▤</span>Ordens de serviço
        </button>
        <button
          v-if="isStore"
          :class="{ active: tab === 'vendas' }"
          @click="
            tab = 'vendas';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">▣</span>Vendas e PDV
        </button>
        <button
          :class="{ active: tab === 'produtos' }"
          @click="
            tab = 'produtos';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">▦</span>Produtos e estoque
        </button>
        <button
          v-if="isStore"
          :class="{ active: tab === 'compras' }"
          @click="
            tab = 'compras';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">⇧</span>Compras
        </button>
        <button
          :class="{ active: tab === 'clientes' }"
          @click="
            tab = 'clientes';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">♙</span>Clientes
        </button>
        <button
          :class="{ active: tab === 'caixa' }"
          @click="
            tab = 'caixa';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">＄</span>Caixa
        </button>
        <button
          v-if="canManageTeam"
          :class="{ active: tab === 'equipe' }"
          @click="
            tab = 'equipe';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">♧</span>Equipe
        </button>
        <button
          :class="{ active: tab === 'relatorios' }"
          @click="
            tab = 'relatorios';
            mobileMenuOpen = false;
          "
        >
          <span class="nav-icon">▤</span>Relatórios
        </button>
      </nav>
      <div class="profile">
        <span class="avatar">{{ currentName.slice(0, 1).toUpperCase() }}</span><span
          class="profile-name"
          >{{ currentName }}</span
        ><button class="logout" aria-label="Sair" @click="logout">↪</button>
      </div>
    </aside>

    <main class="main-content">
      <button
        class="mobile-menu-button"
        aria-controls="menu-principal"
        :aria-expanded="mobileMenuOpen"
        @click="mobileMenuOpen = !mobileMenuOpen"
      >
        ☰ Menu
      </button>
      <header class="page-header">
        <div>
          <p class="overline">
            {{
              new Date().toLocaleDateString('pt-BR', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })
            }}
          </p>
          <h1>{{ title }}</h1>
        </div>
        <div class="header-actions">
          <button class="button light" @click="customerDialog = true">+ Cliente</button
          ><button v-if="isWorkshop" class="button primary" @click="orderDialog = true">
            + Nova OS
          </button>
        </div>
      </header>
      <p v-if="error" class="alert error" role="alert">
        {{ error }} <button @click="error = ''">Fechar</button>
      </p>
      <p v-if="notice" class="alert success" role="status">
        {{ notice }} <button @click="notice = ''">Fechar</button>
      </p>

      <template v-if="tab === 'inicio'">
        <section class="welcome">
          <div>
            <p class="overline">
              {{
                businessType === 'STORE'
                  ? 'Resumo da loja'
                  : businessType === 'HYBRID'
                    ? 'Operação de hoje'
                    : 'Pátio de hoje'
              }}
            </p>
            <h2>Olá, {{ currentName.split(' ')[0] }}!</h2>
            <p>Acompanhe o movimento e mantenha tudo em dia.</p>
            <small>Identificador do negócio: {{ tenantSlug }}</small>
          </div>
          <span class="gear">⚙</span>
        </section>
        <section class="stats">
          <article>
            <span>Clientes</span><strong>{{ customers.length }}</strong
            ><small>cadastrados</small>
          </article>
          <article>
            <span>Veículos</span><strong>{{ vehicles.length }}</strong
            ><small>na sua base</small>
          </article>
          <article>
            <span>OS em andamento</span><strong>{{ openOrders }}</strong
            ><small>precisam de atenção</small>
          </article>
        </section>
        <section v-if="isWorkshop" class="panel">
          <div class="panel-title">
            <div>
              <h2>Ordens recentes</h2>
              <p>Veja o que está acontecendo na oficina</p>
            </div>
            <button class="link-button" @click="tab = 'ordens'">Ver todas →</button>
          </div>
          <OrderTable
            :orders="orders.slice(0, 5)"
            :money="money"
            :status-label="statusLabel"
            :next-statuses="nextStatuses"
            @change-status="changeStatus"
            @create-link="createApprovalLink"
            @create-tracking="createTrackingLink"
            @send-whatsapp="openWhatsApp"
          />
        </section>
      </template>

      <section v-else-if="tab === 'clientes'" class="panel">
        <div class="panel-title">
          <div>
            <h2>Seus clientes</h2>
            <p>Dados organizados para atender melhor</p>
          </div>
          <div class="header-actions">
            <button class="button light" @click="vehicleDialog = true">+ Veículo</button
            ><button class="button primary" @click="customerDialog = true">+ Cliente</button>
          </div>
        </div>
        <div v-if="customers.length" class="customer-list">
          <article v-for="customer in customers" :key="customer.id" class="customer-row">
            <span class="avatar">{{ customer.name.slice(0, 1).toUpperCase() }}</span>
            <div class="customer-info">
              <strong>{{ customer.name }}</strong><span>{{
                customer.phone || customer.email || 'Sem contato cadastrado'
              }}</span>
            </div>
            <span class="document">{{ customer.document || '—' }}</span>
          </article>
        </div>
        <div v-else class="empty">
          <span>♙</span>
          <h3>Seus clientes aparecem aqui</h3>
          <p>Cadastre o primeiro cliente para começar.</p>
          <button class="button primary" @click="customerDialog = true">Cadastrar cliente</button>
        </div>
      </section>

      <section v-else-if="tab === 'ordens'" class="panel">
        <div class="panel-title">
          <div>
            <h2>Todas as ordens</h2>
            <p>{{ orders.length }} OS cadastradas</p>
          </div>
          <button v-if="isWorkshop" class="button primary" @click="orderDialog = true">
            + Nova OS
          </button>
        </div>
        <OrderTable
          :orders="orders"
          :money="money"
          :status-label="statusLabel"
          :next-statuses="nextStatuses"
          @change-status="changeStatus"
          @create-link="createApprovalLink"
          @create-tracking="createTrackingLink"
          @send-whatsapp="openWhatsApp"
        />
      </section>
      <BusinessScreens
        v-else
        :screen="tab"
        @changed="
          notice = $event;
          void loadData();
        "
      />
    </main>

    <div v-if="customerDialog" class="backdrop" @click.self="customerDialog = false">
      <section class="dialog">
        <button class="close" aria-label="Fechar" @click="customerDialog = false">×</button>
        <p class="overline">Cadastro rápido</p>
        <h2>Novo cliente</h2>
        <form class="form" @submit.prevent="createCustomer">
          <label
            >Nome completo<input
              v-model="customerForm.name"
              autocomplete="name"
              minlength="2"
              required /></label
          ><label
            >Tipo de cadastro<select v-model="customerForm.type">
              <option value="INDIVIDUAL">Pessoa física</option>
              <option value="COMPANY">Pessoa jurídica</option>
            </select></label
          ><label
            >Telefone ou WhatsApp<input
              v-model="customerForm.phone"
              autocomplete="tel"
              placeholder="(88) 99999-9999" /></label
          ><label
            >E-mail<input v-model="customerForm.email" type="email" autocomplete="email" /></label
          ><label class="consent"
            ><input v-model="customerForm.contactConsent" type="checkbox" /><span
              >O cliente autorizou receber mensagens da oficina.</span
            ></label
          ><button class="button primary full" :disabled="busy">Salvar cliente</button>
        </form>
      </section>
    </div>
    <div v-if="vehicleDialog" class="backdrop" @click.self="vehicleDialog = false">
      <section class="dialog">
        <button class="close" aria-label="Fechar" @click="vehicleDialog = false">×</button>
        <p class="overline">Cadastro rápido</p>
        <h2>Novo veículo</h2>
        <form class="form" @submit.prevent="createVehicle">
          <label
            >Cliente<select v-model="vehicleForm.customerId" required>
              <option value="" disabled>Selecione o cliente</option>
              <option v-for="customer in customers" :key="customer.id" :value="customer.id">
                {{ customer.name }}
              </option>
            </select></label
          ><label
            >Placa<input v-model="vehicleForm.plate" placeholder="ABC1D23" maxlength="7" required
          /></label>
          <div class="columns">
            <label>Marca<input v-model="vehicleForm.make" /></label
            ><label>Modelo<input v-model="vehicleForm.model" required /></label>
          </div>
          <label
            >Ano<input
              v-model.number="vehicleForm.modelYear"
              type="number"
              min="1900"
              max="2100" /></label
          ><button class="button primary full" :disabled="busy || !customers.length">
            Salvar veículo
          </button>
        </form>
      </section>
    </div>
    <div v-if="orderDialog" class="backdrop" @click.self="orderDialog = false">
      <section class="dialog">
        <button class="close" aria-label="Fechar" @click="orderDialog = false">×</button>
        <p class="overline">Nova ordem de serviço</p>
        <h2>Começar orçamento</h2>
        <form class="form" @submit.prevent="createOrder">
          <label
            >Cliente<select
              v-model="orderForm.customerId"
              required
              @change="orderForm.vehicleId = ''"
            >
              <option value="" disabled>Selecione o cliente</option>
              <option v-for="customer in customers" :key="customer.id" :value="customer.id">
                {{ customer.name }}
              </option>
            </select></label
          ><label
            >Veículo<select v-model="orderForm.vehicleId" required>
              <option value="" disabled>Selecione o veículo</option>
              <option
                v-for="vehicle in vehicles.filter(
                  (item) => item.customer.id === orderForm.customerId,
                )"
                :key="vehicle.id"
                :value="vehicle.id"
              >
                {{ vehicle.plate }} · {{ vehicle.make }} {{ vehicle.model }}
              </option>
            </select></label
          ><label
            >Serviço ou item<textarea
              v-model="orderForm.description"
              rows="2"
              placeholder="Ex.: troca de óleo"
              minlength="2"
              required
            />
          </label>
          <div class="columns">
            <label
              >Valor (R$)<input
                v-model.number="orderForm.price"
                type="number"
                min="0"
                step="0.01"
                required /></label
            ><label
              >Quantidade<input
                v-model.number="orderForm.quantity"
                type="number"
                min="0.001"
                step="0.001"
                required
            /></label>
          </div>
          <button class="button primary full" :disabled="busy || !customers.length">
            Criar orçamento
          </button>
        </form>
      </section>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, h, type PropType } from 'vue';

interface ServiceOrderRow {
  id: string;
  number: number;
  status: string;
  totalCents: number;
  customer: { name: string; contactConsent: boolean };
  vehicle: { plate: string; model: string };
}

export default defineComponent({
  components: {
    OrderTable: defineComponent({
      props: {
        orders: { type: Array as PropType<ServiceOrderRow[]>, required: true },
        money: { type: Function as PropType<(cents: number) => string>, required: true },
        statusLabel: { type: Function as PropType<(status: string) => string>, required: true },
        nextStatuses: { type: Function as PropType<(status: string) => string[]>, required: true },
      },
      emits: ['change-status', 'create-link', 'create-tracking', 'send-whatsapp'],
      setup(props, { emit }) {
        return () =>
          props.orders.length
            ? h(
                'div',
                { class: 'order-list' },
                props.orders.map((order) =>
                  h('article', { class: 'order-row', key: order.id }, [
                    h('strong', { class: 'order-number' }, `#${order.number}`),
                    h('div', { class: 'order-info' }, [
                      h('strong', order.customer.name),
                      h('span', `${order.vehicle.plate} · ${order.vehicle.model}`),
                    ]),
                    h(
                      'span',
                      { class: `badge status-${order.status.toLowerCase()}` },
                      props.statusLabel(order.status),
                    ),
                    h('strong', { class: 'amount' }, props.money(order.totalCents)),
                    order.status === 'QUOTE'
                      ? h(
                          'button',
                          { class: 'send-link', onClick: () => emit('create-link', order) },
                          'Enviar orçamento',
                        )
                      : null,
                    h(
                      'button',
                      { class: 'send-link', onClick: () => emit('create-tracking', order) },
                      'Acompanhar',
                    ),
                    order.customer.contactConsent
                      ? h(
                          'button',
                          { class: 'send-link', onClick: () => emit('send-whatsapp', order) },
                          'WhatsApp',
                        )
                      : null,
                    props.nextStatuses(order.status).length
                      ? h(
                          'select',
                          {
                            class: 'status-select',
                            'aria-label': `Atualizar OS ${order.number}`,
                            onChange: (event: Event) => {
                              const value = (event.target as HTMLSelectElement).value;
                              if (value) emit('change-status', order, value);
                            },
                          },
                          [
                            h('option', { value: '' }, 'Atualizar'),
                            ...props
                              .nextStatuses(order.status)
                              .map((status) =>
                                h('option', { value: status }, props.statusLabel(status)),
                              ),
                          ],
                        )
                      : null,
                  ]),
                ),
              )
            : h('div', { class: 'empty compact' }, [
                h('span', '▤'),
                h('h3', 'Nenhuma OS por aqui'),
                h('p', 'Crie um orçamento para iniciar o atendimento.'),
              ]);
      },
    }),
  },
});
</script>

<style>
:root {
  font-family:
    Inter,
    ui-sans-serif,
    system-ui,
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
  color: #182c49;
  background: #f3f6fa;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  min-width: 320px;
}
button,
input,
select,
textarea {
  font: inherit;
}
button {
  cursor: pointer;
}
.login-screen {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: radial-gradient(circle at 15% 10%, #dce9f8 0, transparent 33%), #f4f7fb;
}
.login-card {
  width: min(100%, 440px);
  padding: 38px;
  background: #fff;
  border: 1px solid #e6ecf3;
  border-radius: 20px;
  box-shadow: 0 24px 70px #19345b14;
}
.logo-mark {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  background: #1769d2;
  color: #fff;
  font-weight: 850;
  letter-spacing: -1px;
  margin-bottom: 25px;
}
.logo-mark.mini {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  margin: 0;
  font-size: 13px;
}
.overline {
  margin: 0 0 8px;
  color: #77869c;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}
.login-card h1,
.page-header h1 {
  margin: 0;
  font-size: 28px;
  letter-spacing: -0.04em;
}
.subtle {
  color: #75839a;
  margin: 10px 0 28px;
  line-height: 1.5;
}
.form {
  display: grid;
  gap: 15px;
}
.form label {
  display: grid;
  gap: 7px;
  font-size: 13px;
  font-weight: 650;
  color: #33445e;
}
.form input,
.form select,
.form textarea {
  width: 100%;
  min-height: 45px;
  padding: 10px 12px;
  border: 1px solid #dbe3ee;
  border-radius: 10px;
  background: #fff;
  color: #1c2c43;
  outline: none;
}
.form textarea {
  resize: vertical;
}
.form input:focus,
.form select:focus,
.form textarea:focus {
  border-color: #2b73dc;
  box-shadow: 0 0 0 3px #2b73dc20;
}
.button {
  border: 0;
  border-radius: 10px;
  min-height: 42px;
  padding: 0 15px;
  font-weight: 720;
}
.button:disabled {
  opacity: 0.6;
  cursor: wait;
}
.primary {
  background: #1768d5;
  color: white;
  box-shadow: 0 4px 10px #1768d533;
}
.primary:hover {
  background: #1059bd;
}
.light {
  background: #eaf2ff;
  color: #175fc0;
}
.full {
  width: 100%;
  min-height: 47px;
  margin-top: 3px;
}
.link-button {
  border: 0;
  background: transparent;
  color: #2368c9;
  font-weight: 700;
  padding: 12px 0;
}
.login-card > .link-button {
  margin-top: 12px;
}
.layout {
  min-height: 100vh;
}
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: 240px;
  background: #fff;
  border-right: 1px solid #e7edf4;
  padding: 24px 16px;
  display: flex;
  flex-direction: column;
  z-index: 2;
}
.brand {
  display: flex;
  align-items: center;
  gap: 11px;
  color: #1b2f4e;
  background: transparent;
  border: 0;
  text-align: left;
  font-weight: 850;
  font-size: 16px;
  padding: 0 8px 35px;
}
.brand small {
  display: block;
  color: #8794a6;
  font-size: 11px;
  margin-top: 2px;
}
.sidebar nav {
  display: grid;
  gap: 7px;
}
.sidebar nav button {
  height: 47px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  padding: 0 13px;
  color: #738198;
  font-size: 14px;
  font-weight: 650;
}
.sidebar nav button.active {
  background: #eaf2ff;
  color: #1768d5;
}
.nav-icon {
  display: inline-grid;
  place-items: center;
  width: 25px;
  font-size: 18px;
  margin-right: 9px;
}
.profile {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 3px 0;
  border-top: 1px solid #edf1f5;
}
.avatar {
  flex: 0 0 38px;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #e7f0ff;
  color: #2168c5;
  font-weight: 800;
}
.profile-name {
  font-size: 12px;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
.logout {
  border: 0;
  background: transparent;
  color: #77859a;
  font-size: 20px;
  padding: 7px;
}
.main-content {
  margin-left: 240px;
  padding: 34px clamp(20px, 4vw, 58px) 60px;
  max-width: 1600px;
}
.page-header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 20px;
  margin: 0 0 27px;
}
.page-header h1 {
  font-size: 30px;
}
.header-actions {
  display: flex;
  gap: 9px;
}
.welcome {
  min-height: 180px;
  padding: 28px 32px;
  border-radius: 17px;
  background: linear-gradient(105deg, #165fc4, #2e83ed);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  overflow: hidden;
}
.welcome .overline,
.welcome p {
  color: #dbeaff;
}
.welcome h2 {
  font-size: 29px;
  letter-spacing: -0.04em;
  margin: 7px 0;
}
.welcome p:last-child {
  margin: 0;
}
.gear {
  font-size: 110px;
  color: #ffffff2a;
  margin-right: 10px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 15px;
  margin: 19px 0;
}
.stats article,
.panel {
  background: #fff;
  border: 1px solid #e5ebf2;
  border-radius: 15px;
}
.stats article {
  padding: 20px;
  display: grid;
  gap: 8px;
}
.stats article span {
  color: #738198;
  font-size: 13px;
  font-weight: 650;
}
.stats article strong {
  font-size: 29px;
  letter-spacing: -0.04em;
}
.stats article small {
  color: #8d9aae;
}
.panel {
  padding: 24px;
  margin-top: 18px;
}
.panel-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  margin-bottom: 19px;
}
.panel-title h2,
.dialog h2 {
  margin: 0 0 5px;
  font-size: 20px;
  letter-spacing: -0.03em;
}
.panel-title p {
  margin: 0;
  color: #8794a6;
  font-size: 13px;
}
.order-list,
.customer-list {
  display: grid;
}
.order-row,
.customer-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0;
  border-top: 1px solid #eef1f5;
}
.order-number {
  width: 48px;
  color: #2d6dcc;
  font-size: 13px;
}
.order-info,
.customer-info {
  display: grid;
  gap: 4px;
  flex: 1;
  min-width: 100px;
}
.order-info strong,
.customer-info strong {
  font-size: 13px;
}
.order-info span,
.customer-info span,
.document {
  font-size: 12px;
  color: #8794a6;
}
.badge {
  white-space: nowrap;
  border-radius: 100px;
  padding: 6px 9px;
  background: #eef2f7;
  color: #5f6e83;
  font-size: 10px;
  font-weight: 750;
}
.status-approved,
.status-ready {
  background: #e7f7ed;
  color: #138247;
}
.status-in_service {
  background: #eaf2ff;
  color: #2168c5;
}
.status-waiting_part,
.status-waiting_approval {
  background: #fff5dd;
  color: #a76a00;
}
.status-canceled,
.status-rejected {
  background: #fff0ef;
  color: #c14038;
}
.amount {
  font-size: 12px;
  white-space: nowrap;
}
.status-select {
  max-width: 125px;
  border: 1px solid #dfe6ee;
  border-radius: 8px;
  background: #fff;
  color: #51617a;
  padding: 7px;
  font-size: 10px;
}
.empty {
  min-height: 220px;
  display: grid;
  place-content: center;
  justify-items: center;
  text-align: center;
  color: #8996a8;
}
.empty > span {
  font-size: 32px;
  color: #92add1;
}
.empty h3 {
  margin: 10px 0 3px;
  color: #43536c;
}
.empty p {
  margin: 0 0 15px;
  font-size: 13px;
}
.empty.compact {
  min-height: 140px;
}
.alert {
  border-radius: 10px;
  padding: 11px 14px;
  margin: 0 0 14px;
  font-size: 13px;
}
.alert button {
  float: right;
  border: 0;
  background: transparent;
  color: inherit;
  text-decoration: underline;
}
.error {
  background: #fff0ef;
  color: #b43630;
}
.success {
  background: #e9f8ef;
  color: #167440;
}
.backdrop {
  position: fixed;
  inset: 0;
  background: #12233c77;
  display: grid;
  place-items: center;
  padding: 18px;
  z-index: 5;
}
.dialog {
  position: relative;
  background: #fff;
  border-radius: 18px;
  width: min(100%, 470px);
  max-height: 90vh;
  overflow: auto;
  padding: 29px;
  box-shadow: 0 25px 80px #071a3533;
}
.dialog h2 {
  font-size: 23px;
  margin-bottom: 22px;
}
.close {
  position: absolute;
  right: 15px;
  top: 13px;
  border: 0;
  background: #f1f4f8;
  border-radius: 50%;
  width: 34px;
  height: 34px;
  font-size: 22px;
  color: #66758b;
}
.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
@media (max-width: 850px) {
  .sidebar {
    width: 76px;
    padding: 19px 9px;
  }
  .brand {
    padding: 0 9px 34px;
  }
  .brand > span:last-child,
  .sidebar nav button:not(.active) {
    font-size: 0;
  }
  .sidebar nav button {
    padding: 0;
    text-align: center;
  }
  .sidebar nav button.active {
    font-size: 0;
  }
  .nav-icon {
    margin: 0;
  }
  .profile {
    flex-direction: column;
  }
  .profile-name,
  .logout {
    display: none;
  }
  .main-content {
    margin-left: 76px;
    padding: 25px 18px 45px;
  }
  .stats {
    gap: 9px;
  }
  .stats article {
    padding: 16px;
  }
  .order-row {
    flex-wrap: wrap;
    gap: 9px;
  }
  .order-info {
    min-width: calc(100% - 70px);
    flex-basis: calc(100% - 70px);
  }
  .status-select {
    margin-left: auto;
  }
}
@media (max-width: 560px) {
  .login-card {
    padding: 28px 22px;
  }
  .sidebar {
    inset: auto 0 0;
    width: auto;
    height: 65px;
    padding: 5px 8px;
    border-right: 0;
    border-top: 1px solid #e5ebf2;
    flex-direction: row;
    align-items: center;
  }
  .brand,
  .profile {
    display: none;
  }
  .sidebar nav {
    width: 100%;
    grid-template-columns: repeat(3, 1fr);
    gap: 3px;
  }
  .sidebar nav button,
  .sidebar nav button.active {
    height: 52px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 1px;
    font-size: 10px;
    padding: 0;
  }
  .nav-icon {
    width: auto;
    font-size: 17px;
  }
  .main-content {
    margin: 0;
    padding: 23px 14px 86px;
  }
  .page-header {
    align-items: start;
    flex-direction: column;
    margin-bottom: 19px;
  }
  .page-header h1 {
    font-size: 26px;
  }
  .header-actions {
    width: 100%;
  }
  .header-actions .button {
    flex: 1;
  }
  .welcome {
    min-height: 150px;
    padding: 23px;
  }
  .welcome h2 {
    font-size: 25px;
  }
  .gear {
    font-size: 75px;
    margin: 0;
  }
  .stats {
    grid-template-columns: 1fr 1fr;
  }
  .stats article:last-child {
    grid-column: span 2;
  }
  .panel {
    padding: 17px 13px;
  }
  .panel-title {
    align-items: start;
  }
  .panel-title h2 {
    font-size: 18px;
  }
  .panel-title > .header-actions {
    flex-direction: column;
    width: auto;
  }
  .order-number {
    width: 42px;
  }
  .badge {
    margin-left: 54px;
  }
  .amount {
    margin-left: auto;
  }
  .status-select {
    max-width: 145px;
  }
  .document {
    display: none;
  }
  .columns {
    grid-template-columns: 1fr;
  }
  .dialog {
    padding: 25px 19px;
  }
}
</style>

<style>
.send-link {
  min-height: 31px;
  border: 1px solid #d9e6f6;
  border-radius: 8px;
  background: #f5f9ff;
  color: #2168c5;
  padding: 0 9px;
  font-size: 10px;
  font-weight: 750;
  white-space: nowrap;
}
.send-link:hover {
  background: #eaf2ff;
}
.form .consent {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  color: #697991;
  font-size: 11px;
  font-weight: 550;
  line-height: 1.45;
}
.form .consent input {
  width: 16px;
  min-height: 16px;
  height: 16px;
  flex: 0 0 16px;
  margin: 1px 0 0;
  accent-color: #1768d5;
}
.form .consent span {
  display: block;
}
</style>
