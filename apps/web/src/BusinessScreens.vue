<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { api } from './api';

type Product = {
  id: string;
  code: string;
  barcode?: string | null;
  description: string;
  brand?: string | null;
  salePriceCents: number;
  costCents: number;
  stockQuantity: number | string;
  minimumStock: number | string;
  unit?: string;
};
type Customer = { id: string; name: string };
type Supplier = { id: string; name: string; phone?: string | null; email?: string | null };
type Cash = {
  id: string;
  openingCents: number;
  movements: {
    type: string;
    amountCents: number;
    description?: string | null;
    createdAt: string;
  }[];
} | null;
type User = { id: string; name: string; email: string; role: string; active?: boolean };
type Sale = {
  id: string;
  totalCents: number;
  method: string;
  createdAt: string;
  customer?: { name: string } | null;
  items: { description: string; quantity: number | string }[];
};
type Purchase = {
  id: string;
  totalCents: number;
  createdAt: string;
  supplier?: { name: string } | null;
  invoiceNumber?: string | null;
  items: { description: string; quantity: number | string }[];
};

const props = defineProps<{ screen: string; orderId?: string; customerId?: string }>();
const emit = defineEmits<{ back: []; changed: [message: string] }>();
const busy = ref(false),
  error = ref(''),
  notice = ref('');
const products = ref<Product[]>([]),
  customers = ref<Customer[]>([]),
  suppliers = ref<Supplier[]>([]),
  sales = ref<Sale[]>([]),
  purchases = ref<Purchase[]>([]),
  users = ref<User[]>([]),
  cash = ref<Cash>(null);
const productDialog = ref(false),
  supplierDialog = ref(false),
  teamDialog = ref(false),
  cashDialog = ref(false),
  stockTarget = ref<Product | null>(null);
const productForm = ref({
  code: '',
  barcode: '',
  description: '',
  brand: '',
  cost: 0,
  price: 0,
  stock: 0,
  minimum: 0,
  shelfLocation: '',
});
const supplierForm = ref({ name: '', phone: '', email: '' });
const userForm = ref({ name: '', email: '', password: '', role: 'RECEPTION' });
const stockForm = ref({ quantity: 1, note: '' });
const cashForm = ref({ amount: 0, description: '' });
const cashMovementType = ref<'supply' | 'withdrawal'>('supply');
const cart = ref<{ productId: string; quantity: number }[]>([]);
const barcodeInput = ref('');
const barcodeElement = ref<HTMLInputElement | null>(null);
const selectedCustomerId = ref(''),
  paymentMethod = ref('CASH');
const selectedProduct = ref(''),
  purchaseQuantity = ref(1),
  purchaseCost = ref(0),
  purchaseSupplierId = ref(''),
  invoiceNumber = ref('');
const screenNames: Record<string, string> = {
  vendas: 'Vendas e PDV',
  produtos: 'Produtos e estoque',
  compras: 'Compras e fornecedores',
  caixa: 'Caixa',
  equipe: 'Equipe',
  relatorios: 'Relatórios',
  'ordem-detalhe': 'Detalhe da ordem',
  'cliente-detalhe': 'Detalhe do cliente',
};
const totalCart = computed(() =>
  cart.value.reduce(
    (sum, line) =>
      sum +
      Number(products.value.find((p) => p.id === line.productId)?.salePriceCents ?? 0) *
        line.quantity,
    0,
  ),
);
const expectedCash = computed(
  () =>
    Number(cash.value?.openingCents ?? 0) +
    (cash.value?.movements ?? []).reduce(
      (sum, m) =>
        sum +
        (['INFLOW', 'SUPPLY'].includes(m.type)
          ? m.amountCents
          : ['OUTFLOW', 'WITHDRAWAL'].includes(m.type)
            ? -m.amountCents
            : 0),
      0,
    ),
);
const lowStock = computed(() =>
  products.value.filter((p) => Number(p.stockQuantity) <= Number(p.minimumStock)),
);
const salesTotal = computed(() => sales.value.reduce((sum, s) => sum + s.totalCents, 0));
const purchasesTotal = computed(() => purchases.value.reduce((sum, p) => sum + p.totalCents, 0));
const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    Number(cents || 0) / 100,
  );
const quantity = (value: number | string) =>
  Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const roleLabel = (role: string) =>
  (
    ({
      OWNER: 'Proprietário',
      ADMIN: 'Administrador',
      RECEPTION: 'Recepção',
      MECHANIC: 'Mecânico',
      STOCK_CLERK: 'Estoque',
    }) as Record<string, string>
  )[role] || role;

onMounted(() => void load());
watch(
  () => props.screen,
  () => void load(),
);

async function load() {
  error.value = '';
  try {
    const common = ['produtos', 'vendas', 'compras', 'relatorios'].includes(props.screen);
    if (common) products.value = await api<Product[]>('/catalog/products');
    if (['vendas', 'relatorios'].includes(props.screen)) {
      const [c, s] = await Promise.all([
        api<{ items: Customer[] }>('/customers?limit=100'),
        api<Sale[]>('/retail/sales'),
      ]);
      customers.value = c.items;
      sales.value = s;
    }
    if (['compras', 'relatorios'].includes(props.screen)) {
      const [sup, p] = await Promise.all([
        api<Supplier[]>('/retail/suppliers'),
        api<Purchase[]>('/retail/purchases'),
      ]);
      suppliers.value = sup;
      purchases.value = p;
    }
    if (props.screen === 'caixa') cash.value = await api<Cash>('/cash-register/current');
    if (props.screen === 'equipe') users.value = await api<User[]>('/users');
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Não foi possível carregar esta tela.';
  }
}
async function act(action: () => Promise<void>, message: string) {
  busy.value = true;
  error.value = '';
  try {
    await action();
    notice.value = message;
    await load();
    emit('changed', message);
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Não foi possível concluir a ação.';
  } finally {
    busy.value = false;
  }
}
function addCart() {
  if (!selectedProduct.value) return;
  const line = cart.value.find((x) => x.productId === selectedProduct.value);
  if (line) line.quantity++;
  else cart.value.push({ productId: selectedProduct.value, quantity: 1 });
}
async function scanAndAdd() {
  const code = barcodeInput.value.trim();
  if (!code) return;
  let product = products.value.find(
    (item) => item.barcode === code || item.code.toLowerCase() === code.toLowerCase(),
  );
  if (!product) {
    try {
      const matches = await api<Product[]>(`/catalog/products?search=${encodeURIComponent(code)}`);
      product = matches.find(
        (item) => item.barcode === code || item.code.toLowerCase() === code.toLowerCase(),
      );
      if (product && !products.value.some((item) => item.id === product!.id)) {
        products.value.push(product);
      }
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'Não foi possível consultar o código.';
    }
  }
  if (!product) {
    error.value = `Código ${code} não encontrado no catálogo.`;
  } else {
    const line = cart.value.find((item) => item.productId === product!.id);
    const nextQuantity = (line?.quantity ?? 0) + 1;
    if (nextQuantity > Number(product.stockQuantity)) {
      error.value = `Estoque insuficiente. Disponível: ${quantity(product.stockQuantity)}.`;
    } else if (line) {
      line.quantity = nextQuantity;
      error.value = '';
    } else {
      cart.value.push({ productId: product.id, quantity: 1 });
      error.value = '';
    }
  }
  barcodeInput.value = '';
  barcodeElement.value?.focus();
}

function changeLineQty(productId: string, delta: number) {
  const line = cart.value.find((item) => item.productId === productId);
  if (!line) return;
  const next = line.quantity + delta;
  const product = products.value.find((item) => item.id === productId);
  if (delta > 0 && product && next > Number(product.stockQuantity)) {
    error.value = `Estoque insuficiente para ${product.description}.`;
    return;
  }
  if (next <= 0) cart.value = cart.value.filter((item) => item.productId !== productId);
  else line.quantity = next;
}

async function sell() {
  await act(async () => {
    await api('/retail/sales', {
      method: 'POST',
      body: JSON.stringify({
        customerId: selectedCustomerId.value || undefined,
        method: paymentMethod.value,
        items: cart.value,
      }),
    });
    cart.value = [];
    selectedCustomerId.value = '';
  }, 'Venda registrada e estoque atualizado.');
}
async function addProduct() {
  await act(async () => {
    await api('/catalog/products', {
      method: 'POST',
      body: JSON.stringify({
        code: productForm.value.code,
        barcode: productForm.value.barcode || undefined,
        description: productForm.value.description,
        brand: productForm.value.brand || undefined,
        costCents: Math.round(productForm.value.cost * 100),
        salePriceCents: Math.round(productForm.value.price * 100),
        initialStock: productForm.value.stock,
        minimumStock: productForm.value.minimum,
        shelfLocation: productForm.value.shelfLocation || undefined,
      }),
    });
    productDialog.value = false;
    productForm.value = {
      code: '',
      barcode: '',
      description: '',
      brand: '',
      cost: 0,
      price: 0,
      stock: 0,
      minimum: 0,
      shelfLocation: '',
    };
  }, 'Produto cadastrado.');
}
async function adjustStock(type: string) {
  if (!stockTarget.value) return;
  await act(async () => {
    await api(`/catalog/products/${stockTarget.value!.id}/stock`, {
      method: 'POST',
      body: JSON.stringify({
        type,
        quantity: stockForm.value.quantity,
        note: stockForm.value.note || undefined,
      }),
    });
    stockTarget.value = null;
    stockForm.value = { quantity: 1, note: '' };
  }, 'Estoque atualizado.');
}
async function saveSupplier() {
  await act(async () => {
    await api('/retail/suppliers', { method: 'POST', body: JSON.stringify(supplierForm.value) });
    supplierDialog.value = false;
    supplierForm.value = { name: '', phone: '', email: '' };
  }, 'Fornecedor cadastrado.');
}
async function buy() {
  if (!selectedProduct.value) return;
  await act(async () => {
    await api('/retail/purchases', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: purchaseSupplierId.value || undefined,
        invoiceNumber: invoiceNumber.value || undefined,
        items: [
          {
            productId: selectedProduct.value,
            quantity: purchaseQuantity.value,
            unitCostCents: Math.round(purchaseCost.value * 100),
          },
        ],
      }),
    });
    selectedProduct.value = '';
    invoiceNumber.value = '';
    purchaseQuantity.value = 1;
  }, 'Compra registrada e saldo do estoque atualizado.');
}
async function saveUser() {
  await act(async () => {
    await api('/users', { method: 'POST', body: JSON.stringify(userForm.value) });
    teamDialog.value = false;
    userForm.value = { name: '', email: '', password: '', role: 'RECEPTION' };
  }, 'Acesso da equipe criado.');
}
async function cashAction(path: string, body: object, message: string) {
  await act(async () => {
    await api(path, { method: 'POST', body: JSON.stringify(body) });
    cashDialog.value = false;
    cashForm.value = { amount: 0, description: '' };
  }, message);
}
</script>

<template>
  <div
    class="business-screen"
    @keydown.f2.window.prevent="barcodeElement?.focus()"
    @keydown.f4.window.prevent="cart.length && sell()"
  >
    <p v-if="error" class="alert error">{{ error }}</p>
    <p v-if="notice" class="alert success">{{ notice }}</p>
    <template v-if="screen === 'produtos'">
      <section class="panel">
        <div class="panel-title">
          <div>
            <h2>Produtos e estoque</h2>
            <p>{{ products.length }} itens cadastrados · {{ lowStock.length }} abaixo do mínimo</p>
          </div>
          <button class="button primary" @click="productDialog = true">+ Novo produto</button>
        </div>
        <div v-if="products.length" class="data-table">
          <div class="table-head">
            <span>Produto</span><span>Código</span><span>Estoque</span><span>Preço</span
            ><span>Ações</span>
          </div>
          <article v-for="p in products" :key="p.id" class="table-row">
            <div>
              <strong>{{ p.description }}</strong><small>{{ p.brand || 'Sem marca' }}</small>
            </div>
            <span>{{ p.code }}</span><span
              ><b :class="Number(p.stockQuantity) <= Number(p.minimumStock) ? 'stock-low' : ''"
                >{{ quantity(p.stockQuantity) }} {{ p.unit || 'un' }}</b
              ><small>Mín. {{ quantity(p.minimumStock) }}</small></span
            ><strong>{{ money(p.salePriceCents) }}</strong
            ><button class="button light compact" @click="stockTarget = p">Ajustar estoque</button>
          </article>
        </div>
        <div v-else class="empty">
          <h3>Cadastre os primeiros produtos</h3>
          <p>O estoque também pode ser alimentado por compras registradas.</p>
          <button class="button primary" @click="productDialog = true">Cadastrar produto</button>
        </div>
      </section>
    </template>
    <template v-else-if="screen === 'vendas'"
      ><div class="stats">
        <article>
          <span>Vendas registradas</span><strong>{{ sales.length }}</strong
          ><small>últimos lançamentos</small>
        </article>
        <article>
          <span>Total vendido</span><strong>{{ money(salesTotal) }}</strong
          ><small>no período carregado</small>
        </article>
        <article>
          <span>Produtos disponíveis</span><strong>{{ products.length }}</strong
          ><small>no catálogo</small>
        </article>
      </div>
      <div class="sales-layout">
        <section class="panel">
          <div class="panel-title">
            <div>
              <h2>Nova venda</h2>
              <p>Leia o código de barras ou toque para adicionar produtos</p>
            </div>
          </div>
          <form class="barcode-entry" @submit.prevent="scanAndAdd">
            <label for="pdv-barcode">Código de barras <kbd>F2</kbd></label>
            <div class="barcode-input-row">
              <input
                id="pdv-barcode"
                ref="barcodeElement"
                v-model="barcodeInput"
                autofocus
                autocomplete="off"
                placeholder="Bipe ou digite o código e pressione Enter"
              />
              <button class="button primary" type="submit">Adicionar item</button>
            </div>
          </form>
          <div class="form-inline">
            <label
              >Produto<select v-model="selectedProduct">
                <option value="">Selecione um produto</option>
                <option v-for="p in products" :key="p.id" :value="p.id">
                  {{ p.description }} · {{ money(p.salePriceCents) }}
                </option>
              </select></label
            ><button class="button light" @click="addCart">Adicionar</button>
          </div>
          <label class="field-label"
            >Cliente (opcional)<select v-model="selectedCustomerId">
              <option value="">Venda sem identificação</option>
              <option v-for="c in customers" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select></label
          >
          <div class="cart-list">
            <article v-for="line in cart" :key="line.productId">
              <span class="cart-product-name">{{
                products.find((p) => p.id === line.productId)?.description
              }}</span>
              <div class="quantity-stepper">
                <button
                  type="button"
                  aria-label="Diminuir quantidade"
                  @click="changeLineQty(line.productId, -1)"
                >
                  −</button
                ><strong>{{ line.quantity }}</strong
                ><button
                  type="button"
                  aria-label="Aumentar quantidade"
                  @click="changeLineQty(line.productId, 1)"
                >
                  +
                </button>
              </div>
              <strong>{{
                money(
                  (products.find((p) => p.id === line.productId)?.salePriceCents || 0) *
                    line.quantity,
                )
              }}</strong><button class="link-button" @click="cart = cart.filter((x) => x !== line)">
                Remover
              </button>
            </article>
            <p v-if="!cart.length" class="subtle">Adicione produtos para iniciar a venda.</p>
          </div>
          <div class="checkout">
            <label
              >Pagamento<select v-model="paymentMethod">
                <option value="CASH">Dinheiro</option>
                <option value="PIX">Pix</option>
                <option value="DEBIT">Débito</option>
                <option value="CREDIT">Crédito</option>
                <option value="INVOICE">Fiado / faturado</option>
              </select></label
            ><strong>Total {{ money(totalCart) }}</strong
            ><button class="button primary" :disabled="busy || !cart.length" @click="sell">
              Finalizar venda
            </button>
          </div>
        </section>
        <section class="panel">
          <div class="panel-title">
            <div>
              <h2>Vendas recentes</h2>
              <p>Movimento registrado no sistema</p>
            </div>
          </div>
          <div class="compact-list">
            <article v-for="s in sales.slice(0, 8)" :key="s.id">
              <div>
                <strong>{{ s.customer?.name || 'Venda balcão' }}</strong><small
                  >{{ new Date(s.createdAt).toLocaleString('pt-BR') }} · {{ s.method }}</small
                >
              </div>
              <strong>{{ money(s.totalCents) }}</strong>
            </article>
            <p v-if="!sales.length" class="empty-note">Nenhuma venda ainda.</p>
          </div>
        </section>
      </div></template
    >
    <template v-else-if="screen === 'compras'"
      ><section class="panel">
        <div class="panel-title">
          <div>
            <h2>Entrada de compra</h2>
            <p>Registre a compra para atualizar o estoque e custo</p>
          </div>
          <button class="button light" @click="supplierDialog = true">+ Fornecedor</button>
        </div>
        <div class="form-grid">
          <label
            >Fornecedor<select v-model="purchaseSupplierId">
              <option value="">Sem fornecedor</option>
              <option v-for="s in suppliers" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select></label
          ><label>Nº da nota<input v-model="invoiceNumber" /></label
          ><label
            >Produto<select v-model="selectedProduct">
              <option value="">Selecione</option>
              <option v-for="p in products" :key="p.id" :value="p.id">{{ p.description }}</option>
            </select></label
          ><label
            >Novo saldo<input
              v-model.number="purchaseQuantity"
              type="number"
              min="0.001"
              step="0.001" /></label
          ><label
            >Custo unitário (R$)<input
              v-model.number="purchaseCost"
              type="number"
              min="0"
              step="0.01" /></label
          ><button
            class="button primary align-end"
            :disabled="busy || !selectedProduct"
            @click="buy"
          >
            Registrar compra
          </button>
        </div>
      </section>
      <section class="panel">
        <div class="panel-title">
          <div>
            <h2>Fornecedores</h2>
            <p>{{ suppliers.length }} cadastrados</p>
          </div>
        </div>
        <div class="compact-list">
          <article v-for="s in suppliers" :key="s.id">
            <div>
              <strong>{{ s.name }}</strong><small>{{ s.phone || s.email || 'Sem contato' }}</small>
            </div>
          </article>
          <p v-if="!suppliers.length" class="empty-note">
            Cadastre fornecedores para organizar suas compras.
          </p>
        </div>
      </section>
      <section class="panel">
        <div class="panel-title">
          <div>
            <h2>Compras recentes</h2>
            <p>Total registrado: {{ money(purchasesTotal) }}</p>
          </div>
        </div>
        <div class="compact-list">
          <article v-for="p in purchases.slice(0, 10)" :key="p.id">
            <div>
              <strong
                >{{ p.supplier?.name || 'Compra avulsa' }} ·
                {{ p.invoiceNumber || 'Sem nota' }}</strong
              ><small>{{ new Date(p.createdAt).toLocaleDateString('pt-BR') }}</small>
            </div>
            <strong>{{ money(p.totalCents) }}</strong>
          </article>
        </div>
      </section></template
    >
    <template v-else-if="screen === 'caixa'"
      ><div class="stats">
        <article>
          <span>Status</span><strong>{{ cash ? 'Aberto' : 'Fechado' }}</strong
          ><small>{{ cash ? 'caixa em operação' : 'abra para registrar movimentos' }}</small>
        </article>
        <article v-if="cash">
          <span>Saldo esperado</span><strong>{{ money(expectedCash) }}</strong
          ><small>abertura e movimentos</small>
        </article>
        <article v-if="cash">
          <span>Movimentos</span><strong>{{ cash.movements.length }}</strong
          ><small>neste caixa</small>
        </article>
      </div>
      <section class="panel">
        <div class="panel-title">
          <div>
            <h2>{{ cash ? 'Movimentos do caixa' : 'Abrir caixa' }}</h2>
            <p>{{ cash ? 'Entradas e retiradas da operação' : 'Informe o valor inicial' }}</p>
          </div>
          <button v-if="cash" class="button primary" @click="cashDialog = true">
            + Movimentar
          </button>
        </div>
        <form
          v-if="!cash"
          class="form-inline"
          @submit.prevent="
            cashAction(
              '/cash-register/open',
              { openingCents: Math.round(cashForm.amount * 100) },
              'Caixa aberto.',
            )
          "
        >
          <label
            >Fundo de abertura (R$)<input
              v-model.number="cashForm.amount"
              type="number"
              min="0"
              step="0.01" /></label
          ><button class="button primary" :disabled="busy">Abrir caixa</button>
        </form>
        <div v-if="cash" class="compact-list">
          <article>
            <div><strong>Abertura do caixa</strong><small>Saldo inicial</small></div>
            <strong>{{ money(cash.openingCents) }}</strong>
          </article>
          <article v-for="m in [...cash.movements].reverse()" :key="m.createdAt + m.type">
            <div>
              <strong>{{ m.description || m.type }}</strong><small>{{
                new Date(m.createdAt).toLocaleString('pt-BR')
              }}</small>
            </div>
            <strong>{{ money(m.amountCents) }}</strong>
          </article>
          <p v-if="!cash.movements.length" class="empty-note">
            Nenhum movimento manual registrado.
          </p>
        </div>
        <button
          v-if="cash"
          class="button light close-cash"
          :disabled="busy"
          @click="
            cashAction(
              '/cash-register/close',
              { closingCents: Math.round(expectedCash) },
              'Caixa fechado.',
            )
          "
        >
          Fechar caixa · {{ money(expectedCash) }}
        </button>
      </section>
      <section v-if="cash" class="panel">
        <div class="panel-title">
          <div>
            <h2>Resumo</h2>
            <p>Conferência rápida do caixa</p>
          </div>
        </div>
        <div class="summary-line">
          <span>Valor de abertura</span><strong>{{ money(cash.openingCents) }}</strong>
        </div>
        <div class="summary-line">
          <span>Entradas e suprimentos</span
          ><strong>{{
            money(
              cash.movements
                .filter((m) => ['INFLOW', 'SUPPLY'].includes(m.type))
                .reduce((a, m) => a + m.amountCents, 0),
            )
          }}</strong>
        </div>
        <div class="summary-line">
          <span>Retiradas e saídas</span
          ><strong>{{
            money(
              cash.movements
                .filter((m) => ['OUTFLOW', 'WITHDRAWAL'].includes(m.type))
                .reduce((a, m) => a + m.amountCents, 0),
            )
          }}</strong>
        </div>
        <div class="summary-line total">
          <span>Saldo esperado</span><strong>{{ money(expectedCash) }}</strong>
        </div>
      </section></template
    >
    <template v-else-if="screen === 'equipe'"
      ><section class="panel">
        <div class="panel-title">
          <div>
            <h2>Acessos da equipe</h2>
            <p>Controle quem pode operar cada área</p>
          </div>
          <button class="button primary" @click="teamDialog = true">+ Novo acesso</button>
        </div>
        <div class="compact-list">
          <article v-for="u in users" :key="u.id">
            <span class="avatar">{{ u.name.slice(0, 1).toUpperCase() }}</span>
            <div class="team-person">
              <strong>{{ u.name }}</strong><small>{{ u.email }}</small>
            </div>
            <span class="badge">{{ roleLabel(u.role) }}</span>
          </article>
          <p v-if="!users.length" class="empty-note">Nenhum acesso cadastrado.</p>
        </div>
      </section></template
    >
    <template v-else-if="screen === 'relatorios'"
      ><div class="stats">
        <article>
          <span>Vendas</span><strong>{{ money(salesTotal) }}</strong
          ><small>{{ sales.length }} lançamentos carregados</small>
        </article>
        <article>
          <span>Compras</span><strong>{{ money(purchasesTotal) }}</strong
          ><small>{{ purchases.length }} lançamentos carregados</small>
        </article>
        <article>
          <span>Produtos em alerta</span><strong>{{ lowStock.length }}</strong
          ><small>no mínimo ou abaixo</small>
        </article>
      </div>
      <div class="reports-layout">
        <section class="panel">
          <div class="panel-title">
            <div>
              <h2>Produtos para repor</h2>
              <p>Estoque igual ou menor que o mínimo configurado</p>
            </div>
          </div>
          <div class="compact-list">
            <article v-for="p in lowStock" :key="p.id">
              <div>
                <strong>{{ p.description }}</strong><small
                  >{{ p.code }} · mínimo {{ quantity(p.minimumStock) }}</small
                >
              </div>
              <span class="badge warning"
                >{{ quantity(p.stockQuantity) }} {{ p.unit || 'un' }}</span
              >
            </article>
            <p v-if="!lowStock.length" class="empty-note">Nenhum produto em alerta.</p>
          </div>
        </section>
        <section class="panel">
          <div class="panel-title">
            <div>
              <h2>Desempenho de vendas</h2>
              <p>Últimos lançamentos disponíveis</p>
            </div>
          </div>
          <div class="compact-list">
            <article v-for="s in sales.slice(0, 10)" :key="s.id">
              <div>
                <strong>{{ s.customer?.name || 'Venda balcão' }}</strong><small>{{
                  new Date(s.createdAt).toLocaleDateString('pt-BR')
                }}</small>
              </div>
              <strong>{{ money(s.totalCents) }}</strong>
            </article>
            <p v-if="!sales.length" class="empty-note">
              As vendas aparecerão após os primeiros registros.
            </p>
          </div>
        </section>
      </div></template
    >
    <template v-else
      ><section class="panel">
        <div class="panel-title">
          <div>
            <h2>Detalhes do cadastro</h2>
            <p>Esta área será aberta a partir do respectivo registro.</p>
          </div>
          <button class="button light" @click="emit('back')">Voltar</button>
        </div>
        <p class="subtle">Selecione um registro na lista para ver seus detalhes.</p>
      </section></template
    >

    <div v-if="productDialog" class="backdrop" @click.self="productDialog = false">
      <section class="dialog">
        <button class="close" @click="productDialog = false">×</button>
        <p class="overline">Catálogo</p>
        <h2>Novo produto</h2>
        <form class="form" @submit.prevent="addProduct">
          <label
            >Código de barras<input
              v-model="productForm.barcode"
              inputmode="numeric"
              autocomplete="off"
          /></label>
          <label>Código<input v-model="productForm.code" required /></label
          ><label>Descrição<input v-model="productForm.description" required /></label
          ><label>Marca<input v-model="productForm.brand" /></label>
          <div class="form-grid">
            <label
              >Custo (R$)<input
                v-model.number="productForm.cost"
                type="number"
                min="0"
                step="0.01" /></label
            ><label
              >Preço (R$)<input
                v-model.number="productForm.price"
                type="number"
                min="0"
                step="0.01" /></label
            ><label
              >Estoque inicial<input
                v-model.number="productForm.stock"
                type="number"
                min="0"
                step="0.001" /></label
            ><label
              >Estoque mínimo<input
                v-model.number="productForm.minimum"
                type="number"
                min="0"
                step="0.001" /></label
            ><label>Prateleira<input v-model="productForm.shelfLocation" /></label>
          </div>
          <button class="button primary" :disabled="busy">Salvar produto</button>
        </form>
      </section>
    </div>
    <div v-if="stockTarget" class="backdrop" @click.self="stockTarget = null">
      <section class="dialog">
        <button class="close" @click="stockTarget = null">×</button>
        <p class="overline">{{ stockTarget.description }}</p>
        <h2>Ajustar estoque</h2>
        <p>Saldo atual: {{ quantity(stockTarget.stockQuantity) }}</p>
        <form class="form" @submit.prevent="adjustStock('ADJUSTMENT')">
          <label
            >Quantidade<input
              v-model.number="stockForm.quantity"
              type="number"
              min="0.001"
              step="0.001"
              required /></label
          ><label>Observação<input v-model="stockForm.note" /></label
          ><button class="button primary" :disabled="busy">Registrar ajuste</button>
        </form>
        <button class="link-button" @click="adjustStock('LOSS')">
          Registrar perda desta quantidade
        </button>
      </section>
    </div>
    <div v-if="supplierDialog" class="backdrop" @click.self="supplierDialog = false">
      <section class="dialog">
        <button class="close" @click="supplierDialog = false">×</button>
        <h2>Novo fornecedor</h2>
        <form class="form" @submit.prevent="saveSupplier">
          <label>Nome<input v-model="supplierForm.name" required /></label
          ><label>Telefone<input v-model="supplierForm.phone" /></label
          ><label>E-mail<input v-model="supplierForm.email" type="email" /></label
          ><button class="button primary" :disabled="busy">Salvar fornecedor</button>
        </form>
      </section>
    </div>
    <div v-if="teamDialog" class="backdrop" @click.self="teamDialog = false">
      <section class="dialog">
        <button class="close" @click="teamDialog = false">×</button>
        <h2>Novo acesso</h2>
        <form class="form" @submit.prevent="saveUser">
          <label>Nome<input v-model="userForm.name" required /></label
          ><label>E-mail<input v-model="userForm.email" type="email" required /></label
          ><label
            >Senha inicial<input
              v-model="userForm.password"
              type="password"
              minlength="10"
              required /></label
          ><label
            >Perfil<select v-model="userForm.role">
              <option value="RECEPTION">Recepção</option>
              <option value="MECHANIC">Mecânico</option>
              <option value="STOCK_CLERK">Estoque</option>
              <option value="ADMIN">Administrador</option>
            </select></label
          ><button class="button primary" :disabled="busy">Criar acesso</button>
        </form>
      </section>
    </div>
    <div v-if="cashDialog" class="backdrop" @click.self="cashDialog = false">
      <section class="dialog">
        <button class="close" @click="cashDialog = false">×</button>
        <h2>Movimentar caixa</h2>
        <form
          class="form"
          @submit.prevent="
            cashAction(
              `/cash-register/${cashMovementType}`,
              { amountCents: Math.round(cashForm.amount * 100), description: cashForm.description },
              cashMovementType === 'supply' ? 'Suprimento registrado.' : 'Retirada registrada.',
            )
          "
        >
          <label
            >Tipo<select v-model="cashMovementType">
              <option value="supply">Entrada / suprimento</option>
              <option value="withdrawal">Retirada</option>
            </select></label
          ><label
            >Valor (R$)<input
              v-model.number="cashForm.amount"
              type="number"
              min="0.01"
              step="0.01"
              required /></label
          ><label>Descrição<input v-model="cashForm.description" required /></label
          ><button class="button primary" :disabled="busy">Registrar movimento</button>
        </form>
      </section>
    </div>
  </div>
</template>

<style scoped>
.business-screen {
  display: grid;
  gap: 20px;
}
.business-screen .panel {
  margin: 0;
}
.data-table {
  display: grid;
}
.table-head,
.table-row {
  display: grid;
  grid-template-columns: minmax(200px, 2fr) 1fr 1fr 1fr auto;
  align-items: center;
  gap: 16px;
  padding: 14px 10px;
  border-bottom: 1px solid var(--line, #e5e7eb);
}
.table-head {
  color: var(--muted, #657078);
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
}
.table-row small,
.compact-list small {
  display: block;
  color: var(--muted, #657078);
  margin-top: 4px;
}
.stock-low {
  color: #b45309;
}
.compact {
  padding: 8px 12px;
}
.sales-layout,
.reports-layout {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 20px;
}
.form-inline,
.checkout {
  display: flex;
  align-items: end;
  gap: 12px;
  flex-wrap: wrap;
}
.form-inline label,
.checkout label {
  flex: 1;
}
.field-label {
  display: grid;
  gap: 6px;
  margin-top: 14px;
}
.business-screen input,
.business-screen select {
  width: 100%;
  min-height: 42px;
  border: 1px solid var(--line, #d8dde0);
  border-radius: 8px;
  padding: 9px 11px;
  background: white;
  color: inherit;
  font: inherit;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-top: 14px;
}
.form-grid label {
  display: grid;
  gap: 6px;
}
.align-end {
  align-self: end;
}
.cart-list,
.compact-list {
  display: grid;
}
.cart-list article,
.compact-list article {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 13px 4px;
  border-bottom: 1px solid var(--line, #e5e7eb);
}
.cart-list article > span,
.compact-list article > div {
  flex: 1;
}
.checkout {
  justify-content: flex-end;
  padding-top: 16px;
  border-top: 1px solid var(--line, #e5e7eb);
  margin-top: 12px;
}
.checkout strong {
  font-size: 20px;
}
.empty-note {
  color: var(--muted, #657078);
  padding: 12px 0;
}
.summary-line {
  display: flex;
  justify-content: space-between;
  padding: 13px 0;
  border-bottom: 1px solid var(--line, #e5e7eb);
}
.summary-line.total {
  font-size: 18px;
}
.close-cash {
  margin-top: 16px;
}
.team-person {
  flex: 1;
}
.badge.warning {
  color: #92400e;
  background: #fef3c7;
}
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: #14202488;
  display: grid;
  place-items: center;
  padding: 20px;
}
.dialog {
  position: relative;
  background: white;
  color: #202a2d;
  border-radius: 14px;
  padding: 28px;
  width: min(560px, 100%);
  max-height: 90vh;
  overflow: auto;
  box-shadow: 0 20px 70px #0003;
}
.dialog h2 {
  margin: 4px 0 18px;
}
.dialog .form {
  display: grid;
  gap: 14px;
}
.dialog .form label {
  display: grid;
  gap: 6px;
}
.close {
  position: absolute;
  right: 14px;
  top: 12px;
  border: 0;
  background: transparent;
  font-size: 26px;
  cursor: pointer;
}
@media (max-width: 900px) {
  .sales-layout,
  .reports-layout {
    grid-template-columns: 1fr;
  }
  .table-head {
    display: none;
  }
  .table-row {
    grid-template-columns: 1fr 1fr;
  }
  .form-grid {
    grid-template-columns: 1fr 1fr;
  }
}
@media (max-width: 560px) {
  .table-row {
    grid-template-columns: 1fr;
  }
  .form-grid {
    grid-template-columns: 1fr;
  }
  .checkout {
    align-items: stretch;
    flex-direction: column;
  }
}
.barcode-entry {
  margin: 12px 0 18px;
  padding: 16px;
  background: #f4f7fa;
  border: 1px solid #dbe3ea;
  border-radius: 12px;
}
.barcode-entry label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 700;
  margin-bottom: 8px;
}
.barcode-entry kbd {
  font-size: 12px;
  padding: 4px 8px;
  background: #e5ebf2;
  border-radius: 6px;
}
.barcode-input-row {
  display: flex;
  gap: 10px;
}
.barcode-input-row input {
  height: 58px;
  font-size: 19px;
  letter-spacing: 0.04em;
}
.barcode-input-row .button,
.checkout .button {
  min-height: 54px;
  padding-inline: 22px;
  font-size: 16px;
}
.quantity-stepper {
  display: flex;
  align-items: center;
  gap: 12px;
}
.quantity-stepper button {
  width: 44px;
  height: 44px;
  border: 1px solid #cbd5df;
  background: #fff;
  border-radius: 10px;
  font-size: 22px;
}
.quantity-stepper strong {
  min-width: 24px;
  text-align: center;
}
.cart-product-name {
  flex: 1;
}
.checkout {
  position: sticky;
  bottom: 0;
  background: #fff;
  padding: 16px 0;
  z-index: 2;
}
@media (max-width: 560px) {
  .barcode-input-row {
    flex-direction: column;
  }
  .barcode-input-row .button {
    width: 100%;
  }
  .checkout .button {
    width: 100%;
  }
}
</style>
