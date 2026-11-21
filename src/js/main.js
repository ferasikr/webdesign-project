
import { Store } from "./core/store.js";
import { api } from "./api/http.js";
import { endpoints } from "./api/endpoints.js";

const toggle = document.querySelector('.header__toggle');
const nav = document.getElementById('main-nav');

if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('header__nav--open');
    toggle.setAttribute('aria-expanded', String(isOpen));
  });
}

// Save / unsave a job: toggles the filled bookmark
document.addEventListener('click', (event) => {
  const button = event.target.closest('.job-card__save');
  if (!button) return;
  const isSaved = button.getAttribute('aria-pressed') === 'true';
  button.setAttribute('aria-pressed', String(!isSaved));
});

const store = new Store({ items: [], loading: false, error: null });

async function loadItems() {
  store.set({ loading: true });
  try {
    const res = await api.get(endpoints.items);
    store.set({ items: res.data, loading: false, error: null });
  } catch (err) {
    store.set({ error: err.message, loading: false });
  }
}

function render() {
  const root = document.getElementById("app");
  if (!root) return;
  const { items, loading, error } = store.get();
  root.innerHTML = "";
  const section = document.createElement("section");
  section.className = "home";
  const h1 = document.createElement("h1");
  h1.className = "home__title";
  h1.textContent = "Starter List";
  section.appendChild(h1);

  if (loading) {
    section.append("Loading...");
  } else if (error) {
    section.append("Error: " + error);
  } else {
    const grid = document.createElement("div");
    grid.className = "home__grid";
    items.forEach(item => {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML = `<h3>${item.title}</h3><p>Category: ${item.category}</p><p>Price: ${item.price}</p>`;
      grid.appendChild(card);
    });
    section.appendChild(grid);
  }

  root.appendChild(section);
}

store.subscribe(render);
render();
loadItems();
