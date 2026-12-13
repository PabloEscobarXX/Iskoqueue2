// ---------- State ----------
let activeCategory = "All";
let query = "";
let currentDetailStall = null;
const RECENT_SEARCHES_KEY = "kainan_recent_searches";
const RESULTS_PER_PAGE = 10;
let currentResultsPage = 1;
let vendorSubmittedPage = 1;
let vendorSubmittedDateFrom = "";
let vendorSubmittedDateTo = "";
let cartPreviousPage = "home";
let cartPreviousLayout = "split";
let cartPreviousNav = "";

// ---------- Elements ----------
const $cards = document.getElementById("cards");
const $count = document.getElementById("count");
const $chips = document.getElementById("chips");
const $search = document.getElementById("search");
const $listView = document.getElementById("list-view");
const $detailView = document.getElementById("detail-view");
const $home = document.getElementById("home");
const $results = document.getElementById("results");
const $profilePage = document.getElementById("profile-page");
const $bottomNav = document.getElementById("bottom-nav");
const $craveForm = document.getElementById("crave-form");
const $craveInput = document.getElementById("crave-input");
const $suggest = document.getElementById("suggest");
const $homeStalls = document.getElementById("home-stalls");
const $auth = document.getElementById("auth");
const $adminPanel = document.getElementById("admin-panel");
const $vendorPanel = document.getElementById("vendor-panel");
const cart = new Map();

// ---------- Map setup ----------
// Start focused on the stalls while allowing fitBounds to zoom in along the route.
const PUP_CENTER = [14.59765, 121.01034];

const map = L.map("map", {
  center: PUP_CENTER,
  zoom: 18,
  minZoom: 17,
  maxZoom: 19,
});

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

const markerLayer = L.layerGroup().addTo(map);

function makePin(stall) {
  return L.divIcon({
    className: "",
    html: `<div class="pin" style="background:${stall.color}"><span>${stall.emoji}</span></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
  });
}

// ---------- Helpers ----------
function isOpenNow(stall) {
  if (typeof stall.manualOpen === "boolean") return stall.manualOpen;
  const hour = new Date().getHours() + new Date().getMinutes() / 60;
  // handles places that close after midnight (e.g. open 18, close 4)
  return stall.open < stall.close
    ? hour >= stall.open && hour < stall.close
    : hour >= stall.open || hour < stall.close;
}

function formatHour(h) {
  const hh = h % 24;
  const suffix = hh >= 12 ? "PM" : "AM";
  const twelve = hh % 12 === 0 ? 12 : hh % 12;
  return `${twelve}:00 ${suffix}`;
}

const peso = (n) => "₱" + n.toLocaleString("en-PH");
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));

function matches(stall) {
  const inCategory = activeCategory === "All" || stall.category === activeCategory;
  const q = query.trim().toLowerCase();
  if (!q) return inCategory;
  const inText =
    stall.name.toLowerCase().includes(q) ||
    stall.category.toLowerCase().includes(q) ||
    stall.area.toLowerCase().includes(q) ||
    stall.menu.some((m) => m.name.toLowerCase().includes(q));
  return inCategory && inText;
}

// ---------- Category chips ----------
function renderChips() {
  const categories = ["All", ...new Set(STALLS.map((s) => s.category))];
  $chips.innerHTML = "";
  categories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.className = "chip";
    btn.textContent = cat;
    btn.setAttribute("aria-pressed", String(cat === activeCategory));
    btn.addEventListener("click", () => {
      activeCategory = cat;
      renderChips();
      renderList();
    });
    $chips.appendChild(btn);
  });
}

function createSponsoredAd(stall, variant, layout = "split") {
  const ad = document.createElement("button");
  ad.type = "button";
  ad.className = `ad-card ad-card--${variant}`;

  const label = document.createElement("span");
  label.className = "ad-label";
  label.textContent = variant === "featured"
    ? "Featured campus partner"
    : variant === "deal"
      ? "Sponsored pick"
      : variant === "banner"
        ? "Campus spotlight · Sponsored"
        : "Sponsored";

  const art = document.createElement("span");
  art.className = "ad-art";
  art.style.setProperty("--stall-color", stall.color);
  art.setAttribute("aria-hidden", "true");
  art.textContent = stall.emoji;

  const copy = document.createElement("span");
  copy.className = "ad-copy";
  const name = document.createElement("strong");
  name.textContent = stall.name;
  const detail = document.createElement("span");
  detail.className = "ad-detail";
  detail.textContent = `${stall.category} · ${stall.eta}`;
  const action = document.createElement("span");
  action.className = "ad-action";
  action.textContent = variant === "deal" ? "Explore the menu →" : "See what’s cooking →";
  copy.append(name, detail, action);
  ad.append(label, art, copy);
  ad.setAttribute("aria-label", `Sponsored: ${stall.name} — See menu`);
  ad.addEventListener("click", () => showResults({ q: stall.name, layout }));
  return ad;
}

// ---------- List + markers ----------
function renderList() {
  const allResults = STALLS.filter(matches);
  const totalPages = Math.max(1, Math.ceil(allResults.length / RESULTS_PER_PAGE));
  currentResultsPage = Math.min(currentResultsPage, totalPages);
  const start = (currentResultsPage - 1) * RESULTS_PER_PAGE;
  const results = allResults.slice(start, start + RESULTS_PER_PAGE);

  $count.textContent = `${allResults.length} ${allResults.length === 1 ? "stall" : "stalls"} found`;
  $cards.innerHTML = "";
  markerLayer.clearLayers();

  // Keep every matching shop on the map; pagination only limits the side-list cards.
  allResults.forEach((stall) => {
    L.marker([stall.lat, stall.lng], { icon: makePin(stall), title: stall.name })
      .addTo(markerLayer)
      .bindTooltip(stall.name)
      .on("click", () => showDetail(stall));
  });

  if (results.length === 0) {
    $cards.innerHTML = `<li class="empty">No stalls match your search. Try a different dish or category.</li>`;
  } else {
    results.forEach((stall) => {
      const open = isOpenNow(stall);
      const li = document.createElement("li");
      li.innerHTML = `
        <button class="card" type="button">
          <div class="thumb" style="background:${stall.color}22">${stall.emoji}</div>
          <div>
            <h3>${stall.name}</h3>
            <div class="meta">${stall.category} · ${stall.area}</div>
            <div class="row">
              <span>${stall.eta}</span>
              <span class="status ${open ? "is-open" : "is-closed"}">${open ? "Open now" : "Closed"}</span>
            </div>
          </div>
        </button>`;
      li.querySelector("button").addEventListener("click", () => showDetail(stall));
      $cards.appendChild(li);
    });
  }

  // Zoom the map to every matching shop, not only the first page of list cards.
  if (allResults.length && !$results.classList.contains("list-only")) {
    const bounds = L.latLngBounds(allResults.map((s) => [s.lat, s.lng]));
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 19 });
  }

  let pagination = document.getElementById("results-pagination");
  if (!pagination) {
    pagination = document.createElement("nav");
    pagination.id = "results-pagination";
    pagination.className = "results-pagination";
    pagination.setAttribute("aria-label", "Search result pages");
    $cards.after(pagination);
  }
  pagination.replaceChildren();
  if (totalPages > 1) {
    for (let page = 1; page <= totalPages; page++) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(page);
      button.setAttribute("aria-current", String(page === currentResultsPage));
      button.disabled = page === currentResultsPage;
      button.addEventListener("click", () => {
        currentResultsPage = page;
        renderList();
      });
      pagination.appendChild(button);
    }
  }
}

// ---------- Detail view (menu + location) ----------
function showDetail(stall) {
  const open = isOpenNow(stall);
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${stall.lat},${stall.lng}`;

  // A marker in map-only mode must reveal the detail panel before rendering it.
  if ($results.classList.contains("map-only")) {
    setResultsLayout("split");
    map.invalidateSize();
  }

  $detailView.innerHTML = `
    <button class="back" type="button">← Back to all stalls</button>
    <div class="hero" style="background:${stall.color}22">${stall.emoji}</div>
    <h2>${stall.name}</h2>
    <div class="meta">${stall.category}</div>
    <div class="row">
      <span class="status ${open ? "is-open" : "is-closed"}">${open ? "Open now" : "Closed"}</span>
      <span>${stall.open === 0 && stall.close === 24 ? "Open 24 hours" : `${formatHour(stall.open)} – ${formatHour(stall.close)}`}</span>
    </div>
    <p class="meta">📍 ${stall.area}</p>
    <div class="actions">
      <a class="btn" href="${directions}" target="_blank" rel="noopener">Get directions</a>
    </div>
    <h3 class="menu-title">Menu</h3>
    <ul class="menu">
      ${stall.menu
        .map(
          (m, index) => `
        <li>
          <div>
            <div class="dish">${escapeHTML(m.name)}</div>
            ${m.desc ? `<div class="desc">${escapeHTML(m.desc)}</div>` : ""}
          </div>
          <div class="menu-buy">
            <div class="price">${peso(m.price)}</div>
            <div class="menu-quantity-controls" aria-label="Quantity for ${escapeHTML(m.name)}">
              <button class="menu-quantity-button menu-quantity-decrease" type="button" data-item="${index}" aria-label="Decrease ${escapeHTML(m.name)} quantity" disabled>−</button>
              <span class="menu-quantity" data-quantity-for="${index}" aria-live="polite">0</span>
              <button class="menu-quantity-button menu-quantity-increase add-to-cart" type="button" data-item="${index}" aria-label="Increase ${escapeHTML(m.name)} quantity"${open ? "" : " disabled"}>+</button>
            </div>
          </div>
        </li>`
        )
        .join("")}
    </ul>`;

  $detailView.querySelector(".back").addEventListener("click", showList);
  $detailView.querySelectorAll(".add-to-cart").forEach((button) => {
    button.addEventListener("click", () => addToCart(stall, stall.menu[Number(button.dataset.item)]));
  });
  $detailView.querySelectorAll(".menu-quantity-decrease").forEach((button) => {
    button.addEventListener("click", () => {
      const item = stall.menu[Number(button.dataset.item)];
      const current = cart.get(`${stall.id}:${item.name}`)?.quantity || 0;
      setCartItemQuantity(stall, item, current - 1);
    });
  });

  currentDetailStall = stall;
  $listView.hidden = true;
  $detailView.hidden = false;
  updateMenuQuantities();
  document.getElementById("panel").scrollTop = 0;
  if (window.matchMedia("(max-width: 800px)").matches) {
    document.getElementById("panel").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // zoom the map to this stall
  map.flyTo([stall.lat, stall.lng], 18, { duration: 0.8 });
}

function showList() {
  currentDetailStall = null;
  $detailView.hidden = true;
  $listView.hidden = false;
  renderList();
}

// ---------- Search ----------
$search.addEventListener("input", (e) => {
  query = e.target.value;
  if (!$detailView.hidden) {
    $detailView.hidden = true;
    $listView.hidden = false;
  }
  currentResultsPage = 1;
  renderList();
});

$search.addEventListener("change", () => {
  const term = $search.value.trim();
  if (!term) return;
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || "[]");
    const searches = (Array.isArray(saved) ? saved : [])
      .filter((value) => typeof value === "string")
      .filter((value) => value.toLowerCase() !== term.toLowerCase());
    searches.unshift(term);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(searches.slice(0, 5)));
  } catch (_) {}
  renderRecentSearches();
});

// ---------- Home page <-> results page ----------
const SUGGESTIONS = ["Isaw", "Milk tea", "Silog", "Turon", "Lugaw", "Inihaw"];

function makeHomeChip(label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "home-chip";
  btn.textContent = label;
  btn.addEventListener("click", onClick);
  return btn;
}

function renderHome() {
  $suggest.innerHTML = "";
  SUGGESTIONS.forEach((word) =>
    $suggest.appendChild(makeHomeChip(word, () => showResults({ q: word })))
  );

  $homeStalls.innerHTML = "";
  STALLS.forEach((stall) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "stall-circle";
    button.innerHTML = `<span class="stall-emoji" style="--stall-color:${stall.color}" aria-hidden="true">${stall.emoji}</span><span class="stall-name"></span>`;
    button.querySelector(".stall-name").textContent = stall.name;
    button.addEventListener("click", () => showResults({ q: stall.name }));
    $homeStalls.appendChild(button);
  });

  const adGrid = document.getElementById("home-ad-grid");
  adGrid.replaceChildren();
  ["featured", "deal"].forEach((variant, index) => {
    adGrid.appendChild(createSponsoredAd(STALLS[index], variant));
  });

  const promo = document.getElementById("home-promo-placement");
  promo.replaceChildren(createSponsoredAd(STALLS[7], "banner"));

  const cartAds = document.getElementById("cart-ad-grid");
  cartAds.replaceChildren(
    createSponsoredAd(STALLS[1], "featured"),
    createSponsoredAd(STALLS[4], "deal"),
    createSponsoredAd(STALLS[6], "compact"),
  );

  const searchAds = document.getElementById("search-ad-grid");
  searchAds.replaceChildren(
    createSponsoredAd(STALLS[2], "featured", "list"),
    createSponsoredAd(STALLS[4], "deal", "list"),
  );
}

function renderRecentSearches() {
  const container = document.getElementById("recent-searches");
  const resultsPage = document.getElementById("results");
  container.replaceChildren();
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || "[]");
    const searches = (Array.isArray(saved) ? saved : [])
      .filter((value) => typeof value === "string" && value.trim())
      .slice(0, 5);
    if (!searches.length) {
      container.hidden = true;
      resultsPage.classList.remove("has-recent-searches");
      return;
    }
    const label = document.createElement("strong");
    label.textContent = "Recent searches";
    container.appendChild(label);
    searches.forEach((term) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = term;
      button.addEventListener("click", () => showResults({ q: term }));
      container.appendChild(button);
    });
    container.hidden = false;
    resultsPage.classList.add("has-recent-searches");
  } catch (_) {
    container.hidden = true;
    resultsPage.classList.remove("has-recent-searches");
  }
}

function setResultsLayout(layout) {
  $results.classList.toggle("map-only", layout === "map");
  $results.classList.toggle("list-only", layout === "list");
}

function showResults({ q = "", cat = "All", layout = "split" } = {}) {
  query = q;
  activeCategory = cat;
  currentResultsPage = 1;
  $search.value = q;
  setResultsLayout(layout);

  if (q.trim()) {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || "[]");
      const searches = (Array.isArray(saved) ? saved : [])
        .filter((value) => typeof value === "string")
        .filter((value) => value.toLowerCase() !== q.trim().toLowerCase());
      searches.unshift(q.trim());
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(searches.slice(0, 5)));
    } catch (_) {}
  }

  $home.hidden = true;
  $auth.hidden = true;
  $results.hidden = false;
  $profilePage.hidden = true;
  $cartPage.hidden = true;
  $detailView.hidden = true;
  $listView.hidden = false;

  if (layout !== "list") map.invalidateSize();
  renderChips();
  renderList();
  renderRecentSearches();
  updateCustomerChrome("search");
  window.scrollTo(0, 0);
}

function showHome() {
  $results.hidden = true;
  $auth.hidden = true;
  $profilePage.hidden = true;
  $cartPage.hidden = true;
  $home.hidden = false;
  $cartToggle.setAttribute("aria-expanded", "false");
  $craveInput.value = "";
  updateCustomerChrome("home");
  $craveInput.focus();
}

$craveForm.addEventListener("submit", (e) => {
  e.preventDefault();
  showResults({ q: $craveInput.value, layout: "list" });
});
$search.addEventListener("focus", () => {
  if ($results.hidden) return;
  setResultsLayout("list");
  setActiveNav("search");
});
document.getElementById("see-all").addEventListener("click", () => showResults());
document.getElementById("brand").addEventListener("click", showHome);

// ---------- Demo cart ----------
const $cartToggle = document.getElementById("cart-toggle");
const $cartDock = document.getElementById("cart-dock");
const $cartPage = document.getElementById("cart-page");
const $cartItems = document.getElementById("cart-items");
const $cartEmpty = document.getElementById("cart-empty");
const $cartCount = document.getElementById("cart-count");
const $cartTotal = document.getElementById("cart-total");
const $cartCheckout = document.getElementById("cart-checkout");
const $cartMessage = document.getElementById("cart-message");
const $cartContent = document.getElementById("cart-content");
const $checkoutFlow = document.getElementById("checkout-flow");
const $pickupStep = document.getElementById("pickup-step");
const $reviewStep = document.getElementById("review-step");
const $orderComplete = document.getElementById("order-complete");
const $pickupTime = document.getElementById("pickup-time");
const $pickupTimeLabel = document.getElementById("pickup-time-label");
const $vendorQr = document.getElementById("vendor-qr");
const $placeOrder = document.getElementById("place-order");
let selectedPayment = "";
let activeCustomerOrderId = "";
let vendorAudioContext = null;
let vendorOrderSoundEnabled = false;

function addToCart(stall, item) {
  const key = `${stall.id}:${item.name}`;
  setCartItemQuantity(stall, item, (cart.get(key)?.quantity || 0) + 1);
}

function setCartItemQuantity(stall, item, quantity) {
  const key = `${stall.id}:${item.name}`;
  const existing = cart.get(key);
  if (quantity <= 0) {
    cart.delete(key);
    $cartMessage.textContent = `${item.name} removed from your cart.`;
    $cartContent.hidden = false;
    $checkoutFlow.hidden = true;
    renderCart();
    return;
  }
  if (!Number.isInteger(quantity)) {
    $cartMessage.textContent = "Enter a whole number quantity of at least 1.";
    renderCart();
    return;
  }
  if (quantity > (existing?.quantity || 0) && !isOpenNow(stall)) {
    $cartMessage.textContent = `${stall.name} is closed right now and cannot accept orders.`;
    showCartPage();
    renderCart();
    return;
  }
  const currentStallId = cart.size ? Number([...cart.keys()][0].split(":")[0]) : null;
  if (quantity > 0 && currentStallId !== null && currentStallId !== stall.id) {
    $cartMessage.textContent = "Checkout is one stall at a time. Remove the current stall's items before adding from another stall.";
    showCartPage();
    return;
  }
  cart.set(key, {
    key,
    stallName: stall.name,
    name: item.name,
    price: item.price,
    quantity,
  });
  $cartMessage.textContent = `${item.name} quantity updated to ${quantity}.`;
  $cartContent.hidden = false;
  $checkoutFlow.hidden = true;
  renderCart();
}

function updateMenuQuantities() {
  if (!currentDetailStall || $detailView.hidden) return;
  currentDetailStall.menu.forEach((item, index) => {
    const quantity = cart.get(`${currentDetailStall.id}:${item.name}`)?.quantity || 0;
    const quantityLabel = $detailView.querySelector(`[data-quantity-for="${index}"]`);
    const decrease = $detailView.querySelector(`.menu-quantity-decrease[data-item="${index}"]`);
    if (quantityLabel) quantityLabel.textContent = String(quantity);
    if (decrease) decrease.disabled = quantity === 0;
  });
}

function renderCart() {
  const items = [...cart.values()];
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  $cartCount.textContent = String(quantity);
  document.getElementById("nav-cart-count").textContent = String(quantity);
  $cartTotal.textContent = peso(total);
  $cartItems.innerHTML = "";
  $cartEmpty.hidden = items.length > 0;
  $cartCheckout.disabled = items.length === 0;
  items.forEach((item) => {
    const li = document.createElement("li");
    li.className = "cart-item";
    const detail = document.createElement("span");
    detail.className = "cart-item-detail";
    detail.textContent = `${item.name} · ${item.stallName}`;
    const price = document.createElement("strong");
    price.textContent = peso(item.price * item.quantity);
    const quantityControls = document.createElement("div");
    quantityControls.className = "cart-quantity-controls";
    const decrease = document.createElement("button");
    decrease.type = "button";
    decrease.className = "cart-quantity-button";
    decrease.textContent = "−";
    decrease.setAttribute("aria-label", `Decrease quantity of ${item.name}`);
    decrease.addEventListener("click", () => {
      const stall = STALLS.find((entry) => entry.id === Number(item.key.split(":")[0]));
      if (stall) setCartItemQuantity(stall, stall.menu.find((menuItem) => menuItem.name === item.name), item.quantity - 1);
    });
    const quantityInput = document.createElement("input");
    quantityInput.className = "cart-quantity-input";
    quantityInput.type = "number";
    quantityInput.min = "1";
    quantityInput.step = "1";
    quantityInput.value = String(item.quantity);
    quantityInput.setAttribute("aria-label", `Quantity of ${item.name}`);
    quantityInput.addEventListener("change", () => {
      const quantity = Number(quantityInput.value);
      if (!Number.isInteger(quantity) || quantity < 1) {
        $cartMessage.textContent = "Enter a whole number quantity of at least 1.";
        renderCart();
        return;
      }
      const stall = STALLS.find((entry) => entry.id === Number(item.key.split(":")[0]));
      if (stall) setCartItemQuantity(stall, stall.menu.find((menuItem) => menuItem.name === item.name), quantity);
    });
    const increase = document.createElement("button");
    increase.type = "button";
    increase.className = "cart-quantity-button";
    increase.textContent = "+";
    increase.setAttribute("aria-label", `Increase quantity of ${item.name}`);
    increase.addEventListener("click", () => {
      const stall = STALLS.find((entry) => entry.id === Number(item.key.split(":")[0]));
      if (stall) setCartItemQuantity(stall, stall.menu.find((menuItem) => menuItem.name === item.name), item.quantity + 1);
    });
    quantityControls.append(decrease, quantityInput, increase);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "cart-remove";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${item.name} from cart`);
    remove.addEventListener("click", () => {
      cart.delete(item.key);
      $cartMessage.textContent = `${item.name} removed from your cart.`;
      $cartContent.hidden = false;
      $checkoutFlow.hidden = true;
      renderCart();
    });
    li.append(detail, price, quantityControls, remove);
    $cartItems.appendChild(li);
  });
  updateMenuQuantities();
}

function setActiveNav(name) {
  $bottomNav.querySelectorAll("[data-nav]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.nav === name));
  });
}

function updateCustomerChrome(activeNav = "") {
  const user = currentUser();
  const customerPageVisible = !$home.hidden || !$results.hidden || !$profilePage.hidden || !$cartPage.hidden;
  const enabled = customerPageVisible && (!user || user.role === "customer");
  $bottomNav.hidden = !enabled;
  $cartDock.hidden = !enabled || !$cartPage.hidden;
  document.body.classList.toggle("has-bottom-nav", enabled);
  renderCustomerOrderChat();
  if (!enabled) {
    $cartToggle.setAttribute("aria-expanded", "false");
    return;
  }
  if (activeNav) setActiveNav(activeNav);
}

function showCartPage() {
  if ($cartPage.hidden) {
    cartPreviousPage = !$results.hidden ? "results" : !$profilePage.hidden ? "profile" : "home";
    cartPreviousLayout = $results.classList.contains("map-only")
      ? "map"
      : $results.classList.contains("list-only") ? "list" : "split";
    const activeButton = [...$bottomNav.querySelectorAll("[data-nav]")]
      .find((button) => button.getAttribute("aria-pressed") === "true");
    cartPreviousNav = activeButton ? activeButton.dataset.nav : "";
  }
  $home.hidden = true;
  $results.hidden = true;
  $auth.hidden = true;
  $profilePage.hidden = true;
  $cartPage.hidden = false;
  $cartToggle.setAttribute("aria-expanded", "true");
  updateCustomerChrome("cart");
  window.scrollTo(0, 0);
}

function closeCartPage() {
  $cartPage.hidden = true;
  $cartToggle.setAttribute("aria-expanded", "false");
  if (cartPreviousPage === "results") {
    $home.hidden = true;
    $auth.hidden = true;
    $profilePage.hidden = true;
    $results.hidden = false;
    setResultsLayout(cartPreviousLayout);
    if (cartPreviousLayout !== "list") map.invalidateSize();
    updateCustomerChrome();
    setActiveNav(cartPreviousNav);
    window.scrollTo(0, 0);
  } else if (cartPreviousPage === "profile") {
    showProfile();
  } else {
    showHome();
  }
}

function showProfile() {
  const user = currentUser();
  if (!user || user.role !== "customer") {
    showAuth("login");
    viewBeforeAuth = "profile";
    return;
  }
  $home.hidden = true;
  $results.hidden = true;
  $auth.hidden = true;
  $cartPage.hidden = true;
  $profilePage.hidden = false;
  renderProfile();
  updateCustomerChrome("profile");
  window.scrollTo(0, 0);
}

$bottomNav.addEventListener("click", (event) => {
  const button = event.target.closest("[data-nav]");
  if (!button) return;
  switch (button.dataset.nav) {
    case "home":
      showHome();
      break;
    case "search":
      showResults({ layout: "list" });
      setActiveNav("search");
      $search.focus();
      break;
    case "map":
      showResults({ layout: "map" });
      setActiveNav("map");
      document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "start" });
      break;
    case "cart": {
      showCartPage();
      break;
    }
    case "profile":
      showProfile();
      break;
  }
});

$cartToggle.addEventListener("click", () => {
  showCartPage();
});
document.getElementById("cart-close").addEventListener("click", closeCartPage);
$cartCheckout.addEventListener("click", () => {
  const quantity = [...cart.values()].reduce((sum, item) => sum + item.quantity, 0);
  const estimate = 8 + Math.max(0, quantity - 1) * 3;
  document.getElementById("pickup-estimate").textContent = `Estimated pickup: about ${estimate} minutes · ${quantity} ${quantity === 1 ? "item" : "items"} in this order`;
  $cartMessage.textContent = "";
  $cartContent.hidden = true;
  $checkoutFlow.hidden = false;
  $pickupStep.hidden = false;
  $reviewStep.hidden = true;
  $orderComplete.hidden = true;
  document.getElementById("submit-payment").hidden = true;
  document.getElementById("checkout-step-label").textContent = "1 of 2 · Pickup";
  document.getElementById("checkout-back").hidden = true;
  selectedPayment = "";
  document.querySelectorAll('input[name="payment-method"]').forEach((radio) => { radio.checked = false; });
  $vendorQr.hidden = true;
  $placeOrder.disabled = true;
});

document.querySelectorAll('input[name="pickup-option"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    const later = radio.checked && radio.value === "later";
    $pickupTime.hidden = !later;
    $pickupTimeLabel.hidden = !later;
    $pickupTime.required = later;
    if (later) {
      const earliestPickup = new Date();
      earliestPickup.setMinutes(earliestPickup.getMinutes() + 1, 0, 0);
      $pickupTime.min = new Date(earliestPickup.getTime() - earliestPickup.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
    if (later && !$pickupTime.value) {
      const soon = new Date(Date.now() + 60 * 60 * 1000);
      soon.setMinutes(Math.ceil(soon.getMinutes() / 15) * 15, 0, 0);
      $pickupTime.value = new Date(soon.getTime() - soon.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
  });
});

function selectedPickupDescription() {
  const option = document.querySelector('input[name="pickup-option"]:checked').value;
  if (option === "now") return "As soon as the order is ready";
  if (!$pickupTime.value) return "";
  return new Date($pickupTime.value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

document.getElementById("review-order").addEventListener("click", () => {
  const pickupOption = document.querySelector('input[name="pickup-option"]:checked').value;
  if (pickupOption === "later" && (!$pickupTime.value || !$pickupTime.checkValidity())) {
    $pickupTime.reportValidity();
    return;
  }
  const pickupDescription = selectedPickupDescription();
  const items = [...cart.values()];
  const stall = STALLS.find((entry) => entry.id === Number(items[0].key.split(":")[0]));
  document.getElementById("review-vendor").textContent = `Pickup from ${stall.name}`;
  document.getElementById("review-pickup").textContent = `Pickup: ${pickupDescription}`;
  document.getElementById("review-total").textContent = peso(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const $reviewItems = document.getElementById("review-items");
  $reviewItems.innerHTML = "";
  items.forEach((item) => {
    const li = document.createElement("li");
    li.className = "cart-item";
    const label = document.createElement("span");
    label.textContent = `${item.quantity} × ${item.name}`;
    const price = document.createElement("strong");
    price.textContent = peso(item.price * item.quantity);
    li.append(label, price);
    $reviewItems.appendChild(li);
  });
  $pickupStep.hidden = true;
  $reviewStep.hidden = false;
  document.getElementById("checkout-step-label").textContent = "2 of 2 · Review & payment";
  document.getElementById("checkout-back").hidden = false;
  const preferredPayment = preferredPaymentForCurrentUser();
  if (preferredPayment) {
    const preferredRadio = document.querySelector(`input[name="payment-method"][value="${preferredPayment}"]`);
    if (preferredRadio) {
      preferredRadio.checked = true;
      preferredRadio.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
});

document.getElementById("checkout-back").addEventListener("click", () => {
  const submitPayment = document.getElementById("submit-payment");
  if (!submitPayment.hidden) {
    submitPayment.hidden = true;
    $orderComplete.hidden = false;
    document.getElementById("checkout-step-label").textContent = "Order submitted";
    document.getElementById("checkout-back").hidden = true;
    return;
  }
  $reviewStep.hidden = true;
  $pickupStep.hidden = false;
  document.getElementById("checkout-step-label").textContent = "1 of 2 · Pickup";
  selectedPayment = "";
  document.querySelectorAll('input[name="payment-method"]').forEach((radio) => { radio.checked = false; });
  $vendorQr.hidden = true;
  $placeOrder.disabled = true;
});

document.querySelectorAll('input[name="payment-method"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    if (!radio.checked) return;
    selectedPayment = radio.value;
    const item = cart.values().next().value;
    const stall = STALLS.find((entry) => entry.id === Number(item.key.split(":")[0]));
    const qrPath = stall.paymentQr && stall.paymentQr[selectedPayment];
    $vendorQr.innerHTML = "";
    const heading = document.createElement("strong");
    heading.textContent = `${selectedPayment === "gcash" ? "GCash" : "Maya"} · ${stall.name}`;
    $vendorQr.appendChild(heading);
    if (qrPath) {
      const image = document.createElement("img");
      image.src = qrPath;
      image.alt = `${selectedPayment === "gcash" ? "GCash" : "Maya"} QR code for ${stall.name}`;
      image.addEventListener("error", () => {
        image.remove();
        const error = document.createElement("p");
        error.textContent = "The vendor QR image could not be loaded. Contact the vendor for a verified payment QR.";
        $vendorQr.appendChild(error);
      }, { once: true });
      $vendorQr.appendChild(image);
    } else {
      const placeholder = document.createElement("p");
      placeholder.textContent = `This vendor's ${selectedPayment === "gcash" ? "GCash" : "Maya"} QR code has not been added yet. Ask the vendor for their verified QR before paying.`;
      $vendorQr.appendChild(placeholder);
    }
    $vendorQr.hidden = false;
    $placeOrder.disabled = false;
  });
});

$placeOrder.addEventListener("click", () => {
  if (!selectedPayment || !cart.size) return;
  const items = [...cart.values()];
  const stallId = Number(items[0].key.split(":")[0]);
  const stall = STALLS.find((entry) => entry.id === stallId);
  if (!stall || !isOpenNow(stall)) {
    $cartMessage.textContent = `${stall ? stall.name : "This shop"} is closed and cannot accept orders right now.`;
    return;
  }
  const orderTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  let submittedDisplayNumber = "";
  try {
    const savedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = savedOrders ? JSON.parse(savedOrders) : [];
    if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
    const customer = currentUser();
    const displayNumber = createOrderDisplayNumber(orders);
    orders.push({
      id: createOrderId(),
      displayNumber,
      stallId,
      customerEmail: customer?.email || "",
      customerName: customer?.name || "",
      createdAt: new Date().toISOString(),
      total: orderTotal,
      itemSummary: items.map((item) => `${item.quantity} × ${item.name}`).join(", "),
      payment: selectedPayment,
      pickupDescription: selectedPickupDescription(),
      paymentStatus: "unpaid",
      orderStatus: "awaiting-confirmation",
    });
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    activeCustomerOrderId = orders[orders.length - 1].id;
    submittedDisplayNumber = displayNumber;
  } catch (err) {
    $cartMessage.textContent = `This demo order could not be saved: ${err.message}`;
    return;
  }
  document.getElementById("order-complete-message").textContent =
    `Your order has been sent to ${stall.name}.`;
  document.getElementById("order-complete-number").textContent =
    submittedDisplayNumber || "ISKO-2026-001";
  $reviewStep.hidden = true;
  $orderComplete.hidden = false;
  document.getElementById("checkout-step-label").textContent = "Order submitted";
  document.getElementById("checkout-back").hidden = true;
  const cancelButton = document.getElementById("cancel-active-order");
  cancelButton.hidden = true;
  cancelButton.disabled = false;
  cancelButton.textContent = "Cancel order · 2:00";
  document.getElementById("order-success-payment").hidden = true;
  const proceedButton = document.getElementById("proceed-payment");
  proceedButton.hidden = false;
  proceedButton.textContent = "Proceed to Payment";
  renderCustomerOrderChat();
});

document.getElementById("proceed-payment").addEventListener("click", () => {
  const item = cart.values().next().value;
  const stall = item ? STALLS.find((entry) => entry.id === Number(item.key.split(":")[0])) : null;
  const methodLabel = selectedPayment === "gcash" ? "GCash" : "Maya";
  const total = [...cart.values()].reduce((sum, entry) => sum + entry.price * entry.quantity, 0);
  $orderComplete.hidden = true;
  const submitPayment = document.getElementById("submit-payment");
  submitPayment.hidden = false;
  document.getElementById("checkout-step-label").textContent = "Submit Payment";
  document.getElementById("payment-order-number").textContent =
    document.getElementById("order-complete-number").textContent;
  document.getElementById("payment-vendor").textContent = stall ? stall.name : "Vendor";
  document.getElementById("payment-total").textContent = peso(total);
  document.getElementById("payment-method").textContent = methodLabel;
  document.getElementById("payment-amount").value = peso(total);
  document.getElementById("payment-qr-name").textContent = `Vendor's ${methodLabel} QR Code`;
  document.getElementById("payment-qr-note").textContent = "QR code displayed here";
  const qrCard = document.getElementById("payment-qr-card");
  qrCard.querySelector("img")?.remove();
  qrCard.querySelector(".payment-qr-placeholder").hidden = false;
  const qrPath = stall?.paymentQr?.[selectedPayment];
  if (qrPath) {
    qrCard.querySelector(".payment-qr-placeholder").hidden = true;
    const image = document.createElement("img");
    image.src = qrPath;
    image.alt = `${methodLabel} QR code`;
    image.addEventListener("error", () => {
      image.remove();
      qrCard.querySelector(".payment-qr-placeholder").hidden = false;
      document.getElementById("payment-qr-note").textContent =
        "QR image could not be loaded";
    }, { once: true });
    qrCard.insertBefore(image, document.getElementById("payment-qr-name"));
  }
  document.getElementById("payment-reference").value = "";
  document.getElementById("submit-payment-details").disabled = true;
});

document.getElementById("payment-reference").addEventListener("input", (event) => {
  event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
  document.getElementById("submit-payment-details").disabled =
    !/^\d{6}$/.test(event.target.value);
});

document.getElementById("submit-payment-details").addEventListener("click", () => {
  const reference = document.getElementById("payment-reference").value;
  if (!/^\d{6}$/.test(reference)) return;
  try {
    const savedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = savedOrders ? JSON.parse(savedOrders) : [];
    if (Array.isArray(orders)) {
      const order = orders.find((entry) => entry.id === activeCustomerOrderId);
      if (order) {
        order.paymentReference = reference;
        order.paymentStatus = "pending-verification";
        order.paymentSubmittedAt = new Date().toISOString();
        localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
      }
    }
  } catch (err) {
    $cartMessage.textContent = `Could not save payment details: ${err.message}`;
  }
  cart.clear();
  renderCart();
  $checkoutFlow.hidden = true;
  $cartContent.hidden = false;
  document.getElementById("submit-payment").hidden = true;
  closeCartPage();
});

document.getElementById("chat-order-history").addEventListener("click", showProfile);
document.getElementById("cancel-active-order").addEventListener("click", () => {
  if (activeCustomerOrderId) cancelCustomerOrder(activeCustomerOrderId);
});

document.getElementById("chat-head").addEventListener("click", () => {
  const panel = document.getElementById("chat-panel");
  const willOpen = panel.hidden;
  panel.hidden = !willOpen;
  document.getElementById("chat-head").setAttribute("aria-expanded", String(willOpen));
});

document.getElementById("chat-panel-close").addEventListener("click", () => {
  document.getElementById("chat-panel").hidden = true;
  document.getElementById("chat-head").setAttribute("aria-expanded", "false");
});

// ---------- Accounts ----------
// DEMO ONLY: accounts are saved in this browser's localStorage, so they only exist on
// this computer. A real site needs a backend + database to store accounts safely
// (e.g. Firebase Auth, or Node/Express with hashed passwords on a server).
const USERS_KEY = "kainan_users";
const SESSION_KEY = "kainan_session";
const ORDERS_KEY = "kainan_demo_orders";
const VENDOR_MENUS_KEY = "kainan_vendor_menus";
const VENDOR_SHOP_STATUS_KEY = "kainan_vendor_shop_status";
const ORDER_CANCEL_WINDOW_MS = 2 * 60 * 1000;
const ADMIN_EMAIL = "admin@iskoqueue.local";
const ADMIN_PASSWORD = "AdminDemo2026!";
const DEMO_VENDOR_EMAIL = "demo.vendor@iskoqueue.local";
const DEMO_VENDOR_PASSWORD = "VendorDemo2026!";
const DEMO_CUSTOMER_EMAIL = "demo.customer@iskoqueue.local";
const DEMO_CUSTOMER_PASSWORD = "CustomerDemo2026!";
const DEMO_VENDOR_STALL_ID = 1;
const ORDER_STATUSES = [
  { id: "awaiting-confirmation", label: "Awaiting Confirmation" },
  { id: "preparing", label: "Preparing" },
  { id: "ready-for-pickup", label: "Ready for Pickup" },
  { id: "completed", label: "Completed" },
];
const ORIGINAL_STALL_MENUS = new Map(STALLS.map((stall) => [
  stall.id,
  stall.menu.map((item) => ({ ...item })),
]));
let vendorMenus = {};
let vendorShopStatus = {};
let vendorSettingsLoaded = false;

function readVendorSettingsObject(key) {
  const saved = localStorage.getItem(key);
  if (!saved) return {};
  const parsed = JSON.parse(saved);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Saved vendor settings are invalid.");
  }
  return parsed;
}

function loadVendorSettings() {
  const savedMenus = readVendorSettingsObject(VENDOR_MENUS_KEY);
  const savedStatuses = readVendorSettingsObject(VENDOR_SHOP_STATUS_KEY);
  const nextMenus = {};
  const nextStatuses = {};
  Object.entries(savedMenus).forEach(([stallId, menu]) => {
    if (!Array.isArray(menu) || !menu.length || menu.some((item) =>
      !item || typeof item.name !== "string" || !item.name.trim() ||
      typeof item.desc !== "string" || !Number.isFinite(item.price) || item.price < 0
    )) {
      throw new Error("Saved vendor menu is invalid.");
    }
    nextMenus[stallId] = menu.map((item) => ({
      name: item.name.trim(),
      desc: item.desc.trim(),
      price: item.price,
    }));
  });
  Object.entries(savedStatuses).forEach(([stallId, isOpen]) => {
    if (typeof isOpen !== "boolean") throw new Error("Saved shop status is invalid.");
    nextStatuses[stallId] = isOpen;
  });
  vendorMenus = nextMenus;
  vendorShopStatus = nextStatuses;
  STALLS.forEach((stall) => {
    stall.menu = (vendorMenus[stall.id] || ORIGINAL_STALL_MENUS.get(stall.id)).map((item) => ({ ...item }));
    stall.manualOpen = Object.prototype.hasOwnProperty.call(vendorShopStatus, stall.id)
      ? vendorShopStatus[stall.id]
      : undefined;
  });
  vendorSettingsLoaded = true;
}

function getUsers() {
  try { return JSON.parse(localStorage.getItem(USERS_KEY)) || {}; } catch { return {}; }
}
function saveUsers(users) { localStorage.setItem(USERS_KEY, JSON.stringify(users)); }

function currentUser() {
  try {
    let session = sessionStorage.getItem(SESSION_KEY);
    if (!session) {
      session = localStorage.getItem(SESSION_KEY);
      if (session) {
        sessionStorage.setItem(SESSION_KEY, session);
        localStorage.removeItem(SESSION_KEY);
      }
    }
    return session ? JSON.parse(session) : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

function preferredPaymentForCurrentUser() {
  const user = currentUser();
  const savedUser = user && getUsers()[user.email];
  if (!savedUser || !["gcash", "maya"].includes(savedUser.preferredPayment)) return "";
  return savedUser.preferredPayment;
}

function renderProfile() {
  const user = currentUser();
  if (!user || user.role !== "customer") return;
  document.getElementById("profile-name").textContent = user.name || "Customer";
  document.getElementById("profile-email").textContent = user.email || "";

  const preferredPayment = preferredPaymentForCurrentUser();
  const paymentList = document.getElementById("profile-payment-methods");
  paymentList.replaceChildren();
  [
    { id: "gcash", label: "GCash" },
    { id: "maya", label: "Maya" },
  ].forEach((method) => {
    const row = document.createElement("div");
    row.className = "profile-payment-row";
    const description = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = method.label;
    const status = document.createElement("span");
    status.className = "profile-payment-status";
    status.textContent = preferredPayment === method.id
      ? "Preferred · not connected"
      : "Not connected";
    description.append(name, status);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "profile-payment-button";
    button.textContent = preferredPayment === method.id ? "Preferred" : "Set preferred";
    button.disabled = preferredPayment === method.id;
    button.addEventListener("click", () => {
      const users = getUsers();
      const savedUser = users[user.email];
      if (!savedUser || savedUser.role !== "customer") {
        document.getElementById("profile-payment-feedback").textContent =
          "Could not save your preference. Please log in again.";
        return;
      }
      savedUser.preferredPayment = method.id;
      try {
        saveUsers(users);
        document.getElementById("profile-payment-feedback").textContent =
          `${method.label} saved as your preferred checkout method. No e-wallet was connected.`;
        renderProfile();
      } catch (err) {
        document.getElementById("profile-payment-feedback").textContent =
          `Could not save your preference: ${err.message}`;
      }
    });
    row.append(description, button);
    paymentList.appendChild(row);
  });

  const orderList = document.getElementById("profile-orders");
  orderList.replaceChildren();
  const orderStatus = document.createElement("p");
  orderStatus.className = "profile-note";
  try {
    const storedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = storedOrders ? JSON.parse(storedOrders) : [];
    if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
    const customerOrders = orders
      .filter((order) => order && order.customerEmail === user.email)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    if (!customerOrders.length) {
      orderStatus.textContent = "No orders linked to this account yet. New orders will appear here.";
      orderList.appendChild(orderStatus);
      return;
    }
    customerOrders.forEach((order) => {
      const card = document.createElement("article");
      card.className = "profile-order";
      const stall = STALLS.find((entry) => entry.id === Number(order.stallId));
      const heading = document.createElement("h3");
      heading.textContent = stall ? stall.name : "Food stall";
      const details = document.createElement("p");
      details.textContent = String(order.itemSummary || "Items unavailable");
      const date = new Date(order.createdAt);
      const meta = document.createElement("p");
      const dateLabel = !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Date unavailable";
      const payment = order.payment === "gcash" ? "GCash" : order.payment === "maya" ? "Maya" : "Unspecified";
      meta.textContent = `${dateLabel} · ${peso(Number(order.total) || 0)} · ${payment}`;
      const pickup = document.createElement("p");
      pickup.textContent = `Pickup: ${String(order.pickupDescription || "Schedule unavailable")}`;
      const tracking = document.createElement("p");
      tracking.className = "profile-order-status";
      tracking.textContent = orderTrackingText(order);
      card.append(heading, details, meta, pickup, tracking);
      if (order.orderStatus === "awaiting-confirmation") {
        const cancelButton = document.createElement("button");
        cancelButton.type = "button";
        cancelButton.className = "profile-order-cancel";
        cancelButton.dataset.cancelOrderId = order.id;
        const cancellable = canCancelOrder(order);
        cancelButton.disabled = !cancellable;
        cancelButton.textContent = cancellable
          ? `Cancel order · ${formatCancelRemaining(order)}`
          : "Cancellation window closed";
        cancelButton.addEventListener("click", () => cancelCustomerOrder(order.id));
        card.appendChild(cancelButton);
      }
      orderList.appendChild(card);
    });
  } catch (err) {
    orderStatus.textContent = `Order history could not be loaded: ${err.message}`;
    orderList.appendChild(orderStatus);
  }
}

async function hashPassword(password, salt) {
  if (!window.crypto || !crypto.subtle) {
    throw new Error("Open the site with Live Server (http://localhost) to use accounts.");
  }
  const data = new TextEncoder().encode(salt + password);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomSalt() {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

function createOrderId() {
  if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${randomSalt()}`;
}

function createOrderDisplayNumber(orders) {
  const year = new Date().getFullYear();
  let highest = 0;
  orders.forEach((order) => {
    if (!order || typeof order.displayNumber !== "string") return;
    const match = order.displayNumber.match(/^ISKO-(\d{4})-(\d+)$/);
    if (match && Number(match[1]) === year) highest = Math.max(highest, Number(match[2]));
  });
  return `ISKO-${year}-${String(highest + 1).padStart(3, "0")}`;
}

function canCancelOrder(order) {
  if (!order || order.orderStatus !== "awaiting-confirmation") return false;
  const createdAt = new Date(order.createdAt).getTime();
  return Number.isFinite(createdAt) && Date.now() - createdAt >= 0
    && Date.now() - createdAt < ORDER_CANCEL_WINDOW_MS;
}

function formatCancelRemaining(order) {
  const createdAt = new Date(order.createdAt).getTime();
  if (!Number.isFinite(createdAt)) return "Cancellation closed";
  const remainingMs = Math.max(0, ORDER_CANCEL_WINDOW_MS - (Date.now() - createdAt));
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function cancelCustomerOrder(orderId) {
  const user = currentUser();
  if (!user || user.role !== "customer") return false;
  try {
    const storedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = storedOrders ? JSON.parse(storedOrders) : [];
    if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
    const order = orders.find((entry) =>
      entry && entry.id === orderId && entry.customerEmail === user.email);
    if (!order) throw new Error("Order not found.");
    if (!canCancelOrder(order)) throw new Error("The 2-minute cancellation window has closed.");
    order.orderStatus = "cancelled";
    order.cancelledAt = new Date().toISOString();
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    renderCustomerOrderChat();
    if (!$profilePage.hidden) renderProfile();
    if (activeCustomerOrderId === orderId) {
      document.getElementById("cancel-active-order").hidden = true;
    }
    return true;
  } catch (err) {
    const error = document.getElementById("chat-order-error");
    error.hidden = false;
    error.textContent =
      `Could not cancel order: ${err.message}`;
    return false;
  }
}

function createQueueNumber(orders) {
  const existing = new Set(orders.map((order) => order && order.queueNumber).filter(Boolean));
  let number = 1;
  while (existing.has(`Q${String(number).padStart(4, "0")}`)) number += 1;
  return `Q${String(number).padStart(4, "0")}`;
}

function orderStatusLabel(order) {
  if (order && order.orderStatus === "cancelled") return "Cancelled";
  const status = order && order.orderStatus === "confirmed" ? "preparing" : order && order.orderStatus;
  return ORDER_STATUSES.find((entry) => entry.id === status)?.label || "Awaiting Confirmation";
}

function orderTrackingText(order) {
  const status = orderStatusLabel(order);
  if (order && order.queueNumber) return `Status: ${status} · Queue number: ${order.queueNumber}`;
  return status === "Awaiting Confirmation"
    ? `Status: ${status} · Waiting for the vendor to confirm your order.`
    : `Status: ${status}`;
}

function renderOrderChat(orders, activeOrderCount) {
  const chatHead = document.getElementById("chat-head");
  const badge = document.getElementById("chat-head-badge");
  const messages = document.getElementById("chat-messages");

  if (!orders.length) {
    chatHead.hidden = true;
    const panel = document.getElementById("chat-panel");
    panel.hidden = true;
    document.getElementById("chat-stall-name").textContent = "Your orders";
    document.getElementById("chat-stall-status").textContent = "No active orders";
    badge.hidden = true;
    badge.textContent = "0";
    messages.replaceChildren();
    document.getElementById("chat-order-error").hidden = true;
    chatHead.setAttribute("aria-expanded", "false");
    return;
  }

  chatHead.hidden = false;
  document.getElementById("chat-stall-name").textContent =
    activeOrderCount ? "Your orders" : "Order updates";
  document.getElementById("chat-stall-status").textContent = activeOrderCount
    ? `${activeOrderCount} active ${activeOrderCount === 1 ? "order" : "orders"}`
    : `${orders.length} previous ${orders.length === 1 ? "order" : "orders"}`;
  badge.hidden = activeOrderCount === 0;
  badge.textContent = activeOrderCount > 99 ? "99+" : String(activeOrderCount);
  chatHead.setAttribute(
    "aria-label",
    activeOrderCount
      ? `Open order chat, ${activeOrderCount} active ${activeOrderCount === 1 ? "order" : "orders"}`
      : `Open order chat, ${orders.length} previous order ${orders.length === 1 ? "status" : "statuses"}`
  );
  document.getElementById("chat-order-error").hidden = true;
  messages.replaceChildren();
  orders.forEach((order) => {
    const stall = STALLS.find((entry) => entry.id === Number(order.stallId));
    const card = document.createElement("article");
    const cancelled = order.orderStatus === "cancelled";
    card.className = `chat-order-card${cancelled ? " is-cancelled" : ""}`;

    const heading = document.createElement("div");
    heading.className = "chat-order-card-header";
    const stallName = document.createElement("strong");
    stallName.textContent = stall ? stall.name : "Food stall";
    const statusLabel = document.createElement("span");
    statusLabel.className = `chat-order-card-status${cancelled ? " is-cancelled" : ""}`;
    statusLabel.textContent = orderStatusLabel(order);
    heading.append(stallName, statusLabel);
    card.appendChild(heading);

    const items = document.createElement("p");
    items.className = "chat-order-card-items";
    items.textContent = `Items · ${String(order.itemSummary || "Order items")}`;
    card.appendChild(items);

    const status = document.createElement("p");
    status.className = `chat-order-card-tracking${cancelled ? " is-cancelled" : ""}`;
    status.textContent = order.queueNumber
      ? `Status: ${orderStatusLabel(order)}`
      : orderTrackingText(order);
    card.appendChild(status);

    if (order.queueNumber) {
      const queue = document.createElement("p");
      queue.className = "chat-order-card-queue";
      queue.textContent = `Queue number · ${order.queueNumber}`;
      card.appendChild(queue);
    }

    const updated = new Date(order.statusUpdatedAt || order.confirmedAt || order.createdAt);
    if (!Number.isNaN(updated.getTime())) {
      const time = document.createElement("small");
      time.className = "chat-order-card-time";
      time.textContent = `Updated ${updated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
      card.appendChild(time);
    }

    if (order.orderStatus === "awaiting-confirmation") {
      const cancelButton = document.createElement("button");
      cancelButton.type = "button";
      cancelButton.className = "chat-order-cancel";
      cancelButton.dataset.cancelOrderId = order.id;
      const cancellable = canCancelOrder(order);
      cancelButton.disabled = !cancellable;
      cancelButton.textContent = cancellable
        ? `Cancel order · ${formatCancelRemaining(order)}`
        : "Cancellation window closed";
      cancelButton.addEventListener("click", () => cancelCustomerOrder(order.id));
      card.appendChild(cancelButton);
    }

    messages.appendChild(card);
  });
}

function renderCustomerOrderChat() {
  const user = currentUser();
  const customerPageVisible = !$home.hidden || !$results.hidden || !$profilePage.hidden || !$cartPage.hidden;
  if (!user || user.role !== "customer" || !customerPageVisible) {
    document.getElementById("chat-head").hidden = true;
    document.getElementById("chat-panel").hidden = true;
    document.getElementById("chat-head").setAttribute("aria-expanded", "false");
    return;
  }

  try {
    const storedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = storedOrders ? JSON.parse(storedOrders) : [];
    if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
    const allCustomerOrders = orders
      .filter((entry) => entry && entry.customerEmail === user.email)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    if (!allCustomerOrders.length) {
      renderOrderChat([], 0);
      return;
    }

    const chatOrders = allCustomerOrders.filter((order) => order.orderStatus !== "completed");
    const activeOrders = chatOrders.filter((order) =>
      order.orderStatus !== "completed" && order.orderStatus !== "cancelled");
    renderOrderChat(chatOrders, activeOrders.length);
  } catch (err) {
    document.getElementById("chat-head").hidden = false;
    document.getElementById("chat-stall-name").textContent = "Order updates";
    document.getElementById("chat-stall-status").textContent = "Unavailable";
    document.getElementById("chat-head-badge").hidden = true;
    document.getElementById("chat-messages").replaceChildren();
    const error = document.getElementById("chat-order-error");
    error.hidden = false;
    error.textContent =
      `Could not load your order: ${err.message}`;
  }
}

async function ensureDemoCustomerData() {
  const users = getUsers();
  const demoCustomer = users[DEMO_CUSTOMER_EMAIL];
  if (demoCustomer && demoCustomer.demoAccount === true) return;
  if (demoCustomer) throw new Error("The demo customer email is already in use.");

  const salt = randomSalt();
  users[DEMO_CUSTOMER_EMAIL] = {
    name: "Demo Customer",
    role: "customer",
    demoAccount: true,
    salt,
    hash: await hashPassword(DEMO_CUSTOMER_PASSWORD, salt),
    createdAt: new Date().toISOString(),
  };
  saveUsers(users);
}

async function ensureDemoVendorData() {
  const users = getUsers();
  const demoVendor = users[DEMO_VENDOR_EMAIL];
  if (!demoVendor || demoVendor.demoAccount !== true) {
    const salt = randomSalt();
    users[DEMO_VENDOR_EMAIL] = {
      name: "Demo Vendor",
      role: "vendor",
      stallId: DEMO_VENDOR_STALL_ID,
      demoAccount: true,
      salt,
      hash: await hashPassword(DEMO_VENDOR_PASSWORD, salt),
      createdAt: new Date().toISOString(),
    };
    saveUsers(users);
  }

  const storedOrders = localStorage.getItem(ORDERS_KEY);
  const orders = storedOrders ? JSON.parse(storedOrders) : [];
  if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
  let ordersChanged = false;
  orders.forEach((order) => {
    if (!order || typeof order !== "object") return;
    if (!order.id) {
      order.id = createOrderId();
      ordersChanged = true;
    }
    if (!order.orderStatus) {
      order.orderStatus = order.demoSample === true ? "completed" : "awaiting-confirmation";
      ordersChanged = true;
    }
    if (order.orderStatus === "confirmed") {
      order.orderStatus = order.demoSample === true ? "completed" : "preparing";
      ordersChanged = true;
    }
    if (order.orderStatus !== "awaiting-confirmation" && !order.queueNumber && order.demoSample !== true) {
      order.queueNumber = createQueueNumber(orders);
      ordersChanged = true;
    }
    if (order.demoSample === true && order.paymentStatus !== "demo-received") {
      order.paymentStatus = "demo-received";
      ordersChanged = true;
    }
  });
  if (orders.some((order) => order && order.demoSample === true)) {
    if (ordersChanged) localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    return;
  }

  const now = Date.now();
  const sampleOrders = [
    { daysAgo: 0, total: 140, itemSummary: "2 × Isaw (5 sticks), 1 × Kwek-kwek (6 pcs)", payment: "gcash" },
    { daysAgo: 1, total: 95, itemSummary: "1 × Isaw (5 sticks), 2 × Fishball cup", payment: "maya" },
    { daysAgo: 2, total: 190, itemSummary: "2 × Isaw (5 sticks), 2 × Kwek-kwek (6 pcs)", payment: "gcash" },
  ];
  sampleOrders.forEach((order) => {
    orders.push({
      id: createOrderId(),
      stallId: DEMO_VENDOR_STALL_ID,
      createdAt: new Date(now - order.daysAgo * 24 * 60 * 60 * 1000).toISOString(),
      total: order.total,
      itemSummary: order.itemSummary,
      payment: order.payment,
      paymentStatus: "demo-received",
      orderStatus: "completed",
      demoSample: true,
    });
  });
  localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
}

// "Log in" button, or "Hi, Name" + "Log out" (top right of home and results pages)
function renderAccount() {
  const user = currentUser();
  ["account-home", "account-results"].forEach((id) => {
    const box = document.getElementById(id);
    box.innerHTML = "";
    if (user) {
      const who = document.createElement("span");
      who.className = "who";
      who.textContent = "Hi, " + user.name.split(" ")[0]; // textContent keeps user input safe
      if (user.role === "admin") {
        const adminButton = document.createElement("button");
        adminButton.type = "button";
        adminButton.textContent = "Signups";
        adminButton.addEventListener("click", openAdminPanel);
        box.appendChild(adminButton);
      } else if (user.role === "vendor") {
        const vendorButton = document.createElement("button");
        vendorButton.type = "button";
        vendorButton.textContent = "Earnings";
        vendorButton.addEventListener("click", openVendorPanel);
        box.appendChild(vendorButton);
      }
      const out = document.createElement("button");
      out.type = "button";
      out.textContent = "Log out";
      out.addEventListener("click", () => {
        clearSession();
        if (user.role === "admin" || user.role === "vendor") {
          $adminPanel.hidden = true;
          $vendorPanel.hidden = true;
          $home.hidden = false;
        }
        renderAccount();
        showHome();
      });
      box.append(who, out);
    } else {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Log in";
      btn.addEventListener("click", () => showAuth("login"));
      box.appendChild(btn);
    }
  });
}

const $loginForm = document.getElementById("login-form");
const $resetPasswordForm = document.getElementById("reset-password-form");
const $signupForm = document.getElementById("signup-form");
const $adminLoginForm = document.getElementById("admin-login-form");
const $vendorAuth = document.getElementById("vendor-auth");
const $vendorLoginForm = document.getElementById("vendor-login-form");
const $vendorSignupForm = document.getElementById("vendor-signup-form");
const $authMsg = document.getElementById("auth-msg");
const $adminUserList = document.getElementById("admin-user-list");
const $adminUserCount = document.getElementById("admin-user-count");
const $adminEmpty = document.getElementById("admin-empty");
let viewBeforeAuth = "home";
let passwordResetReturnMode = "login";

function setAuthMode(mode) {
  const login = mode === "login";
  const signup = mode === "signup";
  const reset = mode === "forgot";
  $loginForm.hidden = !login;
  $resetPasswordForm.hidden = !reset;
  $signupForm.hidden = !signup;
  $adminLoginForm.hidden = mode !== "admin";
  $vendorAuth.hidden = mode !== "vendor";
  $vendorLoginForm.hidden = false;
  $vendorSignupForm.hidden = true;
  document.getElementById("tab-login").setAttribute("aria-pressed", String(login));
  document.getElementById("tab-signup").setAttribute("aria-pressed", String(signup));
  document.getElementById("tab-vendor").setAttribute("aria-pressed", String(mode === "vendor"));
  document.getElementById("tab-admin").setAttribute("aria-pressed", String(mode === "admin"));
  document.getElementById("auth-title").textContent = login ? "Log in" : signup ? "Create account" : reset ? "Reset password" : mode === "vendor" ? "Vendor access" : "Admin login";
  document.getElementById("auth-sub").textContent = login ? "Welcome back." : signup ? "Sign up to get started." : reset ? "Update a password for an account saved in this browser." : mode === "vendor" ? "Log in or create an account for your stall." : "Local demo admin access.";
  $authMsg.textContent = "";
  $authMsg.className = "form-msg";
}

function showAuth(mode = "login") {
  viewBeforeAuth = $results.hidden ? "home" : "results";
  $home.hidden = true;
  $results.hidden = true;
  $profilePage.hidden = true;
  $cartPage.hidden = true;
  $auth.hidden = false;
  setAuthMode(mode);
  updateCustomerChrome();
  const form = mode === "login" ? $loginForm : mode === "signup" ? $signupForm : mode === "forgot" ? $resetPasswordForm : mode === "admin" ? $adminLoginForm : $vendorLoginForm;
  form.querySelector("input").focus();
}

function leaveAuth() {
  $auth.hidden = true;
  if (viewBeforeAuth === "results") {
    $results.hidden = false;
    $profilePage.hidden = true;
    map.invalidateSize();
    updateCustomerChrome("search");
  } else if (viewBeforeAuth === "profile") {
    $home.hidden = true;
    $results.hidden = true;
    $profilePage.hidden = false;
    renderProfile();
    updateCustomerChrome("profile");
  } else {
    $results.hidden = true;
    $profilePage.hidden = true;
    $home.hidden = false;
    updateCustomerChrome("home");
  }
}

function authError(msg) {
  $authMsg.textContent = msg;
  $authMsg.className = "form-msg";
}

function showPasswordReset() {
  passwordResetReturnMode = $vendorAuth.hidden ? "login" : "vendor";
  setAuthMode("forgot");
  document.getElementById("reset-email").focus();
}

document.getElementById("show-reset-form").addEventListener("click", showPasswordReset);
document.getElementById("vendor-show-reset").addEventListener("click", showPasswordReset);
document.getElementById("reset-back-login").addEventListener("click", () => setAuthMode(passwordResetReturnMode));

function renderAdminUsers() {
  const users = Object.entries(getUsers())
    .filter(([, user]) => user && typeof user.name === "string")
    .sort(([, a], [, b]) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  $adminUserCount.textContent = String(users.length);
  $adminUserList.replaceChildren();
  $adminEmpty.hidden = users.length > 0;

  users.forEach(([email, user]) => {
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    const emailCell = document.createElement("td");
    const dateCell = document.createElement("td");
    nameCell.textContent = user.name;
    emailCell.textContent = email;
    const date = user.createdAt ? new Date(user.createdAt) : null;
    dateCell.textContent = date && !Number.isNaN(date.getTime())
      ? date.toLocaleString()
      : "Date unavailable";
    row.append(nameCell, emailCell, dateCell);
    $adminUserList.appendChild(row);
  });
}

function openAdminPanel() {
  renderAdminUsers();
  $home.hidden = true;
  $results.hidden = true;
  $auth.hidden = true;
  $profilePage.hidden = true;
  $cartPage.hidden = true;
  $adminPanel.hidden = false;
  updateCustomerChrome();
}

function renderVendorOrders(stallId) {
  const storedOrders = localStorage.getItem(ORDERS_KEY);
  const orders = storedOrders ? JSON.parse(storedOrders) : [];
  if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
  const vendorOrders = orders
    .filter((order) => order && Number(order.stallId) === Number(stallId) && Number.isFinite(Number(order.total)))
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const total = vendorOrders.reduce((sum, order) => sum + Number(order.total), 0);
  const receivedOrders = vendorOrders.filter((order) => order.paymentStatus === "demo-received");
  const vendorConfirmedOrders = vendorOrders.filter((order) => order.paymentStatus === "vendor-confirmed");
  const allReceivedOrders = [...receivedOrders, ...vendorConfirmedOrders];
  const receivedTotal = allReceivedOrders.reduce((sum, order) => sum + Number(order.total), 0);
  document.getElementById("vendor-sales-total").textContent = peso(total);
  document.getElementById("vendor-order-count").textContent =
    `${vendorOrders.length} submitted ${vendorOrders.length === 1 ? "order" : "orders"}`;
  document.getElementById("vendor-received-total").textContent = peso(receivedTotal);
  document.getElementById("vendor-received-count").textContent =
    `${allReceivedOrders.length} demo/vendor-confirmed ${allReceivedOrders.length === 1 ? "payment" : "payments"}`;
  const list = document.getElementById("vendor-order-list");
  const pendingList = document.getElementById("vendor-pending-list");
  const pendingOrders = vendorOrders.filter((order) =>
    order.orderStatus !== "completed" && order.orderStatus !== "cancelled" && order.demoSample !== true);
  const pendingCount = document.getElementById("vendor-pending-count");
  const users = getUsers();
  pendingCount.textContent = String(pendingOrders.length);
  document.getElementById("vendor-submitted-count").textContent = String(vendorOrders.length);
  document.getElementById("vendor-pending-empty").hidden = pendingOrders.length > 0;
  pendingList.replaceChildren();
  pendingOrders.forEach((order) => {
    const card = document.createElement("article");
    card.className = "vendor-order-card";

    const summary = document.createElement("div");
    const cardHead = document.createElement("div");
    cardHead.className = "vendor-order-card-head";
    const orderName = document.createElement("strong");
    orderName.textContent = order.displayNumber || `Order ${String(order.id).slice(0, 8).toUpperCase()}`;
    const statusBadge = document.createElement("span");
    statusBadge.className = "vendor-order-status";
    statusBadge.textContent = orderStatusLabel(order);
    cardHead.append(orderName, statusBadge);

    const date = new Date(order.createdAt);
    const meta = document.createElement("div");
    meta.className = "vendor-order-meta";
    [
      ["Received", !Number.isNaN(date.getTime()) ? date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Date unavailable"],
      ["Customer", getOrderCustomerName(order, users)],
      ["Total", peso(Number(order.total))],
      ["Pickup", order.pickupDescription || "As soon as ready"],
    ].forEach(([label, value]) => {
      const line = document.createElement("span");
      const name = document.createElement("span");
      const amount = document.createElement("strong");
      name.textContent = label;
      amount.textContent = value;
      line.append(name, amount);
      meta.appendChild(line);
    });
    summary.append(cardHead, meta);

    const items = document.createElement("div");
    items.className = "vendor-order-items";
    const itemsHeading = document.createElement("h3");
    itemsHeading.textContent = "Items";
    const itemsText = document.createElement("p");
    itemsText.textContent = String(order.itemSummary || "Items unavailable");
    const progress = document.createElement("div");
    progress.className = "vendor-order-progress";
    const progressIndex = order.orderStatus === "awaiting-confirmation" ? 0
      : order.orderStatus === "preparing" ? 1
        : order.orderStatus === "ready-for-pickup" ? 2 : 0;
    ["Confirmed", "Preparing", "Ready"].forEach((label, index) => {
      const segment = document.createElement("span");
      segment.className = index <= progressIndex ? "is-active" : "";
      segment.title = label;
      progress.appendChild(segment);
    });
    items.append(itemsHeading, itemsText, progress);

    const payment = document.createElement("div");
    payment.className = "vendor-payment-panel";
    const paymentHeading = document.createElement("h3");
    paymentHeading.textContent = "Payment";
    const paymentMethod = order.payment === "gcash" ? "GCash" : order.payment === "maya" ? "Maya" : "Unspecified";
    const paymentBadge = document.createElement("span");
    const paymentStatus = order.paymentStatus || "unpaid";
    paymentBadge.className = "vendor-order-status";
    if (paymentStatus === "vendor-confirmed" || paymentStatus === "demo-received") {
      paymentBadge.classList.add("is-paid");
      paymentBadge.textContent = `${paymentMethod} received`;
    } else if (paymentStatus === "pending-verification") {
      paymentBadge.classList.add("is-warning");
      paymentBadge.textContent = "Verify payment";
    } else if (paymentStatus === "rejected") {
      paymentBadge.classList.add("is-rejected");
      paymentBadge.textContent = "Payment rejected";
    } else {
      paymentBadge.textContent = `Awaiting ${paymentMethod}`;
    }
    const reference = document.createElement("div");
    reference.className = "vendor-payment-reference";
    const referenceLabel = document.createElement("span");
    referenceLabel.textContent = "Ref. last 6";
    const referenceValue = document.createElement("strong");
    referenceValue.textContent = order.paymentReference ? `••••${order.paymentReference}` : "Not submitted";
    reference.append(referenceLabel, referenceValue);
    const paymentActions = document.createElement("div");
    paymentActions.className = "vendor-payment-actions";
    if (paymentStatus === "pending-verification") {
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = "vendor-payment-accept";
      accept.textContent = "Confirm payment";
      accept.addEventListener("click", () => updateVendorPaymentStatus(order.id, stallId, "vendor-confirmed"));
      const reject = document.createElement("button");
      reject.type = "button";
      reject.className = "vendor-payment-reject";
      reject.textContent = "Reject";
      reject.addEventListener("click", () => updateVendorPaymentStatus(order.id, stallId, "rejected"));
      paymentActions.append(accept, reject);
    }
    payment.append(paymentHeading, paymentBadge, reference, paymentActions);

    const nextAction = {
      "awaiting-confirmation": "Confirm & start preparing",
      preparing: "Mark ready for pickup",
      "ready-for-pickup": "Mark completed",
    }[order.orderStatus] || "Update order";
    const action = document.createElement("button");
    action.type = "button";
    action.className = "vendor-order-action";
    action.textContent = nextAction;
    action.setAttribute("aria-label", `${nextAction} for ${peso(Number(order.total))}`);
    action.addEventListener("click", () => advanceVendorOrder(order.id, stallId));

    card.append(summary, items, payment, action);
    pendingList.appendChild(card);
  });
  list.replaceChildren();
  const submittedOrders = filterOrdersByDateRange(
    vendorOrders,
    vendorSubmittedDateFrom,
    vendorSubmittedDateTo,
  );
  const submittedEmpty = document.getElementById("vendor-orders-empty");
  submittedEmpty.hidden = submittedOrders.length > 0;
  submittedEmpty.textContent = vendorOrders.length && submittedOrders.length === 0
    ? "No submitted orders match this date range."
    : "No submitted demo orders for this stall yet.";
  document.getElementById("vendor-order-date-filter-message").textContent =
    vendorSubmittedDateFrom || vendorSubmittedDateTo
      ? `Showing ${submittedOrders.length} of ${vendorOrders.length} submitted orders.`
      : "";
  const submittedTotalPages = Math.max(1, Math.ceil(submittedOrders.length / RESULTS_PER_PAGE));
  vendorSubmittedPage = Math.min(vendorSubmittedPage, submittedTotalPages);
  const submittedStart = (vendorSubmittedPage - 1) * RESULTS_PER_PAGE;
  submittedOrders.slice(submittedStart, submittedStart + RESULTS_PER_PAGE).forEach((order) => {
    const row = document.createElement("tr");
    const dateCell = document.createElement("td");
    const customerCell = document.createElement("td");
    const itemsCell = document.createElement("td");
    const totalCell = document.createElement("td");
    const paymentCell = document.createElement("td");
    const statusCell = document.createElement("td");
    const date = new Date(order.createdAt);
    dateCell.textContent = !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Date unavailable";
    customerCell.textContent = getOrderCustomerName(order, users);
    itemsCell.textContent = String(order.itemSummary || "Items unavailable");
    totalCell.textContent = peso(Number(order.total));
    const paymentMethod = order.payment === "gcash" ? "GCash" : order.payment === "maya" ? "Maya" : "";
    paymentCell.textContent = order.paymentStatus === "demo-received"
      ? `Demo received · ${paymentMethod}`
      : order.paymentStatus === "vendor-confirmed"
        ? `Vendor confirmed · ${paymentMethod} (demo)`
        : `Unpaid${paymentMethod ? ` · ${paymentMethod}` : ""}`;
    statusCell.textContent = orderTrackingText(order);
    row.append(dateCell, customerCell, itemsCell, totalCell, paymentCell, statusCell);
    list.appendChild(row);
  });

  let pagination = document.getElementById("vendor-submitted-pagination");
  if (!pagination) {
    pagination = document.createElement("nav");
    pagination.id = "vendor-submitted-pagination";
    pagination.className = "results-pagination";
    pagination.setAttribute("aria-label", "Submitted order pages");
    document.querySelector("#vendor-orders-title").closest("section").appendChild(pagination);
  }
  pagination.replaceChildren();
  if (submittedTotalPages > 1) {
    for (let page = 1; page <= submittedTotalPages; page++) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(page);
      button.setAttribute("aria-current", String(page === vendorSubmittedPage));
      button.disabled = page === vendorSubmittedPage;
      button.addEventListener("click", () => {
        vendorSubmittedPage = page;
        renderVendorOrders(stallId);
      });
      pagination.appendChild(button);
    }
  }
}

function getOrderCustomerName(order, users) {
  if (typeof order.customerName === "string" && order.customerName.trim()) {
    return order.customerName.trim();
  }
  if (order.demoSample === true) return "Demo Customer";
  const customer = order.customerEmail && users[order.customerEmail];
  return customer && typeof customer.name === "string" && customer.name.trim()
    ? customer.name.trim()
    : "Name unavailable";
}

function filterOrdersByDateRange(orders, from, to) {
  if (!from && !to) return orders;
  const start = from ? new Date(`${from}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY;
  const end = to ? new Date(`${to}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;
  return orders.filter((order) => {
    const createdAt = new Date(order.createdAt).getTime();
    return Number.isFinite(createdAt) && createdAt >= start && createdAt <= end;
  });
}

function updateVendorPaymentStatus(orderId, stallId, paymentStatus) {
  try {
    const storedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = storedOrders ? JSON.parse(storedOrders) : [];
    if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
    const order = orders.find((entry) => entry && entry.id === orderId && Number(entry.stallId) === Number(stallId));
    if (!order) return;
    order.paymentStatus = paymentStatus;
    order.paymentStatusUpdatedAt = new Date().toISOString();
    if (paymentStatus === "vendor-confirmed") {
      order.confirmedAt = order.paymentStatusUpdatedAt;
      order.confirmedBy = currentUser()?.email || "";
    }
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    renderVendorOrders(stallId);
    document.getElementById("vendor-order-alert").textContent =
      paymentStatus === "vendor-confirmed"
        ? "Payment confirmed and recorded."
        : "Payment marked as rejected.";
  } catch (err) {
    document.getElementById("vendor-order-alert").textContent = `Could not update payment: ${err.message}`;
  }
}

function advanceVendorOrder(orderId, stallId) {
  try {
    const storedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = storedOrders ? JSON.parse(storedOrders) : [];
    if (!Array.isArray(orders)) throw new Error("Saved order data is invalid.");
    const order = orders.find((entry) => entry && entry.id === orderId && Number(entry.stallId) === Number(stallId));
    if (!order || order.orderStatus === "completed" || order.orderStatus === "cancelled" || order.demoSample === true) return;
    const statusIndex = ORDER_STATUSES.findIndex((entry) => entry.id === order.orderStatus);
    if (statusIndex < 0 || statusIndex >= ORDER_STATUSES.length - 1) {
      throw new Error("This order has an invalid status.");
    }
    const previousStatus = order.orderStatus;
    order.orderStatus = ORDER_STATUSES[statusIndex + 1].id;
    order.statusUpdatedAt = new Date().toISOString();
    if (previousStatus === "awaiting-confirmation") {
      order.queueNumber = order.queueNumber || createQueueNumber(orders);
      order.paymentStatus = "vendor-confirmed";
      order.confirmedAt = order.statusUpdatedAt;
      order.confirmedBy = currentUser()?.email || "";
    }
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    renderVendorOrders(stallId);
    document.getElementById("vendor-order-alert").textContent =
      `Order updated to ${orderStatusLabel(order)}${order.queueNumber ? ` · Queue number ${order.queueNumber}` : ""}.`;
  } catch (err) {
    document.getElementById("vendor-order-alert").textContent = `Could not confirm order: ${err.message}`;
  }
}

function playVendorOrderAlert() {
  if (!vendorOrderSoundEnabled || !vendorAudioContext) return;
  const now = vendorAudioContext.currentTime;
  [0, 0.22].forEach((offset) => {
    const oscillator = vendorAudioContext.createOscillator();
    const gain = vendorAudioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = offset === 0 ? 880 : 1100;
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
    oscillator.connect(gain);
    gain.connect(vendorAudioContext.destination);
    oscillator.start(now + offset);
    oscillator.stop(now + offset + 0.2);
  });
}

function handleOrdersUpdate(oldValue, newValue) {
  if (!newValue) return;
  const user = currentUser();
  try {
    const oldOrders = oldValue ? JSON.parse(oldValue) : [];
    const newOrders = JSON.parse(newValue);
    if (!Array.isArray(oldOrders) || !Array.isArray(newOrders)) return;
    if (user && user.role === "vendor" && !$vendorPanel.hidden) {
      const previousIds = new Set(oldOrders.filter(Boolean).map((order) => order.id));
      const newVendorOrders = newOrders.filter((order) =>
        order && Number(order.stallId) === Number(user.stallId) &&
        order.orderStatus === "awaiting-confirmation" && !previousIds.has(order.id));
      renderVendorOrders(user.stallId);
      if (newVendorOrders.length) {
        const pending = newOrders.filter((order) =>
          order && Number(order.stallId) === Number(user.stallId) &&
          order.orderStatus === "awaiting-confirmation");
        document.getElementById("vendor-order-alert").textContent =
          `New order received! ${pending.length} ${pending.length === 1 ? "order is" : "orders are"} waiting for confirmation.`;
        playVendorOrderAlert();
      }
    }
    if (activeCustomerOrderId) {
      const order = newOrders.find((entry) => entry && entry.id === activeCustomerOrderId);
      if (order) {
      }
    }
    renderCustomerOrderChat();
    if (user && user.role === "customer" && !$profilePage.hidden) renderProfile();
  } catch (err) {
    if (user && user.role === "vendor" && !$vendorPanel.hidden) {
      document.getElementById("vendor-order-alert").textContent = `Could not refresh orders: ${err.message}`;
    }
  }
}

let lastOrdersSnapshot = localStorage.getItem(ORDERS_KEY);

window.addEventListener("storage", (event) => {
  if (event.key !== ORDERS_KEY) return;
  lastOrdersSnapshot = event.newValue;
  handleOrdersUpdate(event.oldValue, event.newValue);
});

window.addEventListener("storage", (event) => {
  if (event.key !== VENDOR_MENUS_KEY && event.key !== VENDOR_SHOP_STATUS_KEY) return;
  try {
    loadVendorSettings();
    const user = currentUser();
    const stall = user && user.role === "vendor"
      ? STALLS.find((entry) => entry.id === Number(user.stallId))
      : null;
    if (stall && !$vendorPanel.hidden) renderVendorMenu(stall);
    if (!$results.hidden) {
      if ($detailView.hidden) renderList();
      else {
        const detailStall = STALLS.find((entry) => entry.name === $detailView.querySelector("h2")?.textContent);
        if (detailStall) showDetail(detailStall);
      }
    }
  } catch (err) {
    document.getElementById("vendor-menu-feedback").textContent = `Could not refresh vendor settings: ${err.message}`;
  }
});

function updateOrderCancellationTimers() {
  try {
    const storedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = storedOrders ? JSON.parse(storedOrders) : [];
    if (!Array.isArray(orders)) return;

    document.querySelectorAll("[data-cancel-order-id]").forEach((button) => {
      const order = orders.find((entry) => entry && entry.id === button.dataset.cancelOrderId);
      if (!order) return;
      const cancellable = canCancelOrder(order);
      button.disabled = !cancellable;
      button.textContent = cancellable
        ? `Cancel order · ${formatCancelRemaining(order)}`
        : "Cancellation window closed";
    });

    if (activeCustomerOrderId) {
      const activeOrder = orders.find((entry) => entry && entry.id === activeCustomerOrderId);
      if (activeOrder) {
        const button = document.getElementById("cancel-active-order");
        const cancellable = canCancelOrder(activeOrder);
        button.disabled = !cancellable;
        button.textContent = cancellable
          ? `Cancel order · ${formatCancelRemaining(activeOrder)}`
          : "Cancellation window closed";
      }
    }

  } catch (_) {
    // Cancellation timers are local UI updates and should not interrupt order polling.
  }
}

window.setInterval(updateOrderCancellationTimers, 1000);

window.setInterval(() => {
  try {
    const currentSnapshot = localStorage.getItem(ORDERS_KEY);
    if (currentSnapshot === lastOrdersSnapshot) return;
    const previousSnapshot = lastOrdersSnapshot;
    lastOrdersSnapshot = currentSnapshot;
    handleOrdersUpdate(previousSnapshot, currentSnapshot);
  } catch (err) {
    const user = currentUser();
    if (user && user.role === "vendor" && !$vendorPanel.hidden) {
      document.getElementById("vendor-order-alert").textContent = `Could not refresh orders: ${err.message}`;
    }
  }
}, 1200);

function addVendorMenuRow(item = { name: "", desc: "", price: "" }) {
  const container = document.getElementById("vendor-menu-items");
  const row = document.createElement("div");
  row.className = "vendor-menu-row";

  const fields = [
    { label: "Item name", name: "name", type: "text", value: item.name, required: true },
    { label: "Description", name: "desc", type: "text", value: item.desc },
    { label: "Price (₱)", name: "price", type: "number", value: item.price, required: true, min: "0", step: "0.01" },
  ];
  fields.forEach((field) => {
    const label = document.createElement("label");
    label.textContent = field.label;
    const input = document.createElement("input");
    input.type = field.type;
    input.name = field.name;
    input.value = String(field.value);
    input.required = Boolean(field.required);
    input.setAttribute("aria-label", field.label);
    if (field.min !== undefined) input.min = field.min;
    if (field.step !== undefined) input.step = field.step;
    label.appendChild(input);
    row.appendChild(label);
  });

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "vendor-menu-remove";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => {
    row.remove();
    const rows = [...container.querySelectorAll(".vendor-menu-row")];
    rows.forEach((menuRow) => {
      menuRow.querySelector(".vendor-menu-remove").disabled = rows.length === 1;
    });
  });
  row.appendChild(remove);
  container.appendChild(row);
  const rows = [...container.querySelectorAll(".vendor-menu-row")];
  rows.forEach((menuRow) => {
    menuRow.querySelector(".vendor-menu-remove").disabled = rows.length === 1;
  });
}

function renderVendorMenu(stall) {
  const statusText = document.getElementById("vendor-shop-status");
  const sidebarStatus = document.getElementById("vendor-sidebar-status");
  const toggleButton = document.getElementById("vendor-shop-toggle");
  const open = isOpenNow(stall);
  statusText.textContent = open ? "Your shop is open and can accept orders." : "Your shop is closed and cannot accept orders.";
  statusText.classList.toggle("is-closed", !open);
  sidebarStatus.textContent = open ? "Open" : "Closed";
  sidebarStatus.classList.toggle("is-closed", !open);
  toggleButton.textContent = open ? "Close shop" : "Open shop";
  toggleButton.setAttribute("aria-label", open ? "Close shop" : "Open shop");

  const container = document.getElementById("vendor-menu-items");
  container.replaceChildren();
  stall.menu.forEach((item) => addVendorMenuRow(item));
  document.getElementById("vendor-menu-feedback").textContent = "";
}

function saveVendorMenu(stall) {
  const rows = [...document.querySelectorAll("#vendor-menu-items .vendor-menu-row")];
  const menu = rows.map((row) => ({
    name: row.querySelector('[name="name"]').value.trim(),
    desc: row.querySelector('[name="desc"]').value.trim(),
    price: Number(row.querySelector('[name="price"]').value),
  }));
  if (!menu.length || menu.some((item) => !item.name || !Number.isFinite(item.price) || item.price < 0)) {
    throw new Error("Add at least one menu item with a valid name and price.");
  }
  const nextMenus = { ...readVendorSettingsObject(VENDOR_MENUS_KEY), [stall.id]: menu };
  localStorage.setItem(VENDOR_MENUS_KEY, JSON.stringify(nextMenus));
  vendorMenus = nextMenus;
  stall.menu = menu.map((item) => ({ ...item }));
  document.getElementById("vendor-menu-feedback").textContent = "Menu and prices saved.";
  if (!$results.hidden) {
    if ($detailView.hidden) renderList();
    else showDetail(stall);
  }
}

function setVendorShopStatus(stall, isOpen) {
  const nextStatuses = { ...readVendorSettingsObject(VENDOR_SHOP_STATUS_KEY), [stall.id]: isOpen };
  localStorage.setItem(VENDOR_SHOP_STATUS_KEY, JSON.stringify(nextStatuses));
  vendorShopStatus = nextStatuses;
  stall.manualOpen = isOpen;
  renderVendorMenu(stall);
  if (!$results.hidden) {
    if ($detailView.hidden) renderList();
    else showDetail(stall);
  }
}

function setVendorView(view) {
  const panels = [...$vendorPanel.querySelectorAll("[data-vendor-view-panel]")];
  if (!panels.some((panel) => panel.dataset.vendorViewPanel === view)) return;
  panels.forEach((panel) => {
    panel.hidden = panel.dataset.vendorViewPanel !== view;
  });
  $vendorPanel.querySelectorAll("[data-vendor-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.vendorView === view));
  });
}

function openVendorPanel() {
  const user = currentUser();
  const stall = user && user.role === "vendor"
    ? STALLS.find((entry) => entry.id === Number(user.stallId))
    : null;
  if (!stall) {
    clearSession();
    renderAccount();
    showAuth("vendor");
    authError("This vendor account is not linked to a valid stall. Please log in again or contact the site administrator.");
    return;
  }
  try {
    if (!vendorSettingsLoaded) loadVendorSettings();
    document.getElementById("vendor-stall-name").textContent = stall.name;
    renderVendorMenu(stall);
    renderVendorOrders(stall.id);
  } catch (err) {
    $home.hidden = true;
    $results.hidden = true;
    $cartPage.hidden = true;
    $adminPanel.hidden = true;
    $vendorPanel.hidden = true;
    $auth.hidden = false;
    setAuthMode("vendor");
    authError(`Could not load vendor orders: ${err.message}`);
    return;
  }
  $home.hidden = true;
  $results.hidden = true;
  $auth.hidden = true;
  $profilePage.hidden = true;
  $cartPage.hidden = true;
  $adminPanel.hidden = true;
  $vendorPanel.hidden = false;
  setVendorView("overview");
  updateCustomerChrome();
}

function enterSignedInUser(user, email) {
  saveSession({
    name: user.name,
    email,
    role: user.role || "customer",
    stallId: user.stallId,
  });
  renderAccount();
  if (user.role === "vendor") openVendorPanel();
  else leaveAuth();
}

$loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const email = document.getElementById("login-email").value.trim().toLowerCase();
    const password = document.getElementById("login-password").value;
    const user = getUsers()[email];
    const ok = user && (await hashPassword(password, user.salt)) === user.hash;
    if (!ok) return authError("Incorrect email or password.");

    if (user.role === "vendor") {
      if (!Number.isInteger(Number(user.stallId)) || !STALLS.some((stall) => stall.id === Number(user.stallId))) {
        return authError("This vendor account is not linked to a valid stall.");
      }
    }
    $loginForm.reset();
    enterSignedInUser(user, email);
  } catch (err) {
    authError(err.message);
  }
});

$resetPasswordForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const email = document.getElementById("reset-email").value.trim().toLowerCase();
    const password = document.getElementById("reset-password").value;
    const confirmation = document.getElementById("reset-password-confirm").value;
    if (password !== confirmation) return authError("The new passwords do not match.");
    const users = getUsers();
    const user = users[email];
    if (!user || !["customer", "vendor"].includes(user.role)) {
      return authError("No matching customer or vendor account was found in this browser.");
    }
    const salt = randomSalt();
    user.salt = salt;
    user.hash = await hashPassword(password, salt);
    saveUsers(users);
    $resetPasswordForm.reset();
    $authMsg.textContent = "Password updated for this browser's demo account. No reset email was sent.";
    $authMsg.className = "form-msg ok";
  } catch (err) {
    authError(`Could not reset password: ${err.message}`);
  }
});

$signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const name = document.getElementById("signup-name").value.trim();
    const email = document.getElementById("signup-email").value.trim().toLowerCase();
    const password = document.getElementById("signup-password").value;

    const users = getUsers();
    if ([ADMIN_EMAIL, DEMO_VENDOR_EMAIL, DEMO_CUSTOMER_EMAIL].includes(email)) {
      return authError("That email is reserved.");
    }
    if (users[email]) return authError("That email already has an account. Try logging in.");

    const salt = randomSalt();
    users[email] = { name, role: "customer", salt, hash: await hashPassword(password, salt), createdAt: new Date().toISOString() };
    saveUsers(users);

    $signupForm.reset();
    enterSignedInUser(users[email], email);
  } catch (err) {
    authError(err.message);
  }
});

$vendorLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const email = document.getElementById("vendor-login-email").value.trim().toLowerCase();
    const password = document.getElementById("vendor-login-password").value;
    const user = getUsers()[email];
    const ok = user && user.role === "vendor" && (await hashPassword(password, user.salt)) === user.hash;
    if (!ok) return authError("Incorrect vendor email or password.");
    if (!STALLS.some((stall) => stall.id === Number(user.stallId))) {
      return authError("This vendor account is not linked to a valid stall.");
    }
    $vendorLoginForm.reset();
    enterSignedInUser(user, email);
  } catch (err) {
    authError(err.message);
  }
});

$vendorSignupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const name = document.getElementById("vendor-signup-name").value.trim();
    const email = document.getElementById("vendor-signup-email").value.trim().toLowerCase();
    const password = document.getElementById("vendor-signup-password").value;
    const stallId = Number(document.getElementById("vendor-signup-stall").value);
    const users = getUsers();
    if ([ADMIN_EMAIL, DEMO_VENDOR_EMAIL, DEMO_CUSTOMER_EMAIL].includes(email)) {
      return authError("That email is reserved.");
    }
    if (users[email]) return authError("That email already has an account. Try logging in.");
    if (!STALLS.some((stall) => stall.id === stallId)) return authError("Choose a valid stall.");

    const salt = randomSalt();
    users[email] = {
      name,
      role: "vendor",
      stallId,
      salt,
      hash: await hashPassword(password, salt),
      createdAt: new Date().toISOString(),
    };
    saveUsers(users);
    $vendorSignupForm.reset();
    enterSignedInUser(users[email], email);
  } catch (err) {
    authError(err.message);
  }
});

$adminLoginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const email = document.getElementById("admin-email").value.trim().toLowerCase();
  const password = document.getElementById("admin-password").value;
  if (email !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
    return authError("Incorrect admin email or password.");
  }

  saveSession({ name: "Administrator", email, role: "admin" });
  $adminLoginForm.reset();
  renderAccount();
  openAdminPanel();
});

document.getElementById("admin-back").addEventListener("click", () => {
  $adminPanel.hidden = true;
  renderAccount();
  showHome();
});

document.getElementById("admin-logout").addEventListener("click", () => {
  clearSession();
  $adminPanel.hidden = true;
  renderAccount();
  showAuth("login");
});

document.getElementById("vendor-back").addEventListener("click", () => {
  $vendorPanel.hidden = true;
  showHome();
});

document.getElementById("vendor-logout").addEventListener("click", () => {
  clearSession();
  $vendorPanel.hidden = true;
  renderAccount();
  showAuth("vendor");
});

document.getElementById("vendor-sidebar-nav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-vendor-view]");
  if (button) setVendorView(button.dataset.vendorView);
});

document.getElementById("vendor-order-date-filter").addEventListener("submit", (event) => {
  event.preventDefault();
  const from = document.getElementById("vendor-order-date-from").value;
  const to = document.getElementById("vendor-order-date-to").value;
  const message = document.getElementById("vendor-order-date-filter-message");
  if (from && to && from > to) {
    message.textContent = "The start date must be on or before the end date.";
    return;
  }
  vendorSubmittedDateFrom = from;
  vendorSubmittedDateTo = to;
  vendorSubmittedPage = 1;
  const user = currentUser();
  if (user && user.role === "vendor") renderVendorOrders(Number(user.stallId));
});

document.getElementById("vendor-order-date-clear").addEventListener("click", () => {
  document.getElementById("vendor-order-date-filter").reset();
  vendorSubmittedDateFrom = "";
  vendorSubmittedDateTo = "";
  vendorSubmittedPage = 1;
  const user = currentUser();
  if (user && user.role === "vendor") renderVendorOrders(Number(user.stallId));
});

document.getElementById("profile-logout").addEventListener("click", () => {
  clearSession();
  renderAccount();
  showHome();
});

document.getElementById("vendor-sound-toggle").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("Order sounds are not supported in this browser.");
    if (!vendorAudioContext) vendorAudioContext = new AudioContextClass();
    if (vendorAudioContext.state === "suspended") await vendorAudioContext.resume();
    vendorOrderSoundEnabled = !vendorOrderSoundEnabled;
    button.setAttribute("aria-pressed", String(vendorOrderSoundEnabled));
    button.textContent = vendorOrderSoundEnabled ? "Order sound on" : "Enable order sound";
    document.getElementById("vendor-order-alert").textContent = vendorOrderSoundEnabled
      ? "Order sound enabled. Keep this vendor dashboard open for new-order alerts."
      : "Order sound disabled.";
    if (vendorOrderSoundEnabled) playVendorOrderAlert();
  } catch (err) {
    document.getElementById("vendor-order-alert").textContent = err.message;
  }
});

document.getElementById("vendor-download-orders").addEventListener("click", () => {
  const user = currentUser();
  if (!user || user.role !== "vendor") return;
  const stall = STALLS.find((entry) => entry.id === Number(user.stallId));
  if (!stall || !window.jspdf) {
    document.getElementById("vendor-order-alert").textContent =
      "Could not create the PDF. Check your internet connection and try again.";
    return;
  }
  try {
    const storedOrders = localStorage.getItem(ORDERS_KEY);
    const orders = storedOrders ? JSON.parse(storedOrders) : [];
    const stallOrders = (Array.isArray(orders) ? orders : [])
      .filter((order) => order && Number(order.stallId) === Number(stall.id))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const filteredStallOrders = filterOrdersByDateRange(
      stallOrders,
      vendorSubmittedDateFrom,
      vendorSubmittedDateTo,
    );
    const users = getUsers();
    const doc = new window.jspdf.jsPDF();
    doc.setFontSize(16);
    doc.text(`${stall.name} - Submitted orders`, 14, 18);
    doc.setFontSize(10);
    let y = 28;
    filteredStallOrders.forEach((order, index) => {
      if (y > 270) {
        doc.addPage();
        y = 18;
      }
      const date = new Date(order.createdAt);
      const dateLabel = !Number.isNaN(date.getTime()) ? date.toLocaleString() : "Date unavailable";
      doc.text(`${index + 1}. ${dateLabel}`, 14, y);
      doc.text(`Customer: ${getOrderCustomerName(order, users)}`, 14, y + 5);
      doc.text(`Items: ${String(order.itemSummary || "Unavailable")}`, 14, y + 10);
      doc.text(`Total: ${peso(Number(order.total) || 0)} | ${orderStatusLabel(order)}`, 14, y + 15);
      y += 23;
    });
    if (!filteredStallOrders.length) doc.text("No submitted orders in this date range.", 14, y);
    doc.save(`${stall.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-orders.pdf`);
  } catch (err) {
    document.getElementById("vendor-order-alert").textContent =
      `Could not create the PDF: ${err.message}`;
  }
});

document.getElementById("vendor-shop-toggle").addEventListener("click", () => {
  const user = currentUser();
  const stall = user && user.role === "vendor"
    ? STALLS.find((entry) => entry.id === Number(user.stallId))
    : null;
  if (!stall) return;
  try {
    setVendorShopStatus(stall, !isOpenNow(stall));
  } catch (err) {
    document.getElementById("vendor-shop-status").textContent = `Could not update shop status: ${err.message}`;
  }
});

document.getElementById("vendor-menu-add").addEventListener("click", () => addVendorMenuRow());

document.getElementById("vendor-menu-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const user = currentUser();
  const stall = user && user.role === "vendor"
    ? STALLS.find((entry) => entry.id === Number(user.stallId))
    : null;
  if (!stall) return;
  try {
    saveVendorMenu(stall);
  } catch (err) {
    document.getElementById("vendor-menu-feedback").textContent = `Could not save menu: ${err.message}`;
  }
});

document.getElementById("tab-login").addEventListener("click", () => setAuthMode("login"));
document.getElementById("tab-signup").addEventListener("click", () => setAuthMode("signup"));
document.getElementById("tab-vendor").addEventListener("click", () => setAuthMode("vendor"));
document.getElementById("tab-admin").addEventListener("click", () => setAuthMode("admin"));
document.getElementById("vendor-show-signup").addEventListener("click", () => {
  $vendorLoginForm.hidden = true;
  $vendorSignupForm.hidden = false;
  $vendorSignupForm.querySelector("input").focus();
  $authMsg.textContent = "";
});
document.getElementById("vendor-show-login").addEventListener("click", () => {
  $vendorSignupForm.hidden = true;
  $vendorLoginForm.hidden = false;
  $vendorLoginForm.querySelector("input").focus();
  $authMsg.textContent = "";
});

const $vendorStallSelect = document.getElementById("vendor-signup-stall");
STALLS.forEach((stall) => {
  const option = document.createElement("option");
  option.value = String(stall.id);
  option.textContent = stall.name;
  $vendorStallSelect.appendChild(option);
});

// ---------- Start ----------
async function startApp() {
  try {
    loadVendorSettings();
  } catch (err) {
    authError(`Vendor settings could not be loaded: ${err.message}`);
  }
  renderHome();
  renderAccount();
  renderCart();
  try {
    await ensureDemoCustomerData();
  } catch (err) {
    authError(`Demo customer data could not be initialized: ${err.message}`);
  }
  try {
    await ensureDemoVendorData();
  } catch (err) {
    authError(`Demo vendor data could not be initialized: ${err.message}`);
  }
  const startupUser = currentUser();
  if (startupUser && startupUser.role === "admin") {
    openAdminPanel();
  } else if (startupUser && startupUser.role === "vendor") {
    openVendorPanel();
  } else if (startupUser) {
    $home.hidden = false;
    updateCustomerChrome("home");
    $craveInput.focus();
  } else {
    $auth.hidden = false;
    updateCustomerChrome();
    setAuthMode("login");
    document.getElementById("login-email").focus();
  }
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

startApp();
