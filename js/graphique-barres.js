/* Graphique en barres d'un indicateur numérique (fenêtre « Données »).
   Fonction globale : window.graphiqueBarres(conteneur, donnees, options)
   Plotly est celui de l'iframe créée par js/tabs_dissapear.js. */
(function () {

  /* ============================================================
     Lecture d'une valeur : na (non concerné), zero, moins20 (secret
     statistique, "- de 20") ou num
  ============================================================ */
  function lireValeur(brut) {
    const NA = { type: 'na', val: null };

    if (brut === null || brut === undefined) return NA;

    if (typeof brut === 'string') {
      const s = brut.trim().toLowerCase();
      if (s === '' || ['na', 'nan', 'n/a', 'null', 'non concerné', 'non concerne'].includes(s)) return NA;
      // "<20", "< 20", "-20", "- de 20", "moins de 20"
      if (/^(<|-|moins)/.test(s)) return { type: 'moins20', val: null };
      const n = Number(s.replace(/\s/g, '').replace(',', '.'));
      if (!isFinite(n)) return NA;
      brut = n;
    }

    if (typeof brut === 'number') {
      if (!isFinite(brut)) return NA;
      if (brut === 0) return { type: 'zero', val: 0 };
      if (brut < 0)   return { type: 'moins20', val: null };   // codé -20, -1, etc.
      return { type: 'num', val: brut };
    }
    return NA;
  }

  const ORDRE = { na: 0, zero: 1, moins20: 2, num: 3 };   // à valeur de barre égale

  function graphiqueBarres(conteneur, data, opts = {}) {
    const Plotly = (conteneur.ownerDocument.defaultView || window).Plotly;
    const o = {
      titre: "Nombre de bâtiments d'habitation en zone inondable",
      sousTitre: "Nombre de bâtiments d'habitation",
      champNom: 'nom',
      champValeur: 's31h_logt_inond_zx_q100',
      unite: 'bâtiments',
      pas: 10,
      seuilInitial: 50,
      inclureZero: false,      // afficher les communes à 0
      inclureNA: false,       // afficher les communes "non concernées"
      legende: true,
      classes: [
        { label: 'Non concerné', special: 'na',      couleur: '#eef2f6' },
        { label: 'Aucun',        special: 'zero',    couleur: '#eef2f6' },
        { label: '1 à 19',       special: 'moins20', couleur: '#fde6c4' },
        { label: '1 à 39',       max: 39,            couleur: '#fde6c4' },
        { label: '40 à 109',     max: 109,           couleur: '#fbbf77' },
        { label: '110 à 199',    max: 199,           couleur: '#f38443' },
        { label: '200 à 389',    max: 389,           couleur: '#d4491f' },
        { label: '390 et plus',  max: Infinity,      couleur: '#7f1d1d' }
      ],
      ...opts
    };

    conteneur.innerHTML = '';

    // ---------- Préparation des lignes ----------
    function classeDe(v) {
      return o.classes.find(c =>
        c.special ? c.special === v.type : (v.type === 'num' && v.val <= c.max)
      ) || o.classes[o.classes.length - 1];
    }

    const fmt = n => n.toLocaleString('fr-FR');

    const lignes = data.map(d => {
      let v = lireValeur(d[o.champValeur]);
      if (o.naEnAucun && v.type === 'na') v = { type: 'zero', val: 0 };
      return {
        nom: d[o.champNom],
        v,
        classe: classeDe(v),
        // hauteur de la barre : "moins de 20" est dessiné à 20, les autres cas à 0
        hauteur: v.type === 'num' ? v.val : (v.type === 'moins20' ? 20 : 0),
        etiquette: v.type === 'num'     ? fmt(v.val)
                 : v.type === 'num' ? fmt(v.val) : v.type === 'moins20' ? '1-19'
                 : v.type === 'zero'    ? ''
                 :                        'n.c.',
        detail: v.type === 'num'     ? `${fmt(v.val)} ${o.unite}`
              : v.type === 'moins20' ? `1 à 19 ${o.unite}`
              : v.type === 'zero'    ? 'Aucun'
              :                        'Non concerné'
      };
    }).sort((a, b) =>
      a.hauteur - b.hauteur ||
      ORDRE[a.v.type] - ORDRE[b.v.type] ||
      String(a.nom).localeCompare(String(b.nom), 'fr')
    );

    // ---------- Curseur (calculé sur les valeurs numériques seulement) ----------
    const maxNum = Math.max(0, ...lignes.filter(l => l.v.type === 'num').map(l => l.v.val));
    const aMoins20 = lignes.some(l => l.v.type === 'moins20');
    const maxData = Math.max(maxNum, aMoins20 ? 20 : 0);
    const sliderMax = Math.ceil(maxData / o.pas) * o.pas || o.pas;

    const barre = document.createElement('div');
    barre.className = 'gb-slider';
    barre.innerHTML = `
      <span class="gb-slider-label">Communes entre</span>
      <div class="gb-range">
        <div class="gb-range-track"></div>
        <div class="gb-range-fill"></div>
        <input class="gb-min" type="range" min="0" max="${sliderMax}" step="${o.pas}"
               value="${Math.min(o.minInitial ?? 80, sliderMax)}" aria-label="Minimum">
        <input class="gb-max" type="range" min="0" max="${sliderMax}" step="${o.pas}"
               value="${Math.min(o.maxInitial ?? sliderMax, sliderMax)}" aria-label="Maximum">
      </div>
      <span class="gb-badge"></span>`;
    conteneur.appendChild(barre);

    const rangeMin = barre.querySelector('.gb-min');
    const rangeMax = barre.querySelector('.gb-max');
    const rangeFill = barre.querySelector('.gb-range-fill');
    const badge = barre.querySelector('.gb-badge');

    const plotDiv = document.createElement('div');
    plotDiv.className = 'gb-plot';
    plotDiv.style.flex = '1 1 auto';
    plotDiv.style.minHeight = '0';
    plotDiv.style.width = '100%';
    conteneur.appendChild(plotDiv);

    // ---------- Légende (classes réellement présentes) ----------
    if (o.legende) {
      const presentes = o.classes.filter(c => lignes.some(l => l.classe === c))
        .filter(c => !(c.special === 'na' && !o.inclureNA))
        .filter(c => !(c.special === 'zero' && !o.inclureZero));

      const leg = document.createElement('div');
      leg.className = 'gb-legend';
      leg.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;justify-content:center;margin:6px 16px 0 48px;font:500 12px system-ui,-apple-system,"Segoe UI",sans-serif;color:#475569;';
      leg.innerHTML = presentes.map(c =>
        `<span style="display:inline-flex;align-items:center;gap:6px;">` +
        `<span style="width:12px;height:12px;border-radius:3px;background:${c.couleur};border:1px solid #cbd5e1;"></span>${c.label}</span>`
      ).join('');
      conteneur.appendChild(leg);
    }

    // ---------- Style commun ----------
    const police = { family: 'system-ui, -apple-system, "Segoe UI", sans-serif', color: '#334155' };
    const config = {
      responsive: false,
      displaylogo: false,
      modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d'],
      toImageButtonOptions: { filename: 'graphique', scale: 2 }
    };
    // Titre : police réduite et retour à la ligne automatique sur petits écrans
    const largeurConteneur = conteneur.clientWidth || window.innerWidth;
    const petit = largeurConteneur < 640;
    function coupe(txt, max) {
      const mots = String(txt).split(' '); const lignes = []; let cur = '';
      mots.forEach(m => { if ((cur + ' ' + m).trim().length > max) { lignes.push(cur); cur = m; } else cur = (cur + ' ' + m).trim(); });
      if (cur) lignes.push(cur); return lignes.join('<br>');
    }
    const maxCar = Math.max(18, Math.floor(largeurConteneur / (petit ? 7.5 : 9.5)));
    const titre = {
      text: `<b>${petit ? coupe(o.titre, maxCar) : o.titre}</b><br><span style="font-size:${petit ? 10 : 12}px;color:#64748b">${o.sousTitre}</span>`,
      font: { size: petit ? 12.5 : 16 },
      x: 0.01, xanchor: 'left'
    };

    // ---------- Rendu ----------
    function bornes() {
      let bas = Number(rangeMin.value);
      let haut = Number(rangeMax.value);
      if (bas > haut) {
        if (conteneur.ownerDocument.activeElement === rangeMin) {
          haut = bas;
          rangeMax.value = String(bas);
        } else {
          bas = haut;
          rangeMin.value = String(haut);
        }
      }
      const pct = v => (sliderMax === 0 ? 0 : (v / sliderMax) * 100);
      rangeFill.style.left = pct(bas) + '%';
      rangeFill.style.width = (pct(haut) - pct(bas)) + '%';
      return [bas, haut];
    }

    function rendre() {
      const [bas, haut] = bornes();
      badge.textContent = `${fmt(bas)} – ${fmt(haut)} ${o.unite}`;
      const legende = conteneur.querySelector('.gb-legend');
      const hauteur = Math.max(
        220,
        conteneur.clientHeight - barre.offsetHeight - (legende ? legende.offsetHeight : 0) - 12
      );
      const largeur = conteneur.clientWidth;
      plotDiv.style.height = hauteur + 'px';

      const visibles = lignes.filter(l => {
        switch (l.v.type) {
          case 'num':     return l.v.val >= bas && l.v.val <= haut;
          case 'moins20': return bas <= 19 && haut >= 1;
          case 'zero':    return o.inclureZero && bas <= 0;
          case 'na':      return o.inclureNA;
        }
        return false;
      });

      // Rien à montrer : aucune valeur chiffrée ni "moins de 20"
      if (!visibles.some(l => l.v.type === 'num' || l.v.type === 'moins20')) {
        Plotly.react(plotDiv, [], {
          width: largeur, height: hauteur,
          font: police, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
          title: titre, xaxis: { visible: false }, yaxis: { visible: false },
          annotations: [{
            text: 'Aucune commune concernée pour ce seuil',
            showarrow: false, xref: 'paper', yref: 'paper', x: 0.5, y: 0.5,
            font: { size: 15, color: '#94a3b8' }
          }]
        }, config);
        return;
      }

      const trace = {
        type: 'bar',
        x: visibles.map(l => l.nom),
        y: visibles.map(l => l.hauteur),
        text: visibles.map(l => l.etiquette),
        textposition: 'outside',
        cliponaxis: false,
        textfont: { size: 12, color: '#475569' },
        customdata: visibles.map(l => l.detail),
        marker: {
          color: visibles.map(l => l.classe.couleur),
          cornerradius: 6,
          line: { width: 0 }
        },
        hovertemplate: '<b>%{x}</b><br>%{customdata}<extra></extra>'
      };

      Plotly.react(plotDiv, [trace], {
        width: largeur, height: hauteur,
        font: police,
        title: titre,
        showlegend: false,
        bargap: 0.35,
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: 'rgba(0,0,0,0)',
        margin: { t: petit ? 96 : 70, r: 20, b: 20, l: 50 },
        xaxis: {
          type: 'category',
          categoryorder: 'array', categoryarray: visibles.map(l => l.nom),
          tickangle: -40, automargin: true,
          showline: false, ticks: '', tickfont: { size: 12, color: '#64748b' }
        },
        yaxis: {
          gridcolor: '#f1f5f9', zeroline: false, showline: false, ticks: '',
          rangemode: 'tozero', tickfont: { size: 12, color: '#94a3b8' }
        },
        hoverlabel: {
          bgcolor: '#0f172a', bordercolor: '#0f172a',
          font: { color: '#fff', size: 13 }
        }
      }, config);
    }

    rangeMin.addEventListener('input', rendre);
    rangeMax.addEventListener('input', rendre);
    rendre();
  }

  window.graphiqueBarres = function (conteneur, data, opts) {
    const vue = conteneur.ownerDocument.defaultView;
    if (!vue || !vue.Plotly) {
      conteneur.textContent = "Le graphique est en cours de chargement, réessayez dans un instant.";
      return;
    }
    graphiqueBarres(conteneur, data, opts);
  };

})();
