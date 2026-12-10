// Galerie des Nanas gardées, enregistrée dans le navigateur (localStorage).
// Une Nana est entièrement décrite par sa « clé » : la graine + les réglages fixés
// (la même chaîne que dans l'adresse de la page). On garde aussi une vignette.
import { fromQuery, nanaNumber } from './params.js';

const STORAGE_KEY = 'nanaminaux-galerie';

export const HEART =
  '<svg viewBox="0 0 24 24" class="heart" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [];
  } catch {
    return [];
  }
}

const numberOf = (key) => nanaNumber(fromQuery(key).seed ?? 0);

/**
 * @param currentKey () => clé de la Nana affichée
 * @param capture    () => vignette (data URL) de la Nana affichée
 * @param isSwarm    () => vrai quand l'essaim est affiché
 * @param onSelect   (clé) => affiche la Nana choisie dans la galerie
 * @param onSwarm    (clés) => affiche l'essaim : une grande Nana faite de ces Nanas
 * @param onAtelier  () => revient à une Nana seule (quand l'essaim est affiché)
 */
export function createGallery({ currentKey, capture, isSwarm, onSelect, onSwarm, onAtelier }) {
  let items = load();

  const favorite = document.querySelector('#favorite');
  const navAtelier = document.querySelector('#nav-atelier');
  const navGallery = document.querySelector('#open-gallery');
  const navSwarm = document.querySelector('#swarm');
  const count = document.querySelector('#gallery-count');
  const modal = document.querySelector('#gallery');
  const grid = modal.querySelector('.gallery-grid');
  const empty = modal.querySelector('.gallery-empty');
  const galleryCount = modal.querySelector('.gallery-count');
  const notice = document.querySelector('#swarm-notice');

  favorite.innerHTML = HEART;

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      alert("La galerie est pleine : retirez quelques Nanas pour en garder d'autres.");
      items = load();
    }
    refresh();
  }

  // Cœur : garde la Nana affichée, ou la retire si elle est déjà dans la galerie
  favorite.addEventListener('click', () => {
    const key = currentKey();
    if (items.some((item) => item.key === key)) {
      items = items.filter((item) => item.key !== key);
    } else {
      items.unshift({ key, thumb: capture(), savedAt: Date.now() });
    }
    persist();
  });

  // Lien souligné dans la navigation : galerie ouverte, essaim ou atelier
  function updateNav() {
    const current = !modal.hidden ? navGallery : isSwarm() ? navSwarm : navAtelier;
    for (const link of [navAtelier, navGallery, navSwarm]) {
      if (link === current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  const open = () => {
    modal.hidden = false;
    modal.querySelector('.gallery-close').focus();
    updateNav();
  };
  const close = () => {
    modal.hidden = true;
    notice.hidden = true;
    updateNav();
  };

  // Essaim : il faut au moins une Nana gardée
  const swarm = () => {
    if (items.length === 0) {
      notice.hidden = false;
      notice.querySelector('.notice-close').focus();
    } else {
      close();
      onSwarm(items.map((item) => item.key));
    }
  };

  navAtelier.addEventListener('click', () => {
    close();
    if (isSwarm()) onAtelier();
  });
  navGallery.addEventListener('click', open);
  navSwarm.addEventListener('click', swarm);
  modal.querySelector('.gallery-swarm').addEventListener('click', swarm);
  modal.querySelector('.gallery-close').addEventListener('click', close);
  notice.addEventListener('click', (e) => {
    if (e.target === notice) notice.hidden = true; // clic sur le fond
  });
  notice.querySelector('.notice-close').addEventListener('click', () => (notice.hidden = true));
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!notice.hidden) notice.hidden = true;
    else close();
  });

  grid.addEventListener('click', (e) => {
    const remove = e.target.closest('.gallery-remove');
    const pick = e.target.closest('.gallery-open');
    if (remove) {
      items = items.filter((item) => item.key !== remove.dataset.key);
      persist();
    } else if (pick) {
      close();
      onSelect(pick.dataset.key);
    }
  });

  function refresh() {
    const saved = items.some((item) => item.key === currentKey());
    favorite.classList.toggle('saved', saved);
    favorite.setAttribute('aria-pressed', String(saved));
    favorite.setAttribute('aria-label', saved ? 'Retirer cette Nana de la galerie' : 'Garder cette Nana dans la galerie');
    count.textContent = items.length ? String(items.length) : '';
    galleryCount.textContent = items.length === 0 ? '' : items.length === 1 ? '1 Nana gardée' : `${items.length} Nanas gardées`;
    empty.hidden = items.length > 0;
    grid.innerHTML = items
      .map((item) => {
        const n = numberOf(item.key);
        return `
        <article class="gallery-item">
          <button class="gallery-open" data-key="${item.key}" aria-label="Ouvrir la Nana n° ${n} dans l’atelier">
            <img src="${item.thumb}" alt="" />
          </button>
          <div class="gallery-caption">
            <span class="gallery-number">n° ${n}</span>
            <button class="gallery-remove" data-key="${item.key}" aria-label="Retirer la Nana n° ${n} de la galerie">${HEART.replace('class="heart"', 'class="heart full"')}</button>
          </div>
        </article>`;
      })
      .join('');
    updateNav();
  }

  // Remplace la vignette d'une Nana déjà gardée (vignettes anciennes, trop petites).
  // Sans place dans le localStorage, on garde l'ancienne sans prévenir : rien n'est perdu.
  function replaceThumb(key, thumb) {
    const next = items.map((item) => (item.key === key ? { ...item, thumb } : item));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      items = next;
      refresh();
    } catch {
      return false;
    }
    return true;
  }

  refresh();
  return { refresh, replaceThumb, keysAndThumbs: () => items.map(({ key, thumb }) => ({ key, thumb })) };
}
