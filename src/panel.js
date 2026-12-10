import { CHOICES, NONE, SHAPE_SLIDERS, currentValue } from './params.js';
import { PALETTES } from './materials.js';
import { iconSVG } from './icons.js';

const OPTION_KEYS = ['tete', 'dos', 'queue', 'motif'];
const POSE_KEYS = ['legs', 'armRight', 'armLeft'];
const RANDOM = ''; // valeur « au hasard »

const TABS = [
  { id: 'tete', label: 'tête' },
  { id: 'dos', label: 'dos' },
  { id: 'queue', label: 'queue' },
  { id: 'motif', label: 'motif' },
  { id: 'pose', label: 'pose' },
  { id: 'forme', label: 'forme' },
];

// Noms courts pour les vignettes (le nom complet reste dans l'infobulle)
const SHORT = {
  tete: { taureau: 'taureau', belier: 'bélier', chevre: 'chèvre', cerf: 'cerf', chat: 'chat', lapin: 'lapin', antennes: 'antennes' },
  dos: { oiseau: 'oiseau', papillon: 'papillon', nageoire: 'nageoire' },
  queue: { chat: 'chat', lion: 'lion', diable: 'diable', renard: 'renard', poisson: 'poisson' },
};

const shortLabel = (key, value) => {
  if (value === RANDOM) return 'hasard';
  if (value === NONE) return 'sans';
  return SHORT[key]?.[value] ?? CHOICES[key].options[value].toLowerCase();
};
const fullLabel = (key, value) => {
  if (value === RANDOM) return 'Au hasard';
  if (value === NONE) return 'Sans';
  return CHOICES[key].options[value];
};

/**
 * Panneau de réglages en onglets. Modifie directement l'objet `settings` (null = aléatoire)
 * puis appelle `onChange`. `show(params)` met l'affichage à jour avec la sculpture actuelle.
 * Un réglage laissé au hasard marque la valeur tirée (étoile pâle, pointillés).
 */
export function createPanel(settings, { onChange }) {
  const set = (key, value) => {
    settings[key] = value === RANDOM ? null : value;
    onChange();
  };
  // recliquer la valeur fixée la remet au hasard
  const toggle = (key, value) => set(key, settings[key] === value ? RANDOM : value);

  const root = document.querySelector('#panel');

  const optionButton = (key, value) => `
    <button class="option" data-key="${key}" data-value="${value}" title="${fullLabel(key, value)}">
      ${iconSVG(key, value === RANDOM ? 'aleatoire' : value)}
      <span class="option-label">${shortLabel(key, value)}</span>
    </button>`;

  const optionsGrid = (key) => {
    const { options, allowNone } = CHOICES[key];
    const values = [RANDOM, ...(allowNone ? [NONE] : []), ...Object.keys(options)];
    return `<div class="options">${values.map((v) => optionButton(key, v)).join('')}</div>`;
  };

  const panels = {
    tete: optionsGrid('tete'),
    dos: optionsGrid('dos'),
    queue: optionsGrid('queue'),
    motif: `
      ${optionsGrid('motif')}
      <div class="group">
        <h2 class="group-title">couleurs</h2>
        <div class="swatches">
          <button class="swatch" data-palette="${RANDOM}" aria-label="Couleurs au hasard" title="Au hasard"
            style="background: #fff">${iconSVG('motif', 'aleatoire')}</button>
          ${Object.entries(PALETTES)
            .map(([id, { label, colors }]) => `<button class="swatch" data-palette="${id}" aria-label="${label}" title="${label}" style="background: ${conic(colors)}"></button>`)
            .join('')}
        </div>
      </div>`,
    pose: POSE_KEYS.map((key) => {
      const { label, options } = CHOICES[key];
      return `
        <div class="group" role="group" aria-label="${label}">
          <h2 class="group-title">${label.toLowerCase()}</h2>
          <div class="chips">
            ${[RANDOM, ...Object.keys(options)]
              .map((v) => `<button class="chip" data-key="${key}" data-value="${v}">${v === RANDOM ? 'hasard' : options[v].toLowerCase()}</button>`)
              .join('')}
          </div>
        </div>`;
    }).join(''),
    forme: `
      <div class="sliders">
        ${SHAPE_SLIDERS.map(
          ({ key, label }) => `
          <label class="slider" data-key="${key}" title="Double-clic : au hasard">
            <span class="slider-label">${label.toLowerCase()}</span>
            <input type="range" min="0" max="1000" />
          </label>`,
        ).join('')}
      </div>
      <p class="panel-note">Double-cliquer sur un curseur le remet au hasard.</p>`,
  };

  root.innerHTML = `
    <div class="tabs" role="tablist" aria-label="Que changer ?">
      ${TABS.map(
        ({ id, label }, i) => `<button class="tab" role="tab" id="tab-${id}" aria-controls="tabpanel-${id}"
          aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${label}</button>`,
      ).join('')}
    </div>
    ${TABS.map(
      ({ id }, i) => `<div class="tabpanel" role="tabpanel" id="tabpanel-${id}" aria-labelledby="tab-${id}" ${i === 0 ? '' : 'hidden'}>${panels[id]}</div>`,
    ).join('')}`;

  // ---------- Onglets ----------
  const tabs = [...root.querySelectorAll('.tab')];
  function selectTab(tab, focus = false) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      root.querySelector(`#${t.getAttribute('aria-controls')}`).hidden = !on;
    }
    if (focus) tab.focus();
  }
  root.querySelector('.tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) selectTab(tab);
  });
  // flèches gauche / droite pour passer d'un onglet à l'autre
  root.querySelector('.tabs').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const index = tabs.indexOf(document.activeElement);
    selectTab(tabs[(index + step + tabs.length) % tabs.length], true);
  });

  // ---------- Vignettes et pastilles ----------
  root.addEventListener('click', (e) => {
    const choice = e.target.closest('.option, .chip');
    if (choice) {
      const value = choice.dataset.value;
      if (value === RANDOM) set(choice.dataset.key, RANDOM);
      else toggle(choice.dataset.key, value);
      return;
    }
    const swatch = e.target.closest('.swatch');
    if (swatch) {
      const id = swatch.dataset.palette;
      if (id === RANDOM) set('palette', RANDOM);
      else toggle('palette', id);
    }
  });

  // ---------- Silhouette : curseurs ----------
  // Bouger un curseur fixe la valeur ; un double-clic la remet au hasard
  for (const { key, min, max } of SHAPE_SLIDERS) {
    const row = root.querySelector(`.slider[data-key="${key}"]`);
    row.querySelector('input').addEventListener('input', (e) => {
      set(key, min + (Number(e.target.value) / 1000) * (max - min));
    });
    row.addEventListener('dblclick', () => set(key, RANDOM));
  }

  // ---------- Mise à jour de l'affichage ----------
  function show(params) {
    for (const button of root.querySelectorAll('.option, .chip')) {
      const { key, value } = button.dataset;
      const chosen = settings[key] ?? RANDOM;
      button.setAttribute('aria-pressed', String(chosen === value));
      button.classList.toggle('drawn', settings[key] === null && value === currentValue(params, key));
    }

    for (const swatch of root.querySelectorAll('.swatch')) {
      const id = swatch.dataset.palette;
      swatch.setAttribute('aria-pressed', String((settings.palette ?? RANDOM) === id));
      swatch.classList.toggle('drawn', settings.palette === null && id === params.palette);
    }

    for (const { key, min, max } of SHAPE_SLIDERS) {
      const row = root.querySelector(`.slider[data-key="${key}"]`);
      row.querySelector('input').value = String(Math.round(((currentValue(params, key) - min) / (max - min)) * 1000));
      row.classList.toggle('is-random', settings[key] === null);
    }
  }

  return { show };
}

// Pastille en camembert avec toutes les couleurs de la palette
function conic(colors) {
  const step = 100 / colors.length;
  return `conic-gradient(${colors.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(', ')})`;
}
