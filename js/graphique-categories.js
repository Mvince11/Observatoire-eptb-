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

  function injecterStyle() {
    if (document.getElementById('gc-style')) return;
    const s = document.createElement('style');
    s.id = 'gc-style';
    s.textContent = `
      .gc-chips { display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin:4px 0 12px; }
      .gc-chip { display:inline-flex; align-items:center; gap:6px; padding:5px 10px; border:1px solid #cbd5e1;
                 border-radius:999px; background:#fff; color:#334155; font-size:13px; cursor:pointer; }
      .gc-chip:hover { background:#f1f5f9; }
      .gc-chip.active { background:#0f172a; color:#fff; border-color:#0f172a; }
      .gc-sw { width:12px; height:12px; border-radius:3px; border:1px solid rgba(0,0,0,.15); }
      .gc-liste { margin-top:6px; font-size:14px; color:#334155; }
      .gc-liste h4 { margin:0 0 8px; padding-left:10px; font-size:15px; font-weight:600; }
      .gc-aide { color:#94a3b8; text-align:center; margin:4px 0; }
      .gc-tags { display:flex; flex-wrap:wrap; gap:6px; }
      .gc-tag { background:#f1f5f9; border-radius:6px; padding:3px 8px; font-size:13px; }
    `;
    document.head.appendChild(s);
  }

  /* ============================================================
     Graphique : répartition des communes par catégorie
  ============================================================ */
  function graphiqueCategories(conteneur, data, opts = {}) {
    const Plotly = (conteneur.ownerDocument.defaultView || window).Plotly;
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

    injecterStyle();
    conteneur.innerHTML = '';

    // ---------- Regroupement des communes par catégorie ----------
    const cats = o.categories.map(c => ({ ...c, cle: cleDe(c.valeur), communes: [] }));
    const parCle = new Map(cats.map(c => [c.cle, c]));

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

    const affichees = cats.filter(c => o.inclureNA || c.cle !== '');
    const total = affichees.reduce((s, c) => s + c.communes.length, 0);
    const pct = c => total
      ? (100 * c.communes.length / total).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
      : '0';

    // ---------- Structure ----------
    const plotDiv = document.createElement('div');
    plotDiv.className = 'gc-plot';
    plotDiv.style.height = (130 + 52 * affichees.length) + 'px';
    conteneur.appendChild(plotDiv);

    const chipsDiv = document.createElement('div');
    chipsDiv.className = 'gc-chips';
    chipsDiv.innerHTML = affichees.map(c =>
      `<button type="button" class="gc-chip" data-cle="${esc(c.cle)}">` +
      `<span class="gc-sw" style="background:${c.couleur}"></span>${esc(c.label)} <b>${c.communes.length}</b></button>`
    ).join('');
    conteneur.appendChild(chipsDiv);

    const liste = document.createElement('div');
    liste.className = 'gc-liste';
    conteneur.appendChild(liste);

    // ---------- Sélection d'une catégorie (barre ou pastille) ----------
    let courante = null;

    function selectionner(cle) {
      courante = (courante === cle) ? null : cle;

      chipsDiv.querySelectorAll('.gc-chip').forEach(b =>
        b.classList.toggle('active', courante !== null && b.dataset.cle === courante));

      if (courante === null) {
        liste.innerHTML = '<p class="gc-aide">Cliquez sur une barre ou une catégorie pour afficher la liste des communes.</p>';
        return;
      }
      const c = parCle.get(courante);
      const noms = [...c.communes].sort((a, b) => String(a).localeCompare(String(b), 'fr'));
      liste.innerHTML =
        `<h4 style="border-left:4px solid ${c.couleur}">${esc(c.label)} : ${noms.length} ${o.unite}</h4>` +
        `<div class="gc-tags">${noms.map(n => `<span class="gc-tag">${esc(n)}</span>`).join('')}</div>`;
    }

    chipsDiv.addEventListener('click', e => {
      const b = e.target.closest('.gc-chip');
      if (b) selectionner(b.dataset.cle);
    });

    // ---------- Graphique ----------
    const police = { family: 'system-ui, -apple-system, "Segoe UI", sans-serif', color: '#334155' };

    const trace = {
      type: 'bar',
      orientation: 'h',
      y: affichees.map(c => c.label),
      x: affichees.map(c => c.communes.length),
      text: affichees.map(c => `${c.communes.length} (${pct(c)} %)`),
      textposition: 'outside',
      cliponaxis: false,
      textfont: { size: 12, color: '#475569' },
      customdata: affichees.map(c => c.cle),
      marker: { color: affichees.map(c => c.couleur), cornerradius: 6, line: { width: 0 } },
      hovertemplate: `<b>%{y}</b><br>%{x} ${o.unite}<extra></extra>`
    };

    Plotly.newPlot(plotDiv, [trace], {
      font: police,
      title: {
        text: `<b>${o.titre}</b><br><span style="font-size:12px;color:#64748b">${o.sousTitre} · ${total} ${o.unite}</span>`,
        x: 0.01, xanchor: 'left'
      },
      showlegend: false,
      bargap: 0.35,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      margin: { t: 70, r: 90, b: 30, l: 20 },
      xaxis: {
        gridcolor: '#f1f5f9', zeroline: false, showline: false, ticks: '',
        rangemode: 'tozero', tickfont: { size: 12, color: '#94a3b8' }
      },
      yaxis: {
        autorange: 'reversed',            // la première catégorie en haut
        automargin: true, ticks: '', showline: false,
        tickfont: { size: 13, color: '#334155' }
      },
      hoverlabel: { bgcolor: '#0f172a', bordercolor: '#0f172a', font: { color: '#fff', size: 13 } }
    }, {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d', 'zoom2d', 'pan2d'],
      toImageButtonOptions: { filename: 'graphique', scale: 2 }
    });

    plotDiv.on('plotly_click', ev => {
      const p = ev.points && ev.points[0];
      if (p) selectionner(p.customdata);
    });

    selectionner(null);
  }

  // Plotly est celui de l'iframe créée par js/tabs_dissapear.js
  window.graphiqueCategories = function (conteneur, data, opts) {
    const vue = conteneur.ownerDocument.defaultView;
    if (!vue || !vue.Plotly) {
      conteneur.textContent = "Le graphique est en cours de chargement, réessayez dans un instant.";
      return;
    }
    graphiqueCategories(conteneur, data, opts);
  };

})();
