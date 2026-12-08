/* graphique-categories.js : répartition des communes par catégorie (indicateur qualitatif).
   Fonction globale : window.graphiqueCategories(conteneur, donnees, options) */
(function () {

  /* ============================================================
     Outils
  ============================================================ */
  // Comparaison insensible à la casse, aux accents et aux espaces
  const norm = s => String(s ?? '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const VIDES = ['', 'na', 'nan', 'n/a', 'null', 'undefined', 'non concerne'];
  const cleDe = v => { const k = norm(v); return VIDES.includes(k) ? '' : k; };

  const esc = s => String(s).replace(/[&<>"]/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function injecterStyle(doc) {
    if (doc.getElementById('gc-style')) return;
    const s = doc.createElement('style');
    s.id = 'gc-style';
    s.textContent = `
      .gc { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color:#334155; padding:4px 6px 10px; }
      .gc-titre { font-size:clamp(13px,4.2vw,18px); font-weight:700; color:#0f172a; margin:0; }
      .gc-sous { font-size:13px; color:#64748b; margin:2px 0 14px; }
      .gc-bande { display:flex; height:14px; border-radius:999px; overflow:hidden; background:#e2e8f0; margin-bottom:16px; }
      .gc-seg { height:100%; min-width:6px; cursor:pointer; transition:opacity .15s; }
      .gc-seg:hover { opacity:.75; }
      .gc-cartes { display:flex; flex-direction:column; gap:10px; }
      .gc-carte { border:1px solid #e2e8f0; border-left-width:6px; border-radius:10px; background:#fff; padding:10px 14px; }
      .gc-ent { display:flex; align-items:baseline; gap:12px; cursor:pointer; flex-wrap:wrap; }
      .gc-nb { font-size:26px; font-weight:700; color:#0f172a; line-height:1; }
      .gc-lib { font-size:15px; font-weight:600; flex:1; }
      .gc-pct { font-size:13px; color:#64748b; }
      .gc-bascule { font-size:12px; color:#2563eb; background:none; border:0; cursor:pointer; padding:0; }
      .gc-tags { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
      .gc-tag { background:#f1f5f9; border-radius:6px; padding:3px 8px; font-size:13px; }
      .gc-carte.ferme .gc-tags { display:none; }
    `;
    doc.head.appendChild(s);
  }

  /* ============================================================
     Graphique : répartition des communes par catégorie
  ============================================================ */
  function graphiqueCategories(conteneur, data, opts = {}) {
    const o = {
      titre: 'Communes avec un PCS à jour (moins de 5 ans)',
      sousTitre: 'Situation du plan communal de sauvegarde (PCS)',
      champNom: 'nom',
      champValeur: 's114b_pcs_a_jour',
      unite: 'communes',
      inclureNA: true,          // afficher la catégorie "Non concerné" (valeur null)
      // Ordre d'affichage, libellés et couleurs. valeur = texte exact des données (null = vide)
      categories: [
        { valeur: '5 ans ou moins',    label: 'À jour (5 ans ou moins)', couleur: '#2e8b57' },
        { valeur: 'supérieur à 5 ans', label: 'Plus de 5 ans',           couleur: '#f2a33a' },
        { valeur: 'En cours',          label: 'En cours',                couleur: '#5b8def' },
        { valeur: 'Non réalisé',       label: 'Non réalisé',             couleur: '#d1342f' },
        { valeur: null,                label: 'Non concerné',            couleur: '#cbd5e1' }
      ],
      ...opts
    };

    const doc = conteneur.ownerDocument;
    injecterStyle(doc);
    conteneur.innerHTML = '';

    // ---------- Regroupement des communes par catégorie ----------
    // Une catégorie peut regrouper plusieurs valeurs : { valeur: 0, valeurs: [0, null], ... }
    const cats = o.categories.map(c => ({ ...c, cle: cleDe(c.valeur), communes: [] }));
    const parCle = new Map();
    cats.forEach(c => [c.valeur, ...(c.valeurs || [])].forEach(v => { if (!parCle.has(cleDe(v))) parCle.set(cleDe(v), c); }));

    data.forEach(d => {
      const brut = d[o.champValeur];
      const cle = cleDe(brut);
      let c = parCle.get(cle);
      if (!c) {   // valeur inattendue : on la garde plutôt que de la perdre
        c = { valeur: brut, label: String(brut), couleur: '#94a3b8', cle, communes: [] };
        cats.push(c);
        parCle.set(cle, c);
      }
      c.communes.push(d[o.champNom]);
    });

    const affichees = cats.filter(c => (o.inclureNA || c.cle !== '') && c.communes.length);
    const total = affichees.reduce((s, c) => s + c.communes.length, 0);
    const pct = c => total
      ? (100 * c.communes.length / total).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
      : '0';

    // ---------- Structure : titre, bande de proportions, une carte par catégorie ----------
    const racine = doc.createElement('div');
    racine.className = 'gc';
    racine.innerHTML =
      `<h3 class="gc-titre">${esc(o.titre)}</h3>` +
      `<p class="gc-sous">${esc(o.sousTitre)} · ${total} ${esc(o.unite)}</p>` +
      `<div class="gc-bande">` + affichees.map((c, i) =>
        `<div class="gc-seg" data-i="${i}" style="flex:${c.communes.length};background:${c.couleur}" ` +
        `title="${esc(c.label)} : ${c.communes.length} ${esc(o.unite)} (${pct(c)} %)"></div>`).join('') + `</div>` +
      `<div class="gc-cartes">` + affichees.map((c, i) => {
        const noms = [...c.communes].sort((a, b) => String(a).localeCompare(String(b), 'fr'));
        const ouvert = noms.length <= (o.listeOuverteJusqua ?? 40);
        return `<div class="gc-carte${ouvert ? '' : ' ferme'}" data-i="${i}" style="border-left-color:${c.couleur}">` +
          `<div class="gc-ent"><span class="gc-nb">${c.communes.length}</span>` +
          `<span class="gc-lib">${esc(c.label)}</span><span class="gc-pct">${pct(c)} % des ${esc(o.unite)}</span>` +
          `<button type="button" class="gc-bascule">${ouvert ? 'Masquer' : 'Voir'} la liste</button></div>` +
          `<div class="gc-tags">${noms.map(n => `<span class="gc-tag">${esc(n)}</span>`).join('')}</div></div>`;
      }).join('') + `</div>`;
    conteneur.appendChild(racine);

    const basculer = carte => {
      carte.classList.toggle('ferme');
      carte.querySelector('.gc-bascule').textContent =
        (carte.classList.contains('ferme') ? 'Voir' : 'Masquer') + ' la liste';
    };
    racine.addEventListener('click', e => {
      const seg = e.target.closest('.gc-seg');
      if (seg) {
        const carte = racine.querySelector(`.gc-carte[data-i="${seg.dataset.i}"]`);
        if (carte.classList.contains('ferme')) basculer(carte);
        carte.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }
      const ent = e.target.closest('.gc-ent');
      if (ent) basculer(ent.parentNode);
    });
  }

  // Plotly est celui de l'iframe créée par js/tabs_dissapear.js
  window.graphiqueCategories = function (conteneur, data, opts) {
    graphiqueCategories(conteneur, data, opts);
  };

})();
