/* ==========================================================================
   carte.js : carte interactive commune à tous les indicateurs
   (reprend l'interface de la page « Bâtiments d'habitation »)

   Chaque page décrit seulement son indicateur :
     creerCarte(conteneur, window.INDICATEUR)
   Voir debordement/modele-indicateur.qmd pour un exemple complet.
========================================================================== */
(function () {

  // Identifiant de la couche de l'indicateur (aussi utilisé par js/tabs_dissapear.js)
  const INDIC = "indicateurLayer";

  /* ---------------- Chemins ---------------- */
  function racine() {
    if (window.SITE_BASE !== undefined) return window.SITE_BASE;
    const meta = document.querySelector('meta[name="quarto:offset"]');
    if (meta && meta.content) return meta.content;
    return "./";
  }
  const absolu = (chemin) => new URL(chemin, window.location.href).href;
  const R = (chemin) => absolu(racine() + chemin);          // R('layers/x.json')

  /* ==========================================================================
     Outils publics (window.CarteOutils) : classes, couleurs et libellés
  ========================================================================== */
  const NULS = ["", "na", "nan", "n/a", "null", "undefined", "non concerné", "non concerne"];

  // Libellé de la classe « secret statistique » (valeurs codées en négatif : -20, -11, -1…) : « Moins de 20 » par défaut
  function libSecret() {
    const I = (typeof window !== "undefined" && window.INDICATEUR) || {};
    return I.secretLibelle || ("Moins de " + (I.secretSeuil || 20));
  }
  // Nature d'une valeur : na (non concerné) | zero | secret (« 1 à 19 », codé -20 ou texte) | num
  function nature(raw) {
    if (raw === null || raw === undefined) return "na";
    if (typeof raw === "string") {
      const s = raw.trim().toLowerCase();
      if (NULS.includes(s)) return "na";
      const n = Number(s.replace(/\s/g, "").replace(",", "."));
      if (!isFinite(n)) return "secret";                 // « - de 20 », « <20 »…
      raw = n;
    }
    if (typeof raw !== "number" || !isFinite(raw)) return "na";
    if (raw === 0) return "zero";
    return raw < 0 ? "secret" : "num";
  }

  const vNum = (champ) => ["to-number", ["get", champ], -999];   // texte non convertible → -999
  const estNul = (champ) => ["==", ["typeof", ["get", champ]], "null"];

  // Palette commune à tous les indicateurs numériques (celle de « Bâtiments d'habitation »)
  const RAMPE = ["#fde6c4", "#fbbf77", "#f38443", "#d4491f", "#7f1d1d"];
  const COULEURS_SPECIALES = { na: "#cbd5e1", zero: "#eef2f6" };

  function mixer(a, b, t) {
    const p = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
    const [x, y] = [p(a), p(b)];
    return "#" + x.map((v, k) => Math.round(v + (y[k] - v) * t).toString(16).padStart(2, "0")).join("");
  }
  // n couleurs prises sur la rampe (n = 5 : la rampe elle-même)
  function palette(n) {
    if (n === 5) return RAMPE.slice();
    if (n === 1) return [RAMPE[2]];
    return Array.from({ length: n }, (_, k) => {
      const pos = (k / (n - 1)) * (RAMPE.length - 1), i0 = Math.floor(pos), i1 = Math.min(i0 + 1, RAMPE.length - 1);
      return mixer(RAMPE[i0], RAMPE[i1], pos - i0);
    });
  }

  const Outils = {

    nature,
    palette,

    /* Indicateur numérique (couleurs identiques pour tous les indicateurs).
       o = { seuils:[40,110,200,390], labels:[...5 libellés],
             na:true, secret:true,           // classes « Non concerné » et « Moins de 20 » (sinon comptées avec « Aucun »)
             libelles:{ na, zero, secret } }  // libellés personnalisés (facultatif) */
    classesSeuils(champ, o) {
      const seuils = o.seuils, v = vNum(champ);
      // Avec une classe « 1 à 19 », elle prend la première couleur de la rampe et les classes chiffrées les suivantes
      const tout = o.couleurs || palette(seuils.length + 1 + (o.secret ? 1 : 0));
      const couleurSecret = o.secret ? tout[0] : null;
      const couleurs = o.secret ? tout.slice(1) : tout;
      const L = Object.assign({ na: "Non concerné", zero: "Aucun", secret: libSecret() }, o.libelles || {});
      const cl = [];
      const aNA = !!o.na, aSecret = !!o.secret;

      if (aNA) cl.push({ id: "na", label: L.na, color: COULEURS_SPECIALES.na, border: true,
        filter: estNul(champ), match: (r) => nature(r) === "na" });

      cl.push({ id: "zero", label: L.zero, color: COULEURS_SPECIALES.zero, border: true,
        filter: aSecret
          ? (aNA ? ["==", v, 0] : ["any", estNul(champ), ["==", v, 0]])
          : ["<=", ["coalesce", ["to-number", ["get", champ], 0], 0], 0],
        match: (r) => { const k = nature(r); return k === "zero" || (!aNA && k === "na") || (!aSecret && k === "secret"); } });

      if (aSecret) cl.push({ id: "secret", label: L.secret, color: couleurSecret,
        filter: ["all", ["!", estNul(champ)], ["<", v, 0]], match: (r) => nature(r) === "secret" });

      seuils.forEach((s, i) => {
        const lo = i === 0 ? null : seuils[i - 1];
        cl.push({
          id: "c" + (i + 1), label: o.labels[i], color: couleurs[i], sup: s,
          filter: i === 0 ? ["all", [">", v, 0], ["<", v, s]] : ["all", [">=", v, lo], ["<", v, s]],
          match: (r) => { const n = Number(r); return nature(r) === "num" && n > 0 && n < s && (i === 0 || n >= lo); }
        });
      });
      if (!seuils.length) return cl;          // aucune classe chiffrée : seulement « Aucun » (et « 1 à 19 »)
      const dern = seuils[seuils.length - 1];
      cl.push({ id: "c" + (seuils.length + 1), label: o.labels[seuils.length], color: couleurs[seuils.length], sup: Infinity,
        filter: [">=", v, dern], match: (r) => nature(r) === "num" && Number(r) >= dern });
      return cl;
    },

    /* Indicateur qualitatif (ex. PCS).
       items = [{ valeur:'5 ans ou moins', label:'À jour', couleur:'#2e8b57' }, …]
       o.na = { label:'Non concerné', couleur:'#cbd5e1' } (facultatif) */
    classesCategories(champ, items, o = {}) {
      const norm = (s) => String(s ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      const cl = items.map((it, i) => ({
        id: "k" + i, valeur: it.valeur, label: it.label || it.valeur, color: it.couleur, categorie: true,
        filter: ["==", ["to-string", ["coalesce", ["get", champ], ""]], String(it.valeur)],
        match: (r) => norm(r) === norm(it.valeur)
      }));
      if (o.na) cl.push({ id: "kna", valeur: null, label: o.na.label || "Non concerné", color: o.na.couleur, categorie: true, border: true,
        filter: estNul(champ), match: (r) => nature(r) === "na" });
      return cl;
    },

    // Expression MapLibre « case » construite à partir des classes
    expressionCouleur(classes) {
      const e = ["case"];
      classes.forEach((c) => e.push(c.filter, c.color));
      e.push("#94a3b8");
      return e;
    },

    // Libellé d'une valeur numérique (popup, bandeau)
    formatSeuils(v, o = {}) {
      const L = Object.assign({ na: "Non concerné", zero: "Aucun", secret: libSecret() }, o);
      const k = nature(v);
      if (k === "na") return L.na;
      if (k === "zero") return L.zero;
      if (k === "secret") return L.secret;
      return Number(typeof v === "string" ? v.replace(/\s/g, "").replace(",", ".") : v).toLocaleString("fr-FR");
    }
  };
  window.CarteOutils = Outils;

  // La bascule débordement ↔ ruissellement peut être demandée avant la fin du chargement de la carte
  if (typeof window.basculerAleaCarte !== "function") {
    window.basculerAleaCarte = function (m) { window._modeAleaEnAttente = m; };
  }

  /* ==========================================================================
     Point d'entrée
  ========================================================================== */
  window.creerCarte = async function (container, config) {

    const CFG = Object.assign({
      nom: "Indicateur",
      perimetre: [-0.15, 46.40, 0.70, 46.80],            // [ouest, sud, est, nord] : limite des recherches
      emprise: [[-0.04, 46.3051], [0.7741, 46.8565]],    // vue initiale
      batiments: false,                                   // true : couche des bâtiments 3D
      unite: "", uniteCourte: "", popupLabel: ""
    }, config);

    if (!CFG.donnees || !CFG.modes || !Object.keys(CFG.modes).length) {
      console.error("creerCarte : 'donnees' et 'modes' sont obligatoires", CFG);
      return null;
    }
    const BATI = !!CFG.batiments;

    // Valeurs par défaut de chaque mode
    const ALEA = { debordement: "zoneinondableLayer", ruissellement: "ruissellementexzecoLayer" };
    const KICK = { debordement: "Crue centennale", ruissellement: "Ruissellement" };
    Object.entries(CFG.modes).forEach(([nomMode, m]) => {
      m.aleaHydroLayerId = m.aleaHydroLayerId || ALEA[nomMode];
      m.kicker = m.kicker || KICK[nomMode] || "";
      m.indicateursUrl = m.indicateursUrl || CFG.donnees;
    });

    // Classes du graphique déduites de celles de la carte : mêmes couleurs partout
    function optionsGraphique(m) {
      const g = m.graphique, o = Object.assign({}, g.options);
      if (g.type === "categories") {
        if (!o.categories) o.categories = m.classes.filter((c) => c.categorie)
          .map((c) => ({ valeur: c.valeur, label: c.label, couleur: c.color }));
      } else if (!o.classes) {
        const cl = [];
        const zero = m.classes.find((c) => c.id === "zero");
        const na = m.classes.find((c) => c.id === "na");
        const secret = m.classes.find((c) => c.id === "secret");
        cl.push({ label: (na || zero).label, special: "na", couleur: (na || zero).color });
        cl.push({ label: zero.label, special: "zero", couleur: zero.color });
        cl.push({ label: (secret || zero).label, special: "moins20", couleur: (secret || zero).color });
        m.classes.filter((c) => c.sup !== undefined).forEach((c) =>
          cl.push({ label: c.label, max: c.sup === Infinity ? Infinity : c.sup - 1, couleur: c.color }));
        o.classes = cl;
        if (!na) o.naEnAucun = true;
      }
      return o;
    }

    // Les fenêtres « Données » lisent ces deux variables (voir js/tabs_dissapear.js)
    function publierDonnees(m) {
      window.TABLEAU_URL = m.tableauUrl;
      window.GRAPHIQUE = m.graphique
        ? Object.assign({}, m.graphique, { url: R(m.graphique.url), options: optionsGraphique(m) })
        : null;
    }

    // Protocole PMTiles : une seule fois par page
    if (!window.__pmtilesProtocole) {
      const protocol = new pmtiles.Protocol();
      maplibregl.addProtocol("pmtiles", (request) => new Promise((resolve, reject) => {
        protocol.tile(request, (err, data) => err ? reject(err) : resolve({ data }));
      }));
      window.__pmtilesProtocole = true;
    }

    // Données des communes
    // On charge le fichier de l'aléa affiché au départ (dossier de la page) ; les valeurs de l'autre
    // aléa sont fusionnées à la demande lors de la bascule (voir assurerValeursMode)
    const modeDepart = (location.pathname.includes("/ruissellement/") && CFG.modes.ruissellement) ? "ruissellement"
      : (CFG.modes.debordement ? "debordement" : Object.keys(CFG.modes)[0]);
    const indicateursGeojson = await (await fetch(R(CFG.modes[modeDepart].indicateursUrl || CFG.donnees))).json();
    if (CFG.valeurs) {
      try {
        const r = await fetch(R(CFG.valeurs));
        if (r.ok) {
          const vals = await r.json();
          indicateursGeojson.features.forEach((f) => {
            const v = vals[f.properties?.insee_com];
            if (v) Object.assign(f.properties, v);
          });
        }
      } catch (e) {}
    }
    indicateursGeojson.features.forEach((f, idx) => { f.id = idx + 1; });

    
  
  
    const sourceOrtho = {
      style: 'normal',
      format: 'image/jpeg',
      layer: 'HR.ORTHOIMAGERY.ORTHOPHOTOS'
    };

    const sourcePlanIGN = {
      style: 'normal',
      format: 'image/png',
      layer: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2'
    };

    const NOM_INDICATEUR = CFG.nom;

    const CONFIG_MODES = CFG.modes;

    const _cles = Object.keys(CONFIG_MODES);
    let modeCourant = (location.pathname.includes('/ruissellement/') && CONFIG_MODES.ruissellement) ? 'ruissellement'
                    : (CONFIG_MODES.debordement ? 'debordement' : _cles[0]);
    let cfgCourante = CONFIG_MODES[modeCourant];
    let CHAMP_INDICATEUR = cfgCourante.champ;
    let CLASSES_INDICATEUR = cfgCourante.classes;
    publierDonnees(cfgCourante);

    function calculerStatsIndicateur(champ, classes) {
      let total = 0, communesExposees = 0;
      const parClasse = Object.fromEntries(classes.map(c => [c.id, 0]));
      for (const f of indicateursGeojson.features) {
        const raw = f.properties?.[champ];
        const n = (raw === null || raw === undefined || raw === '') ? NaN : Number(raw);
        if (isFinite(n) && n > 0) { total += n; communesExposees += 1; }
        else if (nature(raw) === 'secret') communesExposees += 1;   // « 1 à 19 » : concernée, mais effectif non sommable
        const cls = classes.find(c => c.match(raw));
        if (cls) parClasse[cls.id] += 1;
      }
      return { totalCommunes: indicateursGeojson.features.length, communesExposees, total, parClasse };
    }

    let statsIndicateur = calculerStatsIndicateur(CHAMP_INDICATEUR, CLASSES_INDICATEUR);

    function texteResumeDefaut() {
      const fnResume = cfgCourante.resume || CFG.resume;
      if (typeof fnResume === 'function') return fnResume(statsIndicateur);
      const unite = cfgCourante.uniteCourte || CFG.uniteCourte || '';
      if (cfgCourante.categorique) return `<strong>${statsIndicateur.totalCommunes}</strong> communes`;
      return `<strong>${statsIndicateur.total.toLocaleString('fr-FR')}</strong> ${unite} · ` +
        `<strong>${statsIndicateur.communesExposees}</strong>/${statsIndicateur.totalCommunes} com. concernées`;
    }

    function couleurPourValeur(raw) {
      return (CLASSES_INDICATEUR.find(c => c.match(raw)) || CLASSES_INDICATEUR[0]).color;
    }

    function couleurPourValeur(raw) {
      const n = raw === null || raw === undefined ? null : Number(raw);
      return (CLASSES_INDICATEUR.find(c => c.match(n)) || CLASSES_INDICATEUR[0]).color;
    }

    let couchesInitialisees = false;
    let repliFondActif = false;
    let styleCharge = false;

    const map = new maplibregl.Map({
      container: container,
      style: 'https://tiles.openfreemap.org/styles/positron',
      fadeDuration: 160,
      maxPitch: 68,
      zoom: 9,
      antialias: true
    });

    map.on('style.load', () => { styleCharge = true; });
    map.on('error', (e) => {
      console.error('MapLibre :', e.error?.message || e);
      if (styleCharge || repliFondActif || couchesInitialisees) return;
      repliFondActif = true;
      map.setStyle({
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: {},
        layers: [{ id: 'bg-fallback', type: 'background', paint: { 'background-color': '#eaf0f4' } }]
      });
    });

      // ==================== SYNTHÈSE + SYNCHRONISATION INDICATEUR ====================
        let resumeDefautHtml = texteResumeDefaut();

        let titreSwatch = null;
        let titreLiveText = null;

        function majBandeauCommune(props) {
          if (!titreSwatch || !titreLiveText) return;
          if (!props) {
            titreSwatch.style.background = "#f38443";
            titreLiveText.innerHTML = resumeDefautHtml;
            return;
          }
          const val = props[CHAMP_INDICATEUR];
          const n = val === null || val === undefined ? 0 : Number(val);
          const uc = cfgCourante.uniteCourte || CFG.uniteCourte || 'bât.';
          const txtVal = n > 0
            ? `${n.toLocaleString('fr-FR')} ${uc}`
            : nature(val) === 'secret' ? `${libSecret()} ${uc}` : `Aucun ${uc} exposé`;
          titreSwatch.style.background = couleurPourValeur(val);
          titreLiveText.innerHTML = `<strong>${props.nom || 'Commune'}</strong> · ${txtVal}`;
        }

        window.afficherTitre = function(visible) {
          const leg = document.getElementById("legend");
          if (leg) leg.style.display = visible ? "block" : "none";
          if (window.indicateursContourIds) {
            window.indicateursContourIds.forEach(cid => {
              if (map.getLayer(cid)) {
                map.setLayoutProperty(cid, "visibility", visible ? "visible" : "none");
              }
            });
          }
          if (typeof window.synchroniserBatimentsAlea === "function") {
            window.synchroniserBatimentsAlea();
          }
        };
        
  
      // Barre de recherche adresses et parcelles -----------
  
      // ==================== PÉRIMÈTRE ====================
      // Emprise du PAPI Vienne-Clain [ouest, sud, est, nord]
      const PERIMETRE = CFG.perimetre;
      const [west, south, east, north] = PERIMETRE;
      
      const dansPerimetre = ([lon, lat]) =>
        lon >= west && lon <= east && lat >= south && lat <= north;
      
      // ==================== OUTILS GÉOMÉTRIQUES ====================
      const centreGeom = (bb) => [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
      
      function bboxGeom(geom) {
        const pts = geom.type === 'Polygon' ? geom.coordinates.flat() : geom.coordinates.flat(2);
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      }
      
      // ==================== ADRESSES (Géoplateforme IGN / BAN) ====================
        async function chercherAdresse(query, signal) {
          const cLon = (west + east) / 2, cLat = (south + north) / 2;
          const url = `https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(query)}` +
            `&index=address&limit=15&lat=${cLat}&lon=${cLon}`;
          const r = await fetch(url, { signal });
          if (!r.ok) return [];
          const gj = await r.json();
        
          return (gj.features || []).map(f => {
            const p = f.properties;
            const center = f.geometry.coordinates;      // point exact du numéro si trouvé
            return {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: center },
              place_name: p.label,
              text: p.label,
              properties: p,                            // p.type : housenumber | street | municipality…
              place_type: ['address'],
              center
            };
          });
        }
      
      // ==================== PARCELLES (geo.api.gouv + API Carto) ====================
      // Analyse "AB 12 Poitiers" ou "Poitiers AB 12"
      function analyserParcelle(q) {
        q = q.trim();
        let m = q.match(/^([A-Za-z]{1,2})\s*0*(\d{1,4})\s+(.{2,})$/);     // section numéro commune
        if (m) return { section: m[1], numero: m[2], commune: m[3] };
        m = q.match(/^(.{2,}?)\s+([A-Za-z]{1,2})\s*0*(\d{1,4})$/);        // commune section numéro
        if (m) return { section: m[2], numero: m[3], commune: m[1] };
        return null;
      }
      
      async function chercherParcelles(query, signal) {
        const a = analyserParcelle(query);
        if (!a) return [];
      
        const section = a.section.toUpperCase().padStart(2, '0');
        const numero  = a.numero.padStart(4, '0');
      
        // 1. Commune(s) correspondante(s)
        const rc = await fetch(
          `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(a.commune)}` +
          `&fields=nom,code,centre&boost=population&limit=3`, { signal });
        const communes = (await rc.json()).filter(c => c.centre && dansPerimetre(c.centre.coordinates));
      
        // 2. Parcelle dans chaque commune
        const resultats = await Promise.all(communes.map(async c => {
          const url = `https://apicarto.ign.fr/api/cadastre/parcelle?code_insee=${c.code}` +
                      `&section=${section}&numero=${numero}`;
          const r = await fetch(url, { signal });
          if (!r.ok) return [];
          const gj = await r.json();
          return (gj.features || []).map(f => {
            const bb = bboxGeom(f.geometry);
            const center = centreGeom(bb);
            const nom = `Parcelle ${section} ${numero} – ${c.nom}`;
            return {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: center },
              place_name: nom,
              text: nom,
              properties: { ...f.properties, _insee: c.code },
              place_type: ['parcel'],
              center,
              bbox: bb
            };
          });
        }));
        return resultats.flat();
      }
      
      // ==================== MODE DE RECHERCHE ====================
      let mode = 'adresse';   // 'adresse' | 'parcelle'
      
      const PLACEHOLDERS = {
        adresse:  'Rechercher une adresse (ex. 10 rue de la Cathédrale, Poitiers)…',
        parcelle: 'Rechercher une parcelle (ex. AB 12 Poitiers)…'
      };
      
      const geocoderApi = {
        forwardGeocode: async (config) => {
          const signal = AbortSignal.timeout(8000);
          try {
            const features = mode === 'parcelle'
              ? await chercherParcelles(config.query, signal)
              : await chercherAdresse(config.query, signal); 
            return { features: features.filter(f => dansPerimetre(f.center)) };
          } catch (e) {
            console.error('forwardGeocode a échoué :', e);
            return { features: [] };
          }
        }
      };
      
        // ==================== BOUTON RETOUR À LA VUE INITIALE ====================
    class ResetViewControl {
      constructor(opts = {}) { this.opts = opts; }
    
      onAdd(map) {
        this._map = map;
        this._container = document.createElement('div');
        this._container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ctrl-reset-view';
        btn.title = 'Revenir à la vue initiale';
        btn.setAttribute('aria-label', 'Revenir à la vue initiale');
        btn.innerHTML = `
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
               stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>
          </svg>`;
    
        btn.addEventListener('click', () => {
          map.fitBounds(this.opts.bounds, {
            padding: this.opts.padding ?? 40,
            bearing: 0, pitch: 0,
            essential: true
          });
          this.opts.onReset?.();
        });
    
        this._container.appendChild(btn);
        return this._container;
      }
    
      onRemove() { this._container.remove(); this._map = undefined; }
    }
    
    // Utilise l'emprise du PAPI définie plus haut
    map.addControl(
      new ResetViewControl({
        bounds: [[west, south], [east, north]],
      }),
      'top-left'
    );
      
      const geocoder = new MaplibreGeocoder(geocoderApi, {
        maplibregl,
        placeholder: PLACEHOLDERS[mode],
        showResultsWhileTyping: true,
        minLength: 3,
        debounceSearch: 300,
        flyTo: false
      });
      map.addControl(geocoder, 'top-left');
      
      // ==================== SOUS-BARRE ADRESSE / PARCELLE ====================
      // ==================== PANNEAU DE MODE (Adresse / Parcelle) ====================
      const HINTS = {
        adresse:  'Ex. : 10 rue de la Cathédrale, Poitiers',
        parcelle: 'Ex. : AB 12 Poitiers (section, numéro, commune)'
      };
      
      const geoContainer = document.querySelector('.maplibregl-ctrl-geocoder');
      const geoInput = geoContainer.querySelector('input');
      
      const panel = document.createElement('div');
      panel.className = 'geo-panel';
      panel.dataset.mode = mode;
      panel.innerHTML = `
        <div class="geo-seg" role="tablist" aria-label="Type de recherche">
          <span class="geo-thumb"></span>
          <button type="button" role="tab" data-mode="adresse" aria-selected="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>
            </svg>Adresse
          </button>
          <button type="button" role="tab" data-mode="parcelle" aria-selected="false">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 5l6-2 4 2 6-2v16l-6 2-4-2-6 2z"/><path d="M10 3v16M14 5v16"/>
            </svg>Parcelle
          </button>
        </div>
        <p class="geo-hint">${HINTS[mode]}</p>`;
      geoContainer.appendChild(panel);
      
      const hint = panel.querySelector('.geo-hint');
      
      function setMode(m) {
        mode = m;
        panel.dataset.mode = m;
        geoInput.placeholder = PLACEHOLDERS[m];
        hint.textContent = HINTS[m];
        panel.querySelectorAll('button').forEach(b =>
          b.setAttribute('aria-selected', b.dataset.mode === m));
        geoInput.focus();
        if (geoInput.value.trim().length >= 3) geocoder.query(geoInput.value.trim());
      }
      
      panel.addEventListener('mousedown', e => e.preventDefault()); // le champ garde le focus
      panel.addEventListener('click', e => {
        const b = e.target.closest('button[data-mode]');
        if (b) setMode(b.dataset.mode);
      });
      
      geoInput.addEventListener('focus', () => geoContainer.classList.add('geo-open'));
      document.addEventListener('mousedown', e => {
        if (!geoContainer.contains(e.target)) geoContainer.classList.remove('geo-open');
      });


  // Utile pour le bouton latérale Couche indicateur --------------
      window.map = map;
        
      map.addControl(new maplibregl.FullscreenControl(), 'top-right');
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 80, unit: 'metric' }));
      
    
      map.on('load', () => {
        if (couchesInitialisees) return;
        couchesInitialisees = true;

        const styleInitial = map.getStyle();
        const fondVectorIds = (styleInitial.layers || []).map(l => l.id);
        const etiquettesVillesFond = new Set([
          'label_other', 'label_village', 'label_town', 'label_state',
          'label_city', 'label_city_capital',
          'label_country_1', 'label_country_2', 'label_country_3'
        ]);
        const avantEtiquettes = (styleInitial.layers || []).find(l => l.type === 'symbol')?.id;

        function afficherFondClair(actif) {
          fondVectorIds.forEach(id => {
            if (!map.getLayer(id)) return;
            const visible = actif && !etiquettesVillesFond.has(id);
            map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
          });
        }
        afficherFondClair(false);

        // Éclairage directionnel des volumes bâtis (différencie nettement toits et façades)
        try {
          map.setLight({
            anchor: 'map',               // l'ombrage reste fixe quand on tourne la carte
            color: '#ffffff',
            intensity: 0.55,
            position: [1.5, 225, 55]     // [rayon, azimut, hauteur de la source de lumière]
          });
        } catch (e) {}

        let vueBatiments = null;
        try {
          const brut = sessionStorage.getItem('observatoire-vue-batiments');
          if (brut) {
            sessionStorage.removeItem('observatoire-vue-batiments');
            vueBatiments = JSON.parse(brut);
          }
        } catch (e) {}

        // Même point de vue d'un indicateur à l'autre : la dernière vue de la carte est conservée pendant la session
        if (!vueBatiments) {
          try {
            const v = JSON.parse(sessionStorage.getItem('observatoire-vue-carte') || 'null');
            if (v && Number.isFinite(v.zoom) && Number.isFinite(v.lng) && Number.isFinite(v.lat)) vueBatiments = v;
          } catch (e) {}
        }

        if (vueBatiments && Number.isFinite(vueBatiments.zoom)) {
          map.jumpTo({
            center: [vueBatiments.lng, vueBatiments.lat],
            zoom: vueBatiments.zoom,
            pitch: vueBatiments.pitch || 0,
            bearing: vueBatiments.bearing || 0
          });
          window.vueBatimentsARestaurer = vueBatiments.bat !== false;   // réactive les bâtiments 3D s'ils l'étaient
        } else {
          map.fitBounds(
            CFG.emprise,
            {
              padding: { top: 64, bottom: 32, left: 24, right: 70 },
              duration: 0
            }
          );
          // Les noms de communes s'affichent à partir du zoom 9,4.
          if (map.getZoom() < 9.5) {
            map.jumpTo({ center: map.getCenter(), zoom: 9.5 });
          }
        }

        // Fonds raster IGN (Plan IGN + Orthophotos) chargés à la demande par MapLibre
        map.addSource('raster-planign', {
          type: 'raster',
          tiles: [
            `https://data.geopf.fr/wmts?SERVICE=WMTS&style=${sourcePlanIGN.style}&VERSION=1.0.0&REQUEST=GetTile&format=${sourcePlanIGN.format}&layer=${sourcePlanIGN.layer}&tilematrixset=PM&TileMatrix={z}&TileCol={x}&TileRow={y}`
          ],
          tileSize: 256,
          attribution: '© <a href="https://www.ign.fr/">IGN</a>',
          minzoom: 0,
          maxzoom: 19
        });

        map.addSource('raster-ortho', {
          type: 'raster',
          tiles: [
            `https://data.geopf.fr/wmts?SERVICE=WMTS&style=${sourceOrtho.style}&VERSION=1.0.0&REQUEST=GetTile&format=${sourceOrtho.format}&layer=${sourceOrtho.layer}&tilematrixset=PM&TileMatrix={z}&TileCol={x}&TileRow={y}`
          ],
          tileSize: 256,
          attribution: '© <a href="https://www.ign.fr/">IGN</a>',
          minzoom: 0,
          maxzoom: 20
        });

        map.addLayer({
          id: 'planIGN',
          type: 'raster',
          source: 'raster-planign',
          layout: { visibility: 'none' }
        }, avantEtiquettes);

        map.addLayer({
          id: 'orthoIGN',
          type: 'raster',
          source: 'raster-ortho',
          layout: { visibility: 'none' }
        }, avantEtiquettes);

        map.addSource('raster-osm', {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          minzoom: 0,
          maxzoom: 19
        });

        map.addLayer({
          id: 'osm',
          type: 'raster',
          source: 'raster-osm',
          layout: { visibility: 'visible' }
        }, avantEtiquettes);

        function couleurHabitation() { return CarteOutils.expressionCouleur(CLASSES_INDICATEUR); }

        function formatHabitation(v) {
          if (typeof cfgCourante.format === 'function') return cfgCourante.format(v);
          const cls = CLASSES_INDICATEUR.find(c => c.match(v));
          if (cls && (cls.categorie || cls.id === "zero")) return cls.label;
          return CarteOutils.formatSeuils(v);
        }

        function contourCouleur() {
          return cfgCourante.categorique
            ? 'rgba(255, 255, 255, 0.88)'
            : ['case', ['<=', ['coalesce', ['to-number', ['get', CHAMP_INDICATEUR], 0], 0], 0],
                'rgba(148, 163, 184, 0.52)', 'rgba(255, 255, 255, 0.88)'];
        }

        const BASE_OPACITY_INDICATEUR = 0.80;
        let opciteIndicateur = BASE_OPACITY_INDICATEUR;
        let classeActiveId = null;

        function expressionOpaciteIndicateur() {
          const cls = CLASSES_INDICATEUR.find(c => c.id === classeActiveId);
          if (!cls) return opciteIndicateur;
          return ['case', cls.filter, Math.min(0.95, opciteIndicateur + 0.12), 0.10];
        }
        
        // Hauteur unique pour toutes les couches de bâtiments :
        // hauteur réelle, sinon nombre d'étages x 3 m + 1 m, sinon 6 m.
        const HAUTEUR_BATI = ['case',
          ['>', ['to-number', ['get', 'hauteur'], 0], 0], ['to-number', ['get', 'hauteur']],
          ['>', ['to-number', ['get', 'nb_etages'], 0], 0],
            ['+', ['*', ['to-number', ['get', 'nb_etages']], 3], 1],
          6
        ];

        // Les bâtiments « poussent » entre les zooms 14,2 et 14,8
        const hauteurAnimee = (h) =>
          ['interpolate', ['linear'], ['zoom'], 14.2, 0, 14.8, h];

        const layersData = [
          { group: 'Périmètres de gestion',     lazyGeojson: R('layers/bassin_vienne.geojson'),  type: 'fill', remplirContour: true, id: 'bassinvienneLayer',  color: '#15803d', outlineColor: '#166534', opacity: 0.28, layout: { visibility: 'none' } },
          { group: 'Périmètres de gestion',     lazyGeojson: R('layers/perimetre_papi.geojson'), type: 'fill', id: 'perimetrepapiLayer', color: '#0f172a', outlineColor: '#0f172a', opacity: 0.16, layout: { visibility: 'none' } },
          {
            data: indicateursGeojson,
            type: 'fill',
            id: INDIC,
            opacity: BASE_OPACITY_INDICATEUR,
            outlineColor: 'rgba(255,255,255,0)',
            dynamicColor: { property: CHAMP_INDICATEUR },
            layout: { visibility: 'visible' }
          },
          {
            group: 'Hydrographie & aléas',
            aleaMode: 'debordement',
            pmtiles: true,
            source: 'zoneinondable',
            url: R('layers/zx_ppri_azi_cartino2d.pmtiles.gz'),
            sourceLayer: 'data.zx_ppri_azi_cartino2d',
            type: 'fill',
            id: 'zoneinondableLayer',
            color: '#0284c7',
            outlineColor: '#0369a1',
            opacity: 0.36,
            layout: { visibility: modeCourant === 'debordement' ? 'visible' : 'none' }
          },
          {
            group: 'Hydrographie & aléas',
            aleaMode: 'ruissellement',
            pmtiles: true,
            source: 'ruissellementexzeco',
            url: R('layers/zx_ruissellement_cartino2d.pmtiles.gz'),
            sourceLayer: 'data.zx_ruissellement_cartino2d',
            type: 'fill',
            id: 'ruissellementexzecoLayer',
            color: '#06b6d4',
            outlineColor: '#0e7490',
            opacity: 0.40,
            layout: { visibility: modeCourant === 'ruissellement' ? 'visible' : 'none' }
          },
          {
            group: 'Hydrographie & aléas',
            pmtiles: true,
            source: 'coursdeau',
            url: R('layers/coursdeau_perimetre_papi_vc.pmtiles.gz'),
            sourceLayer: 'coursdeau_perimetre_papi_vc',
            type: 'line',
            id: 'coursdeauLayer',
            color: '#2b7bb9',
            round: true,
            width: ['interpolate', ['linear'], ['zoom'], 7, 0.45, 10, 0.95, 13, 1.8, 16, 2.8],
            opacity: ['interpolate', ['linear'], ['zoom'], 7, 0.48, 10, 0.72, 13, 0.9],
            layout: { visibility: 'visible' }
          },
          {
            pmtiles: true,
            source: 'parcelles',
            url: R('layers/parcelles.pmtiles.gz'),
            sourceLayer: 'parcelles',
            type: 'fill',
            id: 'parcellesLayer',
            color: '#64748b',
            opacity: 0.25,
            layout: { visibility: 'none' }
          },
          {
            group: 'Enjeux bâtis',
            pmtiles: true,
            source: 'batiments',
            url: R('layers/batiments_perim_papi.pmtiles.gz'),
            sourceLayer: 'data.batiments_perim_papi',
            type: 'fill-extrusion',
            id: 'batimentsLayer',
            opacity: 0.92,
            minzoom: 14,
            heightProperty: 'hauteur',
            colorByType: 'usage1',
            layout: { visibility: 'none' }
          }
        ].filter(l => (l.id !== 'batimentsLayer' || BATI) && (!l.aleaMode || CONFIG_MODES[l.aleaMode]));

        /* ============================================================
               LÉGENDE INTERACTIVE (filtrage par classe + opacité)
            ============================================================ */
        const legendStack = document.createElement("div");
        legendStack.className = "legend-stack";
        map.getContainer().appendChild(legendStack);

        const legend = document.createElement("div");
        legend.id = "legend";
        legend.className = "map-legend";
        legend.innerHTML = `
          <div class="legend-kicker">${cfgCourante.kicker}</div>
          <div class="legend-head">
            <span class="legend-title">${NOM_INDICATEUR}</span>
            <button type="button" class="legend-toggle-btn" title="Replier ou déplier la légende" aria-label="Replier la légende">
              <i class="bi bi-chevron-down"></i>
            </button>
          </div>
          <div class="legend-live">
            <span class="legend-live-swatch" style="background:#f38443"></span>
            <span class="legend-live-text">${resumeDefautHtml}</span>
          </div>
          <div class="legend-CollapseBody">
            <div class="legend-subbar">
              <span class="legend-hint">Filtrer par classe</span>
              <button type="button" class="legend-reset" style="display:none">Tout voir</button>
            </div>
            <div class="legend-rows">
              ${CLASSES_INDICATEUR.map(c => `
                <button type="button" class="legend-row" data-classe="${c.id}">
                  <span class="legend-swatch" style="background:${c.color}"></span>
                  <span class="legend-row-label">${c.label}</span>
                  <span class="legend-row-count">${statsIndicateur.parClasse[c.id]}</span>
                </button>
              `).join('')}
            </div>
            <div class="legend-opacity">
              <label for="legend-opacity-range">Opacité</label>
              <input id="legend-opacity-range" type="range" min="20" max="95" step="5" value="${Math.round(BASE_OPACITY_INDICATEUR * 100)}">
              <span class="legend-opacity-val">${Math.round(BASE_OPACITY_INDICATEUR * 100)} %</span>
            </div>
          </div>
        `;
        legendStack.appendChild(legend);

        // Fondu en bas de la pile de légendes quand elle déborde (défilement sans barre visible)
        const majFonduLegendes = () => {
          const reste = legendStack.scrollHeight - legendStack.clientHeight - legendStack.scrollTop;
          legendStack.classList.toggle('a-suite', reste > 4);
        };
        legendStack.addEventListener('scroll', majFonduLegendes, { passive: true });
        if (window.ResizeObserver) new ResizeObserver(majFonduLegendes).observe(legendStack);
        window.addEventListener('resize', majFonduLegendes);
        map.on('idle', majFonduLegendes);

        // Légende distincte pour les éléments impactés par l'aléa (affichée avec la loupe)
        let enjeuxLegend = null;
        if (CFG.enjeuxPonctuels) {
          const E = CFG.enjeuxPonctuels;
          const rond = E.lignes ? '2px' : (E.polygones ? '3px' : '50%');
          const ligne = (cls, couleur, libelle, nb) => `
            <div class="legend-ponctuel ${cls}" style="display:flex;align-items:center;gap:8px;padding:4px 6px;font-size:13px">
              <span class="legend-swatch" style="background:${couleur};border-radius:${rond}"></span>
              <span class="legend-row-label">${libelle}</span>
              <span class="legend-row-count ${cls}-nb"></span>
            </div>`;
          enjeuxLegend = document.createElement('div');
          enjeuxLegend.id = 'enjeux-legend';
          enjeuxLegend.className = 'map-legend';
          enjeuxLegend.style.display = 'none';
          enjeuxLegend.innerHTML = `
            <div class="legend-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span class="legend-layer-title">Éléments impactés par l’aléa</span>
              <button type="button" class="legend-toggle-btn" title="Replier ou déplier" aria-label="Replier la légende des éléments impactés"><i class="bi bi-chevron-down"></i></button>
            </div>
            <div class="legend-CollapseBody">
              ${ligne('legend-ponctuel-ligne', E.couleurPar ? 'transparent' : (E.couleur || '#1e3a8a'), E.libelleLegende || E.titre, '')}
              ${E.toutesUrl && (!E.couleurPar || E.toutesGris) ? ligne('legend-toutes', E.toutesCouleur || '#94a3b8', E.toutesLegende || 'Autres éléments recensés', '') : ''}
              ${E.couleurPar ? `
              <div class="legend-hint" style="margin:6px 0 2px;font-size:12px;font-weight:600">${E.couleurPar.titre || 'Catégories'}</div>
              <div class="legend-categories" style="display:grid;max-height:112px;overflow-y:auto;grid-template-columns:1fr 1fr;gap:1px 10px;font-size:11.5px">
                ${E.couleurPar.legende.map(([c, l]) => `<div style="display:flex;align-items:center;gap:6px;min-width:0"><span class="legend-swatch" style="background:${c};width:11px;height:11px;flex:0 0 auto;border:1px solid rgba(0,0,0,.25)"></span><span style="line-height:1.2">${l}</span></div>`).join('')}
              </div>` : ''}
            </div>`;
          legendStack.appendChild(enjeuxLegend);
          const cats = enjeuxLegend.querySelector('.legend-categories');
          if (cats) {   // liste de catégories : défilement interne, sans barre visible, avec fondu en bas
            const maj = () => cats.classList.toggle('a-suite', cats.scrollHeight - cats.scrollTop - cats.clientHeight > 6);
            cats.addEventListener('scroll', maj, { passive: true });
            if (window.ResizeObserver) new ResizeObserver(maj).observe(cats);
            setTimeout(maj, 300);
          }
          if (E.couleurPar) {   // pastille « contour » pour les éléments impactés
            const sw = enjeuxLegend.querySelector('.legend-ponctuel-ligne .legend-swatch');
            if (sw) { sw.style.background = 'transparent'; sw.style.border = `2px solid ${E.contourImpacte || E.couleur || '#6d28d9'}`; }
          }
          const btnE = enjeuxLegend.querySelector('.legend-toggle-btn');
          btnE.addEventListener('click', () => {
            const repli = enjeuxLegend.classList.toggle('is-collapsed');
            btnE.innerHTML = repli ? '<i class="bi bi-chevron-up"></i>' : '<i class="bi bi-chevron-down"></i>';
          });
        }
        titreSwatch = legend.querySelector('.legend-live-swatch');
        titreLiveText = legend.querySelector('.legend-live-text');

        const legendToggleBtn = legend.querySelector('.legend-toggle-btn');
        legendToggleBtn.addEventListener('click', () => {
          const repli = legend.classList.toggle('is-collapsed');
          legendToggleBtn.innerHTML = repli ? '<i class="bi bi-chevron-up"></i>' : '<i class="bi bi-chevron-down"></i>';
        });

        const legendResetBtn = legend.querySelector('.legend-reset');
        const legendRowBtns = legend.querySelectorAll('.legend-row');
        const opacityRange = legend.querySelector('#legend-opacity-range');
        const opacityVal = legend.querySelector('.legend-opacity-val');

        function appliquerFiltreClasse(id) {
          classeActiveId = (classeActiveId === id) ? null : id;
          legendResetBtn.style.display = classeActiveId ? 'inline-block' : 'none';
          legendRowBtns.forEach(btn => {
            const actif = btn.dataset.classe === classeActiveId;
            btn.classList.toggle('is-active', actif);
            btn.classList.toggle('is-dimmed', !!classeActiveId && !actif);
          });
          if (map.getLayer(INDIC)) {
            map.setPaintProperty(INDIC, 'fill-opacity', expressionOpaciteIndicateur());
          }
        }

        legendRowBtns.forEach(btn => {
          btn.addEventListener('click', () => appliquerFiltreClasse(btn.dataset.classe));
        });
        legendResetBtn.addEventListener('click', () => appliquerFiltreClasse(null));

        opacityRange.addEventListener('input', () => {
          opciteIndicateur = Number(opacityRange.value) / 100;
          opacityVal.textContent = `${opacityRange.value} %`;
          if (map.getLayer(INDIC)) {
            map.setPaintProperty(INDIC, 'fill-opacity', expressionOpaciteIndicateur());
          }
        });

        const COULEURS_USAGE = [
          ['Résidentiel', '#f97316'],
          ['Commercial et services', '#0284c7'],
          ['Industriel', '#92400e'],
          ['Agricole', '#65a30d'],
          ['Annexe', '#8b5cf6'],
          ['Religieux', '#db2777'],
          ['Sportif', '#059669'],
          ['Indifférencié', '#64748b']
        ];
        const COULEURS_BATIMENTS = ['match', ['get', 'usage1'], ...COULEURS_USAGE.flat(), '#94a3b8'];
        const GRIS_BATIMENTS = '#dde3ea';

        function lignesLegende(couples) {
          return couples.map(([c, l]) => `
            <div class="legend-row" style="cursor:default">
              <span class="legend-swatch" style="background:${c}"></span>
              <span class="legend-row-label">${l}</span>
            </div>`).join('');
        }

        const batimentLegend = document.createElement("div");
        batimentLegend.id = "batiment-legend";
        batimentLegend.className = "map-legend";
        batimentLegend.style.display = "none";
        legendStack.appendChild(batimentLegend);

        function blocCouche(id, titre, couleur, pourcent) {
          return `
            <section class="legend-layer" data-legende="${id}">
              <div class="legend-head">
                <span class="legend-layer-title"><span class="legend-swatch" style="background:${couleur};display:inline-block;vertical-align:-2px;margin-right:6px"></span>${titre}</span>
                <button type="button" class="legend-toggle-btn" data-replier="${id}" title="Replier ou déplier" aria-label="Replier ${titre}">
                  <i class="bi bi-chevron-down"></i>
                </button>
              </div>
              <div class="legend-layer-body">
                <div class="legend-opacity">
                  <label for="opacite-${id}">Opacité</label>
                  <input id="opacite-${id}" type="range" min="5" max="95" step="5" value="${pourcent}" data-opacite="${id}">
                  <span class="legend-opacity-val" data-opacite-val="${id}">${pourcent} %</span>
                  <button type="button" class="legend-eye" data-oeil="${id}" title="Masquer la couche" aria-label="Afficher ou masquer ${titre}">
                    <i class="bi bi-eye"></i>
                  </button>
                </div>
              </div>
            </section>`;
        }

        batimentLegend.innerHTML = `
          <div class="legend-CollapseBody">
            ${BATI ? `            <section class="legend-layer" data-legende="batiments" style="border-top:0;margin-top:0;padding-top:2px">
              <div class="legend-head">
                <span class="legend-layer-title">Bâtiments BD TOPO &copy; IGN</span>
                <button type="button" class="legend-toggle-btn" data-replier="batiments" title="Replier ou déplier" aria-label="Replier les bâtiments">
                  <i class="bi bi-chevron-down"></i>
                </button>
              </div>
              <div class="legend-layer-body">
                <div class="legend-rows" data-usages="couleurs">${lignesLegende(COULEURS_USAGE.map(([l, c]) => [c, l]))}</div>
                <div class="legend-rows" data-usages="gris" style="display:none">${lignesLegende([[GRIS_BATIMENTS, 'Autres bâtiments']])}</div>
                <div class="legend-opacity">
                  <label for="opacite-batiments">Opacité</label>
                  <input id="opacite-batiments" type="range" min="5" max="95" step="5" value="92" data-opacite="batiments">
                  <span class="legend-opacity-val" data-opacite-val="batiments">92 %</span>
                </div>
              </div>
            </section>` : ''}
            ${blocCouche('bassinvienneLayer', 'Bassin de la Vienne', '#15803d', 28)}
            ${blocCouche('perimetrepapiLayer', 'Périmètre du PAPI', '#0f172a', 16)}
            ${blocCouche('zoneinondableLayer', 'Zone inondable centennale', '#0284c7', 36)}
            ${blocCouche('ruissellementexzecoLayer', 'Axe de ruissellement', '#06b6d4', 40)}
            ${blocCouche('coursdeauLayer', 'Réseau hydrographique', '#2b7bb9', 80)}
          </div>`;

        batimentLegend.querySelectorAll('[data-replier]').forEach(btn => {
          btn.addEventListener('click', () => {
            const cible = btn.dataset.replier === 'ensemble'
              ? batimentLegend
              : batimentLegend.querySelector(`[data-legende="${btn.dataset.replier}"]`);
            const repli = cible.classList.toggle('is-collapsed');
            btn.innerHTML = repli ? '<i class="bi bi-chevron-up"></i>' : '<i class="bi bi-chevron-down"></i>';
          });
        });

        function appliquerOpacitePerimetre(id, valeur) {
          const couche = layersData.find(l => l.id === id);
          if (couche) couche.opacity = valeur;
          if (!map.getLayer(id)) return;
          const prop = map.getLayer(id).type === 'line' ? 'line-opacity' : 'fill-opacity';
          map.setPaintProperty(id, prop, valeur);
        }

        batimentLegend.querySelectorAll('[data-opacite]').forEach(range => {
          range.addEventListener('input', () => {
            const valeur = Number(range.value) / 100;
            batimentLegend.querySelector(`[data-opacite-val="${range.dataset.opacite}"]`).textContent = `${range.value} %`;
            if (range.dataset.opacite === 'batiments') appliquerOpaciteBatiments(valeur);
            else appliquerOpacitePerimetre(range.dataset.opacite, valeur);
          });
        });

        const legendesConservees = new Set();
        let conserverLegendeMasquee = null;

        batimentLegend.querySelectorAll('[data-oeil]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.oeil;
            const visible = !coucheAffichee(id);
            if (!visible) conserverLegendeMasquee = id;
            legendesConservees.add(id);
            const checkbox = layersListDiv.querySelector('#' + id);
            if (checkbox && !checkbox.disabled) {
              checkbox.checked = visible;
              checkbox.dispatchEvent(new Event('change'));
              return;
            }
            toggleLayerVisibility(id, visible);
          });
        });

        if (window.matchMedia('(max-width: 1200px), (max-height: 860px)').matches) {
          legend.classList.add('is-collapsed');
          legendToggleBtn.innerHTML = '<i class="bi bi-chevron-up"></i>';
          batimentLegend.querySelectorAll('.legend-layer').forEach(section => {
            section.classList.add('is-collapsed');
            const btn = section.querySelector('.legend-toggle-btn');
            if (btn) btn.innerHTML = '<i class="bi bi-chevron-up"></i>';
          });
        }

        function ecrireLegendeBatiments(mode) {
          const gris = batimentLegend.querySelector('[data-usages="gris"]');
          if (gris) gris.style.display = mode === 'alea' ? '' : 'none';
        }
        ecrireLegendeBatiments('general');

        function updateLegendVisibility() {
          if (!map.getLayer(INDIC)) return;
          const visibility = map.getLayoutProperty(INDIC, "visibility");
          legend.style.display = (visibility === "none") ? "none" : "block";
        }

        // Les couches de bâtiments d'aléa sont gardées en mémoire par mode
        // pour éviter tout rechargement lors d'une bascule débordement ↔ ruissellement.
        const etatAleaBatiments = {
          debordement: {
            gj: null, ids: [], promesse: null,
            sourceId: 'batimentsAlea_debordement',
            baseLayerId: 'batimentsAleaBase_debordement',
            layerId: 'batimentsAleaLayer_debordement'
          },
          ruissellement: {
            gj: null, ids: [], promesse: null,
            sourceId: 'batimentsAlea_ruissellement',
            baseLayerId: 'batimentsAleaBase_ruissellement',
            layerId: 'batimentsAleaLayer_ruissellement'
          }
        };

        function indicateurVisible() {
          if (!map.getLayer(INDIC)) return true;
          return map.getLayoutProperty(INDIC, 'visibility') !== 'none';
        }

        // Deux commandes distinctes :
        //  - la case « Bâtiments » de la liste des couches : bâtiments colorés par usage + légende, sans aléa ;
        //  - la loupe : éléments impactés par l'aléa (bâtiments grisés/colorés, aléa, points), état `loupeActive`.
        // Mode « sansBatiments » : la loupe n'affiche que les aplats d'éléments impactés (pas de 3D).
        const SANS_BAT = !!(CFG.enjeuxPonctuels && CFG.enjeuxPonctuels.sansBatiments);
        let loupeActive = false;
        function batimentsVisibles() {      // vrai quand la loupe est active
          return loupeActive;
        }

        function chargerAleaMode(mode) {
          const etat = etatAleaBatiments[mode];
          if (etat.gj) return Promise.resolve(etat.gj);
          if (etat.promesse) return etat.promesse;
          etat.promesse = fetch(R(CONFIG_MODES[mode].batimentsAleaUrl))
            .then(r => {
              if (!r.ok) throw new Error('Couche des bâtiments en zone inondable introuvable');
              return r.json();
            })
            .then(gj => {
              etat.gj = gj;
              etat.ids = [...new Set(
                (gj.features || []).map(f => f.properties?.id_bat).filter(Boolean)
              )];
              return gj;
            });
          return etat.promesse;
        }

        async function assurerCoucheAleaMode(mode) {
          const etat = etatAleaBatiments[mode];
          if (map.getLayer(etat.layerId)) return etat;
          const gj = await chargerAleaMode(mode);
          if (!map.getSource(etat.sourceId)) {
            map.addSource(etat.sourceId, { type: 'geojson', data: gj, maxzoom: 16, generateId: true });
          }
          if (!map.getLayer(etat.baseLayerId)) {
            map.addLayer({
              id: etat.baseLayerId,
              type: 'line',
              source: etat.sourceId,
              minzoom: 14.5,
              layout: { visibility: 'none', 'line-join': 'round' },
              paint: {
                'line-color': 'rgba(15, 23, 42, 0.38)',
                'line-width': ['interpolate', ['linear'], ['zoom'], 14.5, 0.7, 17, 1.6],
                'line-blur': 0.4
              }
            });
          }
          if (!map.getLayer(etat.layerId)) {
            map.addLayer({
              id: etat.layerId,
              type: 'fill-extrusion',
              source: etat.sourceId,
              minzoom: 14,                                   // même seuil que la couche générale
              layout: { visibility: 'none' },
              paint: {
                'fill-extrusion-color': ['case',
                  ['boolean', ['feature-state', 'hover'], false], '#facc15',   // bâtiment survolé
                  CFG.batimentsCouleurImpactes                                   // option : bâtiments impactés d'une couleur unique (ex. rouge)
                    || ['match', ['get', 'usage1'], ...COULEURS_USAGE.flat(), '#64748b']
                ],
                'fill-extrusion-height': hauteurAnimee(HAUTEUR_BATI),
                'fill-extrusion-base': 0,
                'fill-extrusion-opacity': opaciteBatiments,
                'fill-extrusion-vertical-gradient': true
              }
            });
            brancherPopupBatiment(etat.layerId);
          }
          // Précharge en tâche de fond l'autre mode pour que le switch soit immédiat
          const autreMode = mode === 'debordement' ? 'ruissellement' : 'debordement';
          if (!etatAleaBatiments[autreMode].promesse && CONFIG_MODES[autreMode] && CONFIG_MODES[autreMode].batimentsAleaUrl) {
            setTimeout(() => { chargerAleaMode(autreMode).catch(() => {}); }, 1200);
          }
          return etat;
        }

        let opaciteBatiments = 0.92;

        function appliquerOpaciteBatiments(valeur) {
          opaciteBatiments = valeur;
          const couche = layersData.find(l => l.id === 'batimentsLayer');
          if (couche) couche.opacity = valeur;
          const ids = ['batimentsLayer', ...Object.values(etatAleaBatiments).map(e => e.layerId)];
          ids.forEach(id => {
            if (map.getLayer(id) && map.getLayer(id).type === 'fill-extrusion') {
              map.setPaintProperty(id, 'fill-extrusion-opacity', valeur);
            }
          });
        }

        let modeAleaApplique = null;

        /* ---------- Enjeux ponctuels (ex. supermarchés) : points affichés avec l'indicateur ----------
           Activé par CFG.enjeuxPonctuels = { titre, couleur, libelleLegende, popup(p, ligne) }
           et, dans chaque mode, batimentsAleaUrl pointant vers un GeoJSON de points. */
        const PTS = CFG.enjeuxPonctuels || null;
        const etatPoints = { debordement: { gj: null }, ruissellement: { gj: null } };
        let popupPoint = null;

        /* ---------- Reprojection : certaines couches sont livrées en Lambert-93 (EPSG:2154) ---------- */
        function versWGS84(gj) {
          const crs = gj && gj.crs && gj.crs.properties && gj.crs.properties.name || '';
          if (!/2154/.test(crs)) return gj;
          const a = 6378137, e = 0.0818191910428158, rad = Math.PI / 180;
          const m = (f) => Math.cos(f) / Math.sqrt(1 - e * e * Math.sin(f) ** 2);
          const t = (f) => Math.tan(Math.PI / 4 - f / 2) / Math.pow((1 - e * Math.sin(f)) / (1 + e * Math.sin(f)), e / 2);
          const f0 = 46.5 * rad, f1 = 44 * rad, f2 = 49 * rad, l0 = 3 * rad;
          const n = Math.log(m(f1) / m(f2)) / Math.log(t(f1) / t(f2));
          const F = m(f1) / (n * Math.pow(t(f1), n));
          const r0 = a * F * Math.pow(t(f0), n);
          const conv = ([x, y]) => {
            const dx = x - 700000, dy = r0 - (y - 6600000);
            const R = Math.sqrt(dx * dx + dy * dy), g = Math.atan2(dx, dy);
            const tt = Math.pow(R / (a * F), 1 / n);
            let f = Math.PI / 2 - 2 * Math.atan(tt);
            for (let i = 0; i < 6; i++) f = Math.PI / 2 - 2 * Math.atan(tt * Math.pow((1 - e * Math.sin(f)) / (1 + e * Math.sin(f)), e / 2));
            return [(g / n + l0) / rad, f / rad];
          };
          const rec = (c) => typeof c[0] === 'number' ? conv(c) : c.map(rec);
          const out = Object.assign({}, gj, { features: gj.features.map(ft => Object.assign({}, ft, { geometry: ft.geometry && Object.assign({}, ft.geometry, { coordinates: rec(ft.geometry.coordinates) }) })) });
          delete out.crs;
          return out;
        }

        /* Couleur des éléments : unie, ou par catégorie (ex. groupe de culture du RPG) via `couleurPar` */
        function couleurElements(defaut) {
          const C = PTS && PTS.couleurPar;
          if (!C) return defaut;
          const paires = Object.entries(C.palette).flat();
          return ['match', ['to-string', ['get', C.champ]], ...paires, defaut];
        }

        /* Source vectorielle PMTiles (couches volumineuses) : identifiant promu pour l'état de survol */
        const estPmtiles = (u) => /\.pmtiles(\.gz)?$/.test(u || '');
        function ajouterSourceVecteur(srcId, url) {
          if (map.getSource(srcId)) return;
          map.addSource(srcId, { type: 'vector', url: `pmtiles://${new URL(R(url), window.location.href).href}`, promoteId: (PTS && PTS.promoteId) || 'id_parcel' });
        }
        function brancherSurvol(lyrId, srcId, sourceLayer) {
          let survole = null;
          const cible = (id) => sourceLayer ? { source: srcId, sourceLayer, id } : { source: srcId, id };
          map.on('mouseenter', lyrId, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mousemove', lyrId, (e) => {
            const f = e.features && e.features[0];
            if (!f || f.id === undefined || f.id === survole) return;
            if (survole !== null) map.setFeatureState(cible(survole), { hover: false });
            survole = f.id; map.setFeatureState(cible(survole), { hover: true });
          });
          map.on('mouseleave', lyrId, () => {
            map.getCanvas().style.cursor = '';
            if (survole !== null) map.setFeatureState(cible(survole), { hover: false });
            survole = null;
          });
        }

        async function assurerPointsMode(mode) {
          const url = CONFIG_MODES[mode] && CONFIG_MODES[mode].batimentsAleaUrl;
          if (!url) return false;
          const srcId = 'enjeuxPts_' + mode, lyrId = 'enjeuxPtsLayer_' + mode;
          if (map.getLayer(lyrId)) return true;
          const vect = estPmtiles(url);
          const sourceLayer = vect ? (PTS.sourceLayers || {})[mode] : undefined;
          if (vect) ajouterSourceVecteur(srcId, url);
          else {
            if (!etatPoints[mode].gj) {
              const r = await fetch(R(url));
              if (!r.ok) throw new Error('Couche des enjeux ponctuels introuvable : ' + url);
              etatPoints[mode].gj = versWGS84(await r.json());
            }
            if (!map.getSource(srcId)) map.addSource(srcId, { type: 'geojson', data: etatPoints[mode].gj, generateId: true });
          }
          const couleur = PTS.couleur || '#1e3a8a';
          if (PTS.polygones) await assurerToutes();
          map.addLayer(PTS.lignes ? {                       // tronçons linéaires (routes, voies ferrées…)
            id: lyrId, type: 'line', source: srcId, ...(sourceLayer ? { 'source-layer': sourceLayer } : {}),
            layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#facc15', couleurElements(couleur)],
              'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.2, 12, 2.4, 16, 5, 19, 9],
              'line-opacity': PTS.opacite != null ? PTS.opacite : 0.95
            }
          } : PTS.polygones ? {
            id: lyrId, type: 'fill', source: srcId, ...(sourceLayer ? { 'source-layer': sourceLayer } : {}), layout: { visibility: 'none' },
            paint: {
              'fill-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#facc15', couleurElements(couleur)],
              'fill-opacity': PTS.opacite != null ? PTS.opacite : (PTS.couleurPar ? 0.95 : 0.9), 'fill-outline-color': '#ffffff'
            }
          } : {
            id: lyrId, type: 'circle', source: srcId, layout: { visibility: 'none' },
            paint: {
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 5, 12, 8, 16, 12],
              'circle-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#facc15', couleurElements(couleur)],
              'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2, 'circle-opacity': 0.95
            }
          });
          if (PTS.polygones && PTS.contourImpacte) {      // contour distinctif des éléments impactés
            map.addLayer({
              id: lyrId + '_ligne', type: 'line', source: srcId, ...(sourceLayer ? { 'source-layer': sourceLayer } : {}),
              layout: { visibility: 'none' }, paint: { 'line-color': PTS.contourImpacte, 'line-width': 1.8 }
            });
          }
          brancherSurvol(lyrId, srcId, sourceLayer);
          brancherPopupPoint(lyrId, couleur, 'En zone inondable', PTS.titre || 'Enjeu');
          return true;
        }

        function brancherPopupPoint(lyrId, couleur, sousTitre, titre) {
          map.on('click', lyrId, (e) => {
            const p = e.features[0].properties;
            const ligne = (lib, val) => `<div class="popup-bat-row"><span>${lib}</span><strong>${val}</strong></div>`;
            if (popupPoint) popupPoint.remove();
            const el = document.createElement('div');
            el.className = 'popup-compact';
            el.innerHTML = `
              <div class="popup-compact-head">
                <span class="legend-swatch" style="background:${couleur};width:14px;height:14px;border-radius:50%"></span>
                <div>
                  <h3 class="popup-compact-title">${titre}</h3>
                  <div class="popup-compact-sub">${sousTitre}</div>
                </div>
              </div>
              <div class="popup-compact-body popup-bat-list">${typeof PTS.popup === 'function' ? PTS.popup(p, ligne) : ''}</div>`;
            popupPoint = new maplibregl.Popup({ closeButton: true, offset: 12 }).setLngLat(e.lngLat).setDOMContent(el).addTo(map);
            popupPoint.on('close', () => { popupPoint = null; });
          });
        }

        /* Couche générale des éléments recensés (ex. toutes les installations), en gris sous les éléments impactés */
        const etatToutes = { gj: null, promesse: null };
        function assurerToutes() {
          if (!PTS.toutesUrl) return Promise.resolve();
          if (map.getLayer('enjeuxToutesLayer')) return Promise.resolve();
          if (etatToutes.promesse) return etatToutes.promesse;
          etatToutes.promesse = (async () => {
            const vect = estPmtiles(PTS.toutesUrl);
            if (vect) ajouterSourceVecteur('enjeuxToutes', PTS.toutesUrl);
            else {
              const r = await fetch(R(PTS.toutesUrl));
              if (!r.ok) throw new Error('Couche introuvable : ' + PTS.toutesUrl);
              etatToutes.gj = versWGS84(await r.json());
              if (map.getLayer('enjeuxToutesLayer')) return;
              map.addSource('enjeuxToutes', { type: 'geojson', data: etatToutes.gj, generateId: true });
            }
            if (map.getLayer('enjeuxToutesLayer')) return;
            map.addLayer({
              id: 'enjeuxToutesLayer', type: 'fill', source: 'enjeuxToutes', ...(vect ? { 'source-layer': PTS.toutesSourceLayer } : {}), layout: { visibility: 'none' },
              paint: {
                'fill-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#facc15', PTS.toutesGris ? (PTS.toutesCouleur || '#94a3b8') : couleurElements(PTS.toutesCouleur || '#94a3b8')],
                'fill-opacity': PTS.opaciteToutes != null ? PTS.opaciteToutes : (PTS.couleurPar ? 0.6 : 0.85), 'fill-outline-color': '#ffffff'
              }
            });
            brancherSurvol('enjeuxToutesLayer', 'enjeuxToutes', vect ? PTS.toutesSourceLayer : undefined);
            brancherPopupPoint('enjeuxToutesLayer', PTS.toutesCouleur || '#94a3b8', PTS.toutesSousTitre || 'Élément recensé', PTS.titre || 'Élément');
          })();
          return etatToutes.promesse;
        }

        /* ---------- Bâtiments impactés par les points ----------
           Les couches de points ne portent pas d'identifiant de bâtiment : on retrouve le bâtiment
           qui contient chaque point (ou le plus proche, à moins de 25 m) parmi les tuiles chargées. */
        const idsImpactes = { debordement: new Set(), ruissellement: new Set() };
        let signatureCouleurBat = null;

        function distancePointBatiment(lon, lat, geom) {
          const k = Math.cos(lat * Math.PI / 180) * 111320, kl = 110574;
          const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
          let best = Infinity;
          for (const poly of polys) {
            const ring = poly[0];
            let dedans = false;
            for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
              const [xi, yi] = ring[i], [xj, yj] = ring[j];
              if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) dedans = !dedans;
              // distance au segment (en mètres)
              const ax = (xi - lon) * k, ay = (yi - lat) * kl, bx = (xj - lon) * k, by = (yj - lat) * kl;
              const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
              const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
              best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
            }
            if (dedans) return 0;
          }
          return best;
        }

        function reperer() {
          if (!map.getLayer('batimentsLayer') || map.getZoom() < 14) return;
          const gj = etatPoints[modeCourant].gj;
          if (!gj) return;
          const bornes = map.getBounds();
          const pts = gj.features.filter(f => bornes.contains(f.geometry.coordinates));
          if (!pts.length) return;
          const bats = map.querySourceFeatures('batiments', { sourceLayer: 'data.batiments_perim_papi' });
          pts.forEach(f => {
            const [lon, lat] = f.geometry.coordinates;
            let meilleur = null, dmin = 25;
            bats.forEach(b => {
              if (!b.properties || b.properties.id_bdt == null) return;
              const d = distancePointBatiment(lon, lat, b.geometry);
              if (d < dmin) { dmin = d; meilleur = b.properties.id_bdt; }
            });
            if (meilleur !== null) idsImpactes[modeCourant].add(meilleur);
          });
        }

        function majBatimentsImpactes(afficher) {
          if (SANS_BAT || !BATI || !map.getLayer('batimentsLayer')) return;
          const actif = batimentsVisibles() && afficher;
          if (actif && !PTS.polygones) reperer();   // polygones : bâtiments tous grisés, seuls les éléments impactés sont colorés
          const ids = [...idsImpactes[modeCourant]];
          const signature = actif ? modeCourant + ':' + ids.length : 'off';
          if (signature === signatureCouleurBat) return;
          signatureCouleurBat = signature;
          map.setPaintProperty('batimentsLayer', 'fill-extrusion-color',
            !actif ? COULEURS_BATIMENTS
              : ids.length ? ['match', ['get', 'id_bdt'], ids, COULEURS_BATIMENTS, GRIS_BATIMENTS]
              : GRIS_BATIMENTS);
          ecrireLegendeBatiments(actif ? 'alea' : 'general');
        }
        if (PTS && BATI) {
          let minuteur = null;
          const planifier = () => { clearTimeout(minuteur); minuteur = setTimeout(() => synchroniserPoints(), 500); };
          map.on('moveend', planifier);
          map.on('sourcedata', (e) => { if (e.sourceId === 'batiments' && e.isSourceLoaded) planifier(); });
        }

        async function synchroniserPoints() {
          majPanneauEnjeux();
          const modeDemande = modeCourant;
          const afficher = batimentsVisibles();   // la loupe pilote les éléments impactés
          if (afficher) {
            try { await assurerPointsMode(modeDemande); } catch (e) { console.error(e); }
          }
          if (modeDemande !== modeCourant) return;
          Object.keys(etatPoints).forEach(m => {
            const id = 'enjeuxPtsLayer_' + m;
            if (!map.getLayer(id)) return;
            const vis = afficher && m === modeCourant ? 'visible' : 'none';
            [id, id + '_ligne'].forEach(i => {
              if (map.getLayer(i) && map.getLayoutProperty(i, 'visibility') !== vis) map.setLayoutProperty(i, 'visibility', vis);
            });
          });
          if (PTS.toutesUrl) {
            if (afficher) { try { await assurerToutes(); } catch (e) { console.error(e); } }
            if (map.getLayer('enjeuxToutesLayer')) {
              const vt = afficher ? 'visible' : 'none';
              if (map.getLayoutProperty('enjeuxToutesLayer', 'visibility') !== vt) map.setLayoutProperty('enjeuxToutesLayer', 'visibility', vt);
            }
            // Les installations impactées sont retirées de la couche générale (pas de superposition)
            const gjm = etatPoints[modeCourant].gj;
            let nbAutres = etatToutes.gj ? etatToutes.gj.features.length : 0;
            if (gjm && etatToutes.gj && map.getLayer('enjeuxToutesLayer')) {
              const cle = (p) => (p.libelle || '') + '|' + (p.type || '');
              const cles = new Set(gjm.features.map(f => cle(f.properties || {})));
              map.setFilter('enjeuxToutesLayer', ['!', ['in', ['concat', ['coalesce', ['get', 'libelle'], ''], '|', ['coalesce', ['get', 'type'], '']], ['literal', [...cles]]]]);
              nbAutres = etatToutes.gj.features.filter(f => !cles.has(cle(f.properties || {}))).length;
            }
            const nbt = enjeuxLegend && enjeuxLegend.querySelector('.legend-toutes-nb');
            if (nbt && etatToutes.gj) nbt.textContent = nbAutres;
          }
          majBatimentsImpactes(afficher);
          const nb = enjeuxLegend && enjeuxLegend.querySelector('.legend-ponctuel-ligne-nb');
          if (enjeuxLegend) enjeuxLegend.style.display = afficher ? 'block' : 'none';
          const gj = etatPoints[modeCourant].gj;
          if (nb) nb.textContent = gj ? gj.features.length : "";
        }

        async function synchroniserBatimentsAlea() {
          if (PTS) return synchroniserPoints();
          const actifs = batimentsVisibles();
          const avecIndicateur = actifs && !!CONFIG_MODES[modeCourant].batimentsAleaUrl;
          const cleEtat = !actifs ? 'off' : (avecIndicateur ? `alea:${modeCourant}` : 'general');
          majPanneauEnjeux();
          if (!map.getLayer('batimentsLayer')) return;
          const etatActif = etatAleaBatiments[modeCourant];
          if (cleEtat === modeAleaApplique && (!avecIndicateur || map.getLayer(etatActif.layerId))) return;

          if (avecIndicateur) {
            map.setPaintProperty('batimentsLayer', 'fill-extrusion-color', GRIS_BATIMENTS);
            map.setPaintProperty('batimentsLayer', 'fill-extrusion-opacity', opaciteBatiments);
            const modeDemande = modeCourant;
            try { await assurerCoucheAleaMode(modeDemande); }
            catch (e) { console.error(e); }
            if (modeDemande !== modeCourant || !batimentsVisibles()) return;
            Object.entries(etatAleaBatiments).forEach(([m, et]) => {
              const vis = m === modeCourant ? 'visible' : 'none';
              if (map.getLayer(et.baseLayerId)) map.setLayoutProperty(et.baseLayerId, 'visibility', vis);
              if (map.getLayer(et.layerId)) map.setLayoutProperty(et.layerId, 'visibility', vis);
            });
            try {
              const filtreExcl = etatActif.ids.length
                ? ['match', ['get', 'id_bdt'], etatActif.ids, false, true]
                : null;
              map.setFilter('batimentsLayer', filtreExcl);
              if (map.getLayer('batimentsLayer-base')) map.setFilter('batimentsLayer-base', filtreExcl);
            } catch (e) { console.error(e); }
            ecrireLegendeBatiments('alea');
          } else {
            map.setFilter('batimentsLayer', null);
            if (map.getLayer('batimentsLayer-base')) map.setFilter('batimentsLayer-base', null);
            map.setPaintProperty('batimentsLayer', 'fill-extrusion-color', COULEURS_BATIMENTS);
            map.setPaintProperty('batimentsLayer', 'fill-extrusion-opacity', opaciteBatiments);
            Object.values(etatAleaBatiments).forEach(et => {
              if (map.getLayer(et.baseLayerId)) map.setLayoutProperty(et.baseLayerId, 'visibility', 'none');
              if (map.getLayer(et.layerId)) map.setLayoutProperty(et.layerId, 'visibility', 'none');
            });
            if (actifs) ecrireLegendeBatiments('general');
          }
          modeAleaApplique = cleEtat;
        }
        window.synchroniserBatimentsAlea = synchroniserBatimentsAlea;
        if (PTS) { map.once('load', () => synchroniserPoints()); }

        function coucheAffichee(id) {
          return !!map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none';
        }

        function majOeilLegende(id) {
          const btn = batimentLegend.querySelector(`[data-oeil="${id}"]`);
          if (!btn) return;
          const visible = coucheAffichee(id);
          btn.classList.toggle('is-off', !visible);
          btn.innerHTML = visible ? '<i class="bi bi-eye"></i>' : '<i class="bi bi-eye-slash"></i>';
          btn.title = visible ? 'Masquer la couche' : 'Afficher la couche';
        }

        function majPanneauEnjeux() {
          const ids = ['bassinvienneLayer', 'perimetrepapiLayer', 'zoneinondableLayer', 'ruissellementexzecoLayer', 'coursdeauLayer'];
          ids.forEach(id => { if (coucheAffichee(id)) legendesConservees.add(id); });
          const montrer = id => {
            const def = layersData.find(l => l.id === id);
            if (def && def.aleaMode && def.aleaMode !== modeCourant) return false;
            return legendesConservees.has(id);
          };
          const visible = { batiments: !!map.getLayer('batimentsLayer') && map.getLayoutProperty('batimentsLayer', 'visibility') !== 'none' };
          ids.forEach(id => { visible[id] = montrer(id); });
          batimentLegend.style.display = Object.values(visible).some(Boolean) ? 'block' : 'none';
          Object.keys(visible).forEach(id => {
            const section = batimentLegend.querySelector(`[data-legende="${id}"]`);
            if (section) section.style.display = visible[id] ? '' : 'none';
            if (id !== 'batiments') majOeilLegende(id);
          });
        }

        function updateBatimentLegendVisibility() {
          majPanneauEnjeux();
          synchroniserBatimentsAlea();
        }

        map.on("idle", () => {
          updateLegendVisibility();
          updateBatimentLegendVisibility();
        });

        /* ===========================================================
            Sources PMTiles enregistrées à la demande (réseau épargné au démarrage)
        =========================================================== */
        function ensurePmtilesSource(sourceName, relativeUrl) {
          if (map.getSource(sourceName)) return;
          const abs = new URL(relativeUrl, window.location.href).href;
          map.addSource(sourceName, {
            type: 'vector',
            url: `pmtiles://${abs}`
          });
        }

        function contourEnSurface(data) {
          if (!data || !data.features) return data;
          return {
            ...data,
            features: data.features.map(ft => {
              const g = ft.geometry;
              if (!g) return ft;
              if (g.type === 'LineString') {
                return { ...ft, geometry: { type: 'Polygon', coordinates: [g.coordinates] } };
              }
              if (g.type === 'MultiLineString') {
                return { ...ft, geometry: { type: 'Polygon', coordinates: g.coordinates } };
              }
              return ft;
            })
          };
        }

        function creerCoucheVectorielle(layer, beforeId) {
          if (map.getLayer(layer.id)) return;

          if (layer.pmtiles) {
            ensurePmtilesSource(layer.source, layer.url);
            const layerConfig = {
              id: layer.id,
              type: layer.type,
              source: layer.source,
              'source-layer': layer.sourceLayer,
              paint: {},
              layout: { ...(layer.layout || {}) }
            };
            if (layer.type === 'fill') {
              layerConfig.paint['fill-color'] = layer.color || '#0284c7';
              layerConfig.paint['fill-opacity'] = layer.opacity ?? 0.4;
              layerConfig.paint['fill-outline-color'] = layer.outlineColor || layer.color || '#0369a1';
            } else if (layer.type === 'line') {
              layerConfig.paint['line-color'] = layer.color || '#0369a1';
              layerConfig.paint['line-opacity'] = layer.opacity ?? 0.85;
              layerConfig.paint['line-width'] = layer.width || 1.5;
              if (layer.round) {
                layerConfig.layout['line-cap'] = 'round';
                layerConfig.layout['line-join'] = 'round';
              }
            } else if (layer.type === 'fill-extrusion') {
              if (!map.getLayer(layer.id + '-base')) {
                map.addLayer({
                  id: layer.id + '-base',
                  type: 'line',
                  source: layer.source,
                  'source-layer': layer.sourceLayer,
                  minzoom: 14.5,
                  layout: { ...(layer.layout || {}), 'line-join': 'round' },
                  paint: {
                    'line-color': 'rgba(15, 23, 42, 0.28)',
                    'line-width': ['interpolate', ['linear'], ['zoom'], 14.5, 0.6, 17, 1.3],
                    'line-blur': 0.4
                  }
                });
              }
              layerConfig.minzoom = layer.minzoom ?? 14;
              layerConfig.paint['fill-extrusion-color'] = layer.colorByType === 'usage1'
                ? COULEURS_BATIMENTS
                : (layer.color || '#94a3b8');
              layerConfig.paint['fill-extrusion-height'] = hauteurAnimee(HAUTEUR_BATI);
              layerConfig.paint['fill-extrusion-base'] = 0;
              layerConfig.paint['fill-extrusion-opacity'] = layer.opacity ?? 0.92;
              layerConfig.paint['fill-extrusion-vertical-gradient'] = true;
            }
            map.addLayer(layerConfig, layer.type === 'fill-extrusion' ? undefined : beforeId);
            return;
          }

          if (!map.getSource(layer.id)) {
            const data = layer.remplirContour ? contourEnSurface(layer.data) : layer.data;
            map.addSource(layer.id, {
              type: 'geojson',
              data
            });
          }

          const layerConfig = {
            id: layer.id,
            type: layer.type,
            source: layer.id,
            paint: {},
            layout: { ...(layer.layout || {}) }
          };

          if (layer.type === 'fill') {
            layerConfig.paint['fill-color'] = layer.dynamicColor
              ? couleurHabitation(layer.dynamicColor.property)
              : (layer.color || '#000000');
            layerConfig.paint['fill-opacity'] = layer.opacity ?? 0.8;
            layerConfig.paint['fill-outline-color'] = layer.outlineColor || 'rgba(255,255,255,0)';
          } else if (layer.type === 'line') {
            layerConfig.paint['line-color'] = layer.color || '#334155';
            layerConfig.paint['line-width'] = layer.width || 1.5;
            layerConfig.layout['line-join'] = 'round';
            layerConfig.layout['line-cap'] = 'round';
          }

          map.addLayer(layerConfig, beforeId);
        }

        // Au chargement initial, on ne monte que les couches visibles par défaut
        layersData.forEach(layer => {
          const visibleDepart = (layer.layout?.visibility ?? 'visible') !== 'none';
          if (visibleDepart) {
            creerCoucheVectorielle(layer, avantEtiquettes);
          }
        });

        // Contours nets des communes + surbrillance instantanée par feature-state
        map.addLayer({
          id: 'indicateur-contour',
          type: 'line',
          source: INDIC,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': contourCouleur(),
            'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.45, 11, 1.1, 14, 1.8]
          }
        }, avantEtiquettes);

        map.addLayer({
          id: 'indicateur-hover',
          type: 'line',
          source: INDIC,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#0f172a',
            'line-width': ['case', ['boolean', ['feature-state', 'hover'], false], 2.7, 0],
            'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.95, 0]
          }
        });

        map.addLayer({
          id: 'indicateurLabels',
          type: 'symbol',
          source: INDIC,
          minzoom: 9.4,
          layout: {
            'text-field': ['get', 'nom'],
            'text-font': ['Noto Sans Regular'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 9.4, 10.5, 12, 12.5, 14, 14.5],
            'text-padding': 5,
            'text-max-width': 8,
            'symbol-sort-key': ['*', -1, ['coalesce', ['to-number', ['get', CHAMP_INDICATEUR], 0], 0]]
          },
          paint: {
            'text-color': '#1e293b',
            'text-halo-color': 'rgba(255,255,255,0.92)',
            'text-halo-width': 1.4,
            'text-halo-blur': 0.2
          }
        });

        window.indicateursContourIds = ['indicateur-contour', 'indicateur-hover', 'indicateurLabels'];

        // ==================== SURVOL FLUIDE + POPUP COMPACTE ====================
        let hoveredCommuneId = null;
        let popupCommuneOuverte = null;
        const logosParNom = new Map();
        fetch(R('layers/logos_index.json'))
          .then(r => r.ok ? r.json() : {})
          .then(index => {
            Object.entries(index).forEach(([cle, chemin]) => logosParNom.set(cle, chemin));
          })
          .catch(() => {});

        function cleLogo(nom) {
          return String(nom || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
        }

        const hoverTip = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          className: 'commune-hover-tip',
          offset: 12,
          maxWidth: '260px'
        });

        function vueBatimentsProche() {
          return map.getZoom() >= 14 && map.getPitch() > 15;
        }

        map.on('mousemove', INDIC, (e) => {
          if (!e.features || !e.features.length) return;
          const feat = e.features[0];
          const fid = feat.id;

          if (fid !== undefined && fid !== hoveredCommuneId) {
            if (hoveredCommuneId !== null) {
              map.setFeatureState({ source: INDIC, id: hoveredCommuneId }, { hover: false });
            }
            hoveredCommuneId = fid;
            map.setFeatureState({ source: INDIC, id: fid }, { hover: true });
            majBandeauCommune(feat.properties);
          }

          map.getCanvas().style.cursor = 'pointer';

          if (vueBatimentsProche()) {
            hoverTip.remove();
            return;
          }

          if (!popupCommuneOuverte) {
            const p = feat.properties;
            const nb = formatHabitation(p[CHAMP_INDICATEUR]);
            const unite = cfgCourante.unite || CFG.unite || '';
            const estNombre = /^[0-9]/.test(nb);
            const labelNb = typeof cfgCourante.survol === 'function'
              ? cfgCourante.survol(p, nb)
              : (estNombre && unite ? `${nb} ${unite}` : nb);
            hoverTip
              .setLngLat(e.lngLat)
              .setHTML(`<div class="hover-tip-name">${p.nom || ''}</div><div class="hover-tip-val">${labelNb}</div>`)
              .addTo(map);
          }
        });

        map.on('mouseleave', INDIC, () => {
          if (hoveredCommuneId !== null) {
            map.setFeatureState({ source: INDIC, id: hoveredCommuneId }, { hover: false });
            hoveredCommuneId = null;
          }
          majBandeauCommune(null);
          hoverTip.remove();
          map.getCanvas().style.cursor = '';
        });

        map.on('click', INDIC, (e) => {
          if (vueBatimentsProche()) return;
          // Un point d'enjeu (supermarché, repère de crue…) sous le clic : sa fenêtre prime sur celle de la commune
          if (CFG.enjeuxPonctuels) {
            const idsPts = [...Object.keys(CONFIG_MODES).map(m => 'enjeuxPtsLayer_' + m), 'enjeuxToutesLayer'].filter(id => map.getLayer(id));
            if (idsPts.length && map.queryRenderedFeatures(e.point, { layers: idsPts }).length) return;
          }
          const coucheBatAlea = etatAleaBatiments[modeCourant].layerId;
          if (map.getLayer(coucheBatAlea)
              && map.getLayoutProperty(coucheBatAlea, 'visibility') !== 'none'
              && map.queryRenderedFeatures(e.point, { layers: [coucheBatAlea] }).length) {
            return;
          }
          const feature = e.features[0];
          const p = feature.properties;
          const image = p.logo || logosParNom.get(cleLogo(p.nom));   // champ « logo » de la couche, sinon index par nom
          const nom = p.nom || 'Commune';
          const insee = p.insee_com ? `INSEE ${p.insee_com}` : '';
          const population = p.population
            ? `${Number(p.population).toLocaleString('fr-FR')} habitants`
            : 'Population n.c.';
          const dommages = formatHabitation(p[CHAMP_INDICATEUR]);

          hoverTip.remove();
          if (popupCommuneOuverte) popupCommuneOuverte.remove();

          const popupEl = document.createElement('div');
          popupEl.className = 'popup-compact';
          popupEl.innerHTML = `
            <div class="popup-compact-head">
              ${image ? `<img src="${image}" alt="" class="popup-compact-logo" onerror="this.style.display='none'">` : ''}
              <div>
                <h3 class="popup-compact-title">${nom}</h3>
                <div class="popup-compact-sub">${[population, insee].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
            <div class="popup-compact-body">
              <div class="popup-compact-kpi">
                <span class="popup-compact-kpi-label">${cfgCourante.popupLabel || CFG.popupLabel || NOM_INDICATEUR}</span>
                <span class="popup-compact-kpi-val">${dommages}</span>
              </div>
              <div class="popup-compact-actions">
                <button type="button" class="popup-zoom-btn">Centrer sur la commune</button>
              </div>
            </div>
          `;

          popupEl.querySelector('.popup-zoom-btn').addEventListener('click', () => {
            const orig = indicateursGeojson.features.find(f => f.properties?.insee_com === p.insee_com) || feature;
            const [x0, y0, x1, y1] = bboxGeom(orig.geometry);
            map.fitBounds([[x0, y0], [x1, y1]], { padding: 70, maxZoom: 14.5, duration: 650 });
          });

          popupCommuneOuverte = new maplibregl.Popup({
            closeButton: true,
            className: 'commune-click-popup',
            maxWidth: 'none',
            offset: 10
          })
            .setLngLat(e.lngLat)
            .setDOMContent(popupEl)
            .addTo(map);

          popupCommuneOuverte.on('close', () => { popupCommuneOuverte = null; });
        });

        let popupBatiment = null;
        function brancherPopupBatiment(layerId) {
          const ligne = (libelle, valeur) => `
            <div class="popup-bat-row">
              <span>${libelle}</span><strong>${valeur}</strong>
            </div>`;
          const nb = (v, unite = '') => {
            const n = Number(v);
            if (v === null || v === undefined || v === '' || Number.isNaN(n)) return '—';
            return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${unite}`;
          };
          const ouiNon = (v) => {
            const s = String(v ?? '').trim().toLowerCase();
            if (s === '1' || s === 'true' || s === 'oui' || s === 'o') return 'Oui';
            if (s === '0' || s === 'false' || s === 'non' || s === 'n') return 'Non';
            return s ? String(v) : '—';
          };

          map.on('mouseenter', layerId, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', layerId, () => { map.getCanvas().style.cursor = ''; });
          let batSurvole = null;
          let batSource = null;
          
          map.on('mousemove', layerId, (e) => {
            const f = e.features && e.features[0];
            if (!f || f.id === undefined || f.id === batSurvole) return;
            if (batSurvole !== null) {
              map.setFeatureState({ source: batSource, id: batSurvole }, { hover: false });
            }
            batSurvole = f.id;
            batSource = f.source;
            map.setFeatureState({ source: batSource, id: batSurvole }, { hover: true });
          });
          
          map.on('mouseleave', layerId, () => {
            if (batSurvole !== null) {
              map.setFeatureState({ source: batSource, id: batSurvole }, { hover: false });
            }
            batSurvole = null;
          });
          map.on('click', layerId, (e) => {
            const p = e.features[0].properties;
            const couleur = (COULEURS_USAGE.find(([u]) => u === p.usage1) || [, '#64748b'])[1];
            hoverTip.remove();
            if (popupCommuneOuverte) popupCommuneOuverte.remove();
            if (popupBatiment) popupBatiment.remove();

            const el = document.createElement('div');
            el.className = 'popup-compact';
            el.innerHTML = `
              <div class="popup-compact-head">
                <span class="legend-swatch" style="background:${couleur};width:14px;height:14px"></span>
                <div>
                  <h3 class="popup-compact-title">${p.usage1 || 'Bâtiment'}</h3>
                  <div class="popup-compact-sub">Bâtiment en zone inondable</div>
                </div>
              </div>
              <div class="popup-compact-body popup-bat-list">
                ${CFG.popupBatimentSeul ? '' : ligne('Hauteur', nb(p.hauteur, ' m'))}
                ${CFG.popupBatimentSeul ? '' : ligne('Nombre d’étages', nb(p.nb_etages))}
                ${CFG.popupBatimentSeul ? '' : ligne('Plain-pied', ouiNon(p.plainpied))}
                ${typeof CFG.popupBatiment === 'function' ? CFG.popupBatiment(p, ligne, nb) : ''}
              </div>`;

            popupBatiment = new maplibregl.Popup({
              closeButton: true,
              className: 'commune-click-popup',
              maxWidth: 'none',
              offset: 12
            })
              .setLngLat(e.lngLat)
              .setDOMContent(el)
              .addTo(map);
            popupBatiment.on('close', () => { popupBatiment = null; });
          });
        }

        // ==================== PARCELLES (montées seulement à la recherche cadastrale) ====================
        function ensureParcellesHighlightLayers() {
          ensurePmtilesSource('parcelles', R('layers/parcelles.pmtiles.gz'));
          const none = ['==', ['get', 'idpar'], ''];
          if (!map.getLayer('parcelle-fill')) {
            map.addLayer({
              id: 'parcelle-fill',
              type: 'fill',
              source: 'parcelles',
              'source-layer': 'parcelles',
              paint: { 'fill-color': '#ea580c', 'fill-opacity': 0.35 },
              filter: none
            });
          }
          if (!map.getLayer('parcelle-line')) {
            map.addLayer({
              id: 'parcelle-line',
              type: 'line',
              source: 'parcelles',
              'source-layer': 'parcelles',
              paint: { 'line-color': '#c2410c', 'line-width': 2.2 },
              filter: none
            });
          }
          if (!map.getLayer('parcelles-click')) {
            map.addLayer({
              id: 'parcelles-click',
              type: 'fill',
              source: 'parcelles',
              'source-layer': 'parcelles',
              filter: ['==', ['to-string', ['get', 'idpar']], ''],
              paint: { 'fill-opacity': 0 }
            }, 'parcelle-fill');

            map.on('click', 'parcelles-click', (e) => {
              const p = e.features[0].properties;
              const id = p.idpar ?? 'Non disponible';
              const commune = p.idcomtxt ?? 'Non disponible';
              const surfaceM2 = Number(p.dcntpa);
              const surface = isNaN(surfaceM2)
                ? 'Non disponible'
                : surfaceM2 >= 10000
                  ? `${surfaceM2.toLocaleString('fr-FR')} m² (${(surfaceM2 / 10000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ha)`
                  : `${surfaceM2.toLocaleString('fr-FR')} m²`;

              new maplibregl.Popup({ closeButton: true })
                .setLngLat(e.lngLat)
                .setHTML(`
                  <div class="popup-body" style="border-left:3px solid #c2410c;background:#fff7ed;">
                    <h3 class="popup-title" style="border-bottom:1px solid #fed7aa;">Parcelle ${id}</h3>
                    <div><strong>Commune :</strong> ${commune}</div>
                    <div><strong>Surface :</strong> ${surface}</div>
                  </div>
                `)
                .addTo(map);
            });
            map.on('mouseenter', 'parcelles-click', () => { map.getCanvas().style.cursor = 'pointer'; });
            map.on('mouseleave', 'parcelles-click', () => { map.getCanvas().style.cursor = ''; });
          }
        }

        function highlightParcelle(insee, suffix) {
          if (!insee || !suffix) {
            if (!map.getLayer('parcelle-fill')) return;
            const vide = ['==', ['to-string', ['get', 'idpar']], ''];
            map.setFilter('parcelle-fill', vide);
            map.setFilter('parcelle-line', vide);
            map.setFilter('parcelles-click', vide);
            return;
          }
          ensureParcellesHighlightLayers();
          const idpar = ['to-string', ['get', 'idpar']];
          const f = ['all',
            ['==', ['slice', idpar, 0, 5], insee],
            ['==', ['slice', idpar, ['-', ['length', idpar], suffix.length]], suffix]
          ];
          map.setFilter('parcelle-fill', f);
          map.setFilter('parcelle-line', f);
          map.setFilter('parcelles-click', f);
        }

        function bboxOf(features) {
          let b = [Infinity, Infinity, -Infinity, -Infinity];
          const walk = (c) => {
            if (typeof c[0] === 'number') {
              b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])];
            } else c.forEach(walk);
          };
          features.forEach(f => walk(f.geometry.coordinates));
          return b;
        }

        let marqueurAdresse = null;
        geocoder.on('result', ({ result }) => {
          const m = (result.place_name || '').match(/Parcelle\s+([0-9A-Z]{1,2})\s+(\d{1,4})/i);
          const insee = result.properties?._insee;
          const center = result.center ?? result.geometry?.coordinates;

          if (!m || !insee) {
            highlightParcelle(null, null);
            if (center) {
              if (marqueurAdresse) marqueurAdresse.remove();
              marqueurAdresse = new maplibregl.Marker({ color: '#c2410c' }).setLngLat(center).addTo(map);
              map.flyTo({ center, zoom: 16, duration: 750 });
            }
            return;
          }

          if (marqueurAdresse) { marqueurAdresse.remove(); marqueurAdresse = null; }
          highlightParcelle(insee, m[1].toUpperCase() + m[2].padStart(4, '0'));
          map.jumpTo({ center, zoom: 17 });

          map.once('idle', () => {
            const feats = map.querySourceFeatures('parcelles', {
              sourceLayer: 'parcelles',
              filter: map.getFilter('parcelle-fill')
            });
            if (!feats.length) return;
            const [x0, y0, x1, y1] = bboxOf(feats);
            map.fitBounds([[x0, y0], [x1, y1]], { padding: 120, maxZoom: 18, duration: 700 });
          });
        });

        geocoder.on('clear', () => {
          highlightParcelle(null, null);
          if (marqueurAdresse) { marqueurAdresse.remove(); marqueurAdresse = null; }
        });

        // ==================== PANNEAU DES COUCHES GROUPÉ + CHARGEMENT À LA DEMANDE ====================
        const layersListDiv = document.createElement("div");
        layersListDiv.id = "layersListDiv";
        layersListDiv.style.padding = "6px 10px";
        window.layersListDiv = layersListDiv;

        const aliasLayerIds = {
          bassinvienneLayer: 'Bassin de la Vienne',
          perimetrepapiLayer: 'Périmètre du PAPI',
          zoneinondableLayer: 'Zone inondable centennale (débordement)',
          ruissellementexzecoLayer: 'Axe de ruissellement (Exzeco)',
          coursdeauLayer: "Réseau hydrographique",
          batimentsLayer: 'Bâtiments en 3D (hauteur & usage)'
        };

        const cacheGeojson = new Map();

        async function toggleLayerVisibility(id, visible) {
          const def = layersData.find(l => l.id === id);
          if (!def) return;

          const effectif = id === 'batimentsLayer' ? (visible || (loupeActive && !SANS_BAT)) : visible;
          if (effectif && !map.getLayer(id)) {
            if (def.lazyGeojson && !def.data) {
              if (!cacheGeojson.has(def.lazyGeojson)) {
                const r = await fetch(def.lazyGeojson);
                cacheGeojson.set(def.lazyGeojson, await r.json());
              }
              def.data = cacheGeojson.get(def.lazyGeojson);
            }
            const before = def.type === 'fill-extrusion'
              ? undefined
              : (map.getLayer('indicateurLabels') ? 'indicateurLabels' : avantEtiquettes);
            creerCoucheVectorielle(def, before);
          }

          if (map.getLayer(id)) {
            map.setLayoutProperty(id, 'visibility', effectif ? 'visible' : 'none');
          }
          if (map.getLayer(id + '-base')) {
            map.setLayoutProperty(id + '-base', 'visibility', effectif ? 'visible' : 'none');
          }

          if (id === 'batimentsLayer' && effectif && map.getZoom() < 14.5 && !window.conserverZoomBatiments) {
            map.easeTo({ zoom: Math.max(map.getZoom(), 15), pitch: 58, bearing: -20, duration: 750 });
            is3D = true;
            modeBtn.classList.add('is-3d');
            const lbl3d = document.getElementById('mode3d-label');
            if (lbl3d) lbl3d.textContent = '2D';
          }

          updateBatimentLegendVisibility();
        }

        const hiddenFromList = [INDIC, 'parcellesLayer'];
        const couchesAffichables = layersData.filter(l => !hiddenFromList.includes(l.id));
        const groupes = [...new Set(couchesAffichables.map(l => l.group || 'Autres couches'))];
        const fonctionsMajGroupes = [];

        groupes.forEach(nomGroupe => {
          const duGroupe = couchesAffichables.filter(l => (l.group || 'Autres couches') === nomGroupe);
          const casesDuGroupe = [];
          const casesVisiblesDuGroupe = () =>
            casesDuGroupe.filter(c => !c.dataset.aleaMode || c.dataset.aleaMode === modeCourant);

          const titreGroupe = document.createElement('label');
          titreGroupe.className = 'layers-group-title';
          const caseGroupe = document.createElement('input');
          caseGroupe.type = 'checkbox';
          caseGroupe.className = 'form-check-input';
          caseGroupe.title = `Afficher ou masquer toutes les couches : ${nomGroupe}`;
          caseGroupe.setAttribute('aria-label', `Afficher ou masquer ${nomGroupe}`);
          const libelleGroupe = document.createElement('span');
          libelleGroupe.textContent = nomGroupe;
          titreGroupe.append(caseGroupe, libelleGroupe);
          layersListDiv.appendChild(titreGroupe);

          function majCaseGroupe() {
            const visibles = casesVisiblesDuGroupe();
            const cochees = visibles.filter(c => c.checked).length;
            caseGroupe.checked = cochees === visibles.length && cochees > 0;
            caseGroupe.indeterminate = cochees > 0 && cochees < visibles.length;
          }
          fonctionsMajGroupes.push(majCaseGroupe);

          duGroupe.forEach(layer => {
            const id = layer.id;
            const name = aliasLayerIds[id] || id;
            const cocheInitiale = (layer.layout?.visibility ?? 'visible') !== 'none';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.id = id;
            checkbox.className = 'form-check-input';
            checkbox.checked = cocheInitiale;
            if (layer.aleaMode) checkbox.dataset.aleaMode = layer.aleaMode;

            const pastille = document.createElement('span');
            pastille.className = 'layer-swatch-dot';
            pastille.style.background = layer.color || '#ff7f0e';

            const label = document.createElement('label');
            label.htmlFor = id;
            label.className = 'form-check-label';
            label.textContent = name;

            const wrapper = document.createElement('div');
            wrapper.className = 'form-check' + (cocheInitiale ? ' actif' : '');
            if (layer.aleaMode) {
              wrapper.dataset.aleaMode = layer.aleaMode;
              wrapper.style.display = (layer.aleaMode === modeCourant) ? '' : 'none';
            }
            wrapper.append(checkbox, pastille, label);
            const estBatiments = false;   // la couche Bâtiments reste visible dans la liste (la loupe la pilote aussi)

            checkbox.addEventListener('change', async () => {
              if (!checkbox.checked && conserverLegendeMasquee !== id) legendesConservees.delete(id);
              if (conserverLegendeMasquee === id) conserverLegendeMasquee = null;
              checkbox.disabled = true;
              try {
                await toggleLayerVisibility(id, checkbox.checked);
                wrapper.classList.toggle('actif', checkbox.checked);
              } finally {
                checkbox.disabled = false;
                majCaseGroupe();
              }
            });

            wrapper.addEventListener('click', (e) => {
              if (e.target === checkbox || e.target === label) return;
              checkbox.click();
            });

            if (!estBatiments) casesDuGroupe.push(checkbox);
            layersListDiv.appendChild(wrapper);
          });

          majCaseGroupe();

          caseGroupe.addEventListener('change', async () => {
            const voulu = caseGroupe.checked;
            caseGroupe.indeterminate = false;
            caseGroupe.disabled = true;
            try {
              for (const cb of casesVisiblesDuGroupe()) {
                if (cb.checked === voulu) continue;
                cb.checked = voulu;
                cb.dispatchEvent(new Event('change'));
                await new Promise(ok => {
                  const attente = setInterval(() => {
                    if (!cb.disabled) { clearInterval(attente); ok(); }
                  }, 40);
                });
              }
            } finally {
              caseGroupe.disabled = false;
              majCaseGroupe();
            }
          });
        });

        /* ============================================================
               BASCULE À CHAUD DÉBORDEMENT ↔ RUISSELLEMENT
               Toutes les couches communes (fonds de plan, bâtiments 3D,
               cours d'eau, découpages, parcelles) restent en mémoire.
            ============================================================ */
        let promesseValeursSecours = {};
        async function assurerValeursMode(mode) {
          const cfg = CONFIG_MODES[mode];
          const f0 = indicateursGeojson.features[0]?.properties;
          if (f0 && (cfg.champ in f0)) return;
          if (!promesseValeursSecours[mode]) {
            promesseValeursSecours[mode] = fetch(R(cfg.indicateursUrl))
              .then(r => r.json())
              .then(autreGj => {
                const parInsee = new Map(
                  (autreGj.features || []).map(f => [f.properties?.insee_com, f.properties?.[cfg.champ]])
                );
                indicateursGeojson.features.forEach(f => {
                  const code = f.properties?.insee_com;
                  if (parInsee.has(code)) f.properties[cfg.champ] = parInsee.get(code);
                });
                map.getSource(INDIC)?.setData(indicateursGeojson);
              });
          }
          await promesseValeursSecours[mode];
        }

        window.basculerAleaCarte = async function(nouveauMode) {
          if (nouveauMode === modeCourant) return;
          if (!CONFIG_MODES[nouveauMode]) {
            // Cet indicateur n'a pas de carte pour cet aléa dans cette page : on charge la page de l'autre dossier
            fetch(location.href, { method: 'HEAD' })
              .then(r => { if (r.ok) location.reload(); else history.back(); })
              .catch(() => history.back());
            return;
          }
          const ancienCfg = cfgCourante;
          modeCourant = nouveauMode;
          cfgCourante = CONFIG_MODES[nouveauMode];

          hoverTip.remove();
          if (popupCommuneOuverte) { popupCommuneOuverte.remove(); popupCommuneOuverte = null; }
          if (popupBatiment) { popupBatiment.remove(); popupBatiment = null; }

          publierDonnees(cfgCourante);
          const dlgDonnees = document.getElementById('donneesDialog');
          if (dlgDonnees && dlgDonnees.open) {
            dlgDonnees.querySelector('.donnees-SwitchBtn.active')?.click();
          }

          await assurerValeursMode(nouveauMode);

          CHAMP_INDICATEUR = cfgCourante.champ;
          CLASSES_INDICATEUR = cfgCourante.classes;
          statsIndicateur = calculerStatsIndicateur(CHAMP_INDICATEUR, CLASSES_INDICATEUR);
          resumeDefautHtml = texteResumeDefaut();
          classeActiveId = null;

          if (map.getLayer(INDIC)) {
            map.setPaintProperty(INDIC, 'fill-color', couleurHabitation());
            map.setPaintProperty(INDIC, 'fill-opacity', expressionOpaciteIndicateur());
          }
          if (map.getLayer('indicateur-contour')) {
            map.setPaintProperty('indicateur-contour', 'line-color', contourCouleur());
          }
          if (map.getLayer('indicateurLabels')) {
            map.setLayoutProperty('indicateurLabels', 'symbol-sort-key',
              ['*', -1, ['coalesce', ['to-number', ['get', CHAMP_INDICATEUR], 0], 0]]);
          }

          // Mise à jour de la légende de l'indicateur
          const kickerEl = legend.querySelector('.legend-kicker');
          if (kickerEl) kickerEl.textContent = cfgCourante.kicker;
          legendResetBtn.style.display = 'none';
          legendRowBtns.forEach(btn => {
            btn.classList.remove('is-active', 'is-dimmed');
            const cls = CLASSES_INDICATEUR.find(c => c.id === btn.dataset.classe);
            if (cls) {
              const lbl = btn.querySelector('.legend-row-label');
              const cnt = btn.querySelector('.legend-row-count');
              if (lbl) lbl.textContent = cls.label;
              if (cnt) cnt.textContent = String(statsIndicateur.parClasse[cls.id] ?? 0);
            }
          });
          majBandeauCommune(null);

          // Permutation de la couche d'aléa hydrographique (zone inondable ↔ Exzeco)
          const cbAncienAlea = layersListDiv.querySelector('#' + ancienCfg.aleaHydroLayerId);
          const cbNouvelAlea = layersListDiv.querySelector('#' + cfgCourante.aleaHydroLayerId);
          const aleaEtaitActif = Boolean((cbAncienAlea && cbAncienAlea.checked) || batimentsVisibles());

          if (cbAncienAlea && cbAncienAlea.checked) {
            cbAncienAlea.checked = false;
            cbAncienAlea.parentElement?.classList.remove('actif');
            if (map.getLayer(ancienCfg.aleaHydroLayerId)) {
              map.setLayoutProperty(ancienCfg.aleaHydroLayerId, 'visibility', 'none');
            }
          }

          layersListDiv.querySelectorAll('[data-alea-mode]').forEach(el => {
            if (el.tagName === 'DIV') {
              el.style.display = (el.dataset.aleaMode === modeCourant) ? '' : 'none';
            }
          });

          if (aleaEtaitActif && cbNouvelAlea && !cbNouvelAlea.checked) {
            cbNouvelAlea.checked = true;
            cbNouvelAlea.parentElement?.classList.add('actif');
            await toggleLayerVisibility(cfgCourante.aleaHydroLayerId, true);
          }
          fonctionsMajGroupes.forEach(fn => fn());

          modeAleaApplique = null;
          await synchroniserBatimentsAlea();
        };

        if (window._modeAleaEnAttente) {
          const mAtt = window._modeAleaEnAttente;
          window._modeAleaEnAttente = null;
          window.basculerAleaCarte(mAtt);
        }

        /* ============================================================
               Fonds de Plan (OpenStreetMap, Plan IGN, Photos aériennes, Aucun)
            ============================================================ */
        const fondListDiv = document.createElement("div");
        fondListDiv.id = "fondListDiv";
        map.getContainer().appendChild(fondListDiv);

        const svgOsm = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">' +
          '<rect width="160" height="160" fill="#f2efe9"/>' +
          '<path d="M0 96c28-18 52 8 80-4s48-22 80 6v62H0z" fill="#c5e0b4"/>' +
          '<path d="M0 118c40-16 70 10 110-6 20-8 34-6 50 4v44H0z" fill="#aad3df"/>' +
          '<path d="M8 36h144M28 18v78M78 24v70M122 20v64" stroke="#e6e1d8" stroke-width="8"/>' +
          '<path d="M18 70c24-8 40 6 62-2 16-6 28-4 46 6" stroke="#7eb8d4" stroke-width="5" fill="none"/>' +
          '</svg>'
        );

        function visibilite(id, visible) {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
        }

        function toggleStyle(mode) {
          const osm = mode === false || mode === 'clair' || mode === 'osm';
          const planign = mode === 'planign';
          const ortho = mode === true || mode === 'ortho';
          afficherFondClair(false);
          visibilite('osm', osm);
          visibilite('planIGN', planign);
          visibilite('orthoIGN', ortho);
        }

        const fondOptions = [
          { id: 'osm',     label: 'OpenStreetMap', caption: 'OpenStreet<br>Map', img: svgOsm, apply: () => toggleStyle('osm') },
          { id: 'planign', label: 'Plan IGN',         img: R('Images/OSM.jpg'),          apply: () => toggleStyle('planign') },
          { id: 'ortho',   label: 'Photos aériennes', img: R('Images/ORTHOPHOTOS.jpg'),  apply: () => toggleStyle('ortho') },
          { id: 'none',    label: 'Aucun fond',       img: R('Images/aucun_fond.jpg'),   apply: () => toggleStyle('none') }
        ];

    
    // --- Création des vignettes ---
    fondOptions.forEach((opt, index) => {
    
      const item = document.createElement("div");
    
      item.className = "fond-item";
      item.dataset.id = opt.id;
    
      const legende = document.createElement('span');
      legende.innerHTML = opt.caption || opt.label;
      item.append(document.createElement('img'), legende);
      item.querySelector('img').src = opt.img;
      item.querySelector('img').alt = opt.label;
    
      if (opt.id === 'osm') {
        item.classList.add("active");
      } else {
        item.classList.add("inactive");
      }
    
      fondListDiv.appendChild(item);
    });
    
    updateInactivePositions();
    // =====================================================
    // Fonctions
    // =====================================================
    
    function getActive() {
      return fondListDiv.querySelector(".fond-item.active");
    }
    
    function getInactive() {
      return fondListDiv.querySelector(".fond-item.inactive");
    }
    
    function updateInactivePositions() {

      const inactiveItems =
        fondListDiv.querySelectorAll(".fond-item.inactive");
    
      inactiveItems.forEach((item, index) => {
    
        item.style.setProperty(
          "--inactive-position",
          index
        );
    
      });
    }
    
    // =====================================================
    // SURVOL
    // =====================================================
    
    let hideTimer;

    fondListDiv.addEventListener("mouseenter", () => {
      clearTimeout(hideTimer);
      fondListDiv.classList.add("hover-active");
    });
    
    fondListDiv.addEventListener("mouseleave", () => {
      hideTimer = setTimeout(() => {
        fondListDiv.classList.remove("hover-active");
      }, 300);
    });
    
    
    // =====================================================
    // CLIC SUR LA VIGNETTE INACTIVE
    // =====================================================
    
        fondListDiv.addEventListener("click", (e) => {
      
        const inactive = e.target.closest(".fond-item.inactive");
        if (!inactive) return;
      
        const active = getActive();
      
        const opt = fondOptions.find(
          o => o.id === inactive.dataset.id
        );
      
        if (opt && opt.apply) {
          opt.apply();
        }
      
        active.classList.remove("active");
        active.classList.add("inactive");
      
        inactive.classList.remove("inactive");
        inactive.classList.add("active");
      
        updateInactivePositions();
      
        // On garde le menu ouvert
        clearTimeout(hideTimer);
        fondListDiv.classList.add("hover-active");
      });
    /* ============================================================
            Fin Fonds de Plan
       ============================================================ */

       /* ============================================================
            Bouton 2D/3D
       ============================================================ */
      const modeBtn = document.createElement("div");
      modeBtn.id = "mode3d-btn";
      
      modeBtn.innerHTML = `
        <span id="mode3d-label">3D</span>
      `;
      
      modeBtn.style.cssText = `
        position: absolute;
        top: 146px;
        right: 9px;
        width: 30px;
        height: 30px;
        background: white;
        border-radius: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-shadow: 0 1px 4px rgba(0,0,0,0.3);
        z-index: 999;
        font-size: 13px;
        font-weight: 600;
        user-select: none;
      `;
      
      map.getContainer().appendChild(modeBtn);
      
      
      // --- Logique 2D / 3D ---
      let is3D = map.getPitch() > 15;
      if (is3D) {
        modeBtn.classList.add('is-3d');
        const label3d = document.getElementById('mode3d-label');
        if (label3d) label3d.textContent = '2D';
      }

      modeBtn.title = "Basculer la vue 2D / 3D";
      modeBtn.addEventListener("click", () => {
        const label = document.getElementById("mode3d-label");
        is3D = !is3D;
        modeBtn.classList.toggle("is-3d", is3D);
        label.textContent = is3D ? "2D" : "3D";
        map.easeTo({
          pitch: is3D ? 58 : 0,
          bearing: 0,
          duration: 650
        });
      });
      /* ============================================================
           Fin Bouton 2D/3D
       ============================================================ */

      /* ============================================================
         Relief (terrain 3D) : activé avec la vue 3D quand INDICATEUR.relief = true
         (utile pour comprendre les facteurs de ruissellement : pente, bassins, talwegs).
         Options : relief (bool), reliefExageration (défaut 1.6), reliefTuiles (URL DEM terrarium).
         ============================================================ */
      (function brancherRelief() {
        if (!CFG.relief) return;
        const SRC = 'reliefDem';
        const SRC_OMBRE = 'reliefDemOmbrage';
        const HILL = 'reliefOmbrage';
        const TEINTE = 'reliefTeintes';
        const tuiles = CFG.reliefTuiles || 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
        let exag = CFG.reliefExageration || 5;   // exagération verticale (réglable par le curseur)
        let actif = false;
        // Curseur d'exagération du relief (visible seulement en 3D)
        const curseur = document.createElement('div');
        curseur.className = 'relief-curseur';
        curseur.innerHTML = '<label>Relief ×<b>' + exag + '</b></label><input type="range" min="1" max="10" step="0.5" value="' + exag + '" aria-label="Exagération du relief">';
        curseur.style.display = 'none';
        map.getContainer().appendChild(curseur);
        curseur.querySelector('input').addEventListener('input', e => {
          exag = +e.target.value;
          curseur.querySelector('b').textContent = String(exag).replace('.', ',');
          try { map.setTerrain({ source: SRC, exaggeration: exag }); } catch (_) {}
        });
        function appliquer() {
          const veut = map.getPitch() > 15;
          if (veut === actif) return;
          try {
            if (veut) {
              if (!map.getSource(SRC)) {
                map.addSource(SRC, { type: 'raster-dem', tiles: [tuiles], encoding: 'terrarium', tileSize: 256, maxzoom: 15,
                  attribution: 'Relief : Mapzen / AWS Terrain Tiles' });
              }
              if (!map.getSource(SRC_OMBRE)) {
                map.addSource(SRC_OMBRE, { type: 'raster-dem', tiles: [tuiles], encoding: 'terrarium', tileSize: 256, maxzoom: 15 });
              }
              if (!map.getLayer(HILL)) {
                // L'ombrage est posé AU-DESSUS des aplats (communes, zones) mais sous les lignes, points et bâtiments
                const premier = (map.getStyle().layers || []).find(l => ['line', 'circle', 'symbol', 'fill-extrusion'].includes(l.type));
                map.addLayer({ id: HILL, type: 'hillshade', source: SRC_OMBRE,
                  paint: { 'hillshade-exaggeration': 0.8, 'hillshade-illumination-direction': 315, 'hillshade-shadow-color': '#1e293b', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#475569' } },
                  premier ? premier.id : undefined);
              }
              // Teintes hypsométriques (altitude) : rendent le relief lisible d'un coup d'œil
              if (!map.getLayer(TEINTE) && (CFG.reliefTeinteOpacite || 0) > 0) {   // teintes d'altitude : optionnelles (modifient la lecture des couleurs de la carte)
                try {
                  const premier2 = (map.getStyle().layers || []).find(l => ['fill', 'line', 'fill-extrusion', 'circle'].includes(l.type));
                  map.addLayer({ id: TEINTE, type: 'color-relief', source: SRC,
                    paint: {
                      'color-relief-opacity': CFG.reliefTeinteOpacite,
                      'color-relief-color': ['interpolate', ['linear'], ['elevation'],
                        0, '#cfe8c3', 80, '#e8efb4', 150, '#f3e3a1', 250, '#e2bf84', 350, '#c99a6b', 500, '#a9795a', 700, '#8a6a5c', 900, '#ffffff']
                    } }, HILL);
                } catch (e) { console.warn('Teintes de relief indisponibles :', e); }
              }
              if (map.getLayer(TEINTE)) map.setLayoutProperty(TEINTE, 'visibility', 'visible');
              map.setLayoutProperty(HILL, 'visibility', 'visible');
              map.setTerrain({ source: SRC, exaggeration: exag });
              curseur.style.display = 'flex';
            } else {
              map.setTerrain(null);
              curseur.style.display = 'none';
              if (map.getLayer(HILL)) map.setLayoutProperty(HILL, 'visibility', 'none');
              if (map.getLayer(TEINTE)) map.setLayoutProperty(TEINTE, 'visibility', 'none');
            }
            actif = veut;
          } catch (e) { console.warn('Relief indisponible :', e); }
        }
        map.on('pitchend', appliquer);
        map.on('moveend', appliquer);
        appliquer();
      })();

      // Mémorisation de la vue (centre, zoom, inclinaison, rotation, 3D) pour les pages suivantes
      (function memoriserVue() {
        let minuteur = null;
        const sauver = () => {
          try {
            const ctr = map.getCenter();
            const bat = layersListDiv.querySelector('#batimentsLayer');
            sessionStorage.setItem('observatoire-vue-carte', JSON.stringify({
              lng: ctr.lng, lat: ctr.lat, zoom: map.getZoom(),
              pitch: map.getPitch(), bearing: map.getBearing(), bat: !!(bat && bat.checked)
            }));
          } catch (e) {}
        };
        map.on('moveend', () => { clearTimeout(minuteur); minuteur = setTimeout(sauver, 150); });
        const bat = layersListDiv.querySelector('#batimentsLayer');
        if (bat) bat.addEventListener('change', () => setTimeout(sauver, 400));
        window.addEventListener('pagehide', sauver);
      })();

      if (window.vueBatimentsARestaurer) {
        window.conserverZoomBatiments = true;
        if (!loupeActive && typeof window.basculerEnjeux === 'function') window.basculerEnjeux();
        window.vueBatimentsARestaurer = false;
        setTimeout(() => { window.conserverZoomBatiments = false; }, 200);
      }



    const rightTabs = document.createElement("div");
    rightTabs.id = "rightTabs";
    
    rightTabs.innerHTML = `
      <button class="tool-btn" data-tool="layers" aria-label="Couches cartographiques"><i class="bi bi-layers"></i></button>
      ${BATI ? '<button class="tool-btn" data-tool="enjeux" aria-label="Afficher les éléments impactés par l\'aléa" aria-pressed="false"><i class="bi bi-search"></i></button>' : ''}
      <button class="tool-btn active" data-tool="indicateur" aria-label="Afficher ou masquer l'indicateur"><i class="bi bi-water"></i></button>
      <button class="tool-btn" data-tool="infoindicateur" aria-label="Informations sur l'indicateur"><i class="bi bi-info-circle"></i></button>
      <button class="tool-btn" data-tool="donneesgraphique" aria-label="Tableau et graphique"><i class="bi bi-bar-chart"></i></button>
    `;
    
    map.getContainer().appendChild(rightTabs);
    window.rightTabs = rightTabs;

    // Bouton loupe : affiche / masque les éléments impactés par l'aléa (bâtiments, aléa, points)
    (function boutonEnjeux() {
      const btn = rightTabs.querySelector('[data-tool="enjeux"]');
      if (!btn) return;
      window.basculerEnjeux = async () => {
        loupeActive = !loupeActive;
        btn.classList.toggle('active', loupeActive);
        btn.setAttribute('aria-pressed', loupeActive ? 'true' : 'false');
        if (loupeActive) {
          const alea = layersListDiv.querySelector('#' + cfgCourante.aleaHydroLayerId);
          if (alea && !alea.checked) { alea.checked = true; alea.dispatchEvent(new Event('change')); }
        }
        const cb = layersListDiv.querySelector('#batimentsLayer');
        await toggleLayerVisibility('batimentsLayer', !!(cb && cb.checked));
        // Zoom rapproché pour voir les éléments impactés (comme pour les bâtiments)
        // + vue 3D inclinée de la carte (les éléments eux-mêmes restent à plat)
        if (loupeActive && SANS_BAT && !window.conserverZoomBatiments) {
          const cible = { duration: 750 };
          if (map.getZoom() < 14.5) cible.zoom = 15;
          if (!is3D) {
            cible.pitch = 58; cible.bearing = -20;
            is3D = true;
            modeBtn.classList.add('is-3d');
            const lbl3d = document.getElementById('mode3d-label');
            if (lbl3d) lbl3d.textContent = '2D';
          }
          map.easeTo(cible);
        }
      };
    })();
    
    
   const rightTabsToggle = document.createElement("div");
     rightTabsToggle.id = "rightTabsToggle";
    
    
    map.getContainer().appendChild(rightTabsToggle); 
    window.rightTabsToggle = rightTabsToggle; 

    
    const rightPanel = document.createElement("div");
    rightPanel.id = "rightPanel";
    
    map.getContainer().appendChild(rightPanel);
    window.rightPanel = rightPanel;

  
          // Données de la commune
          const donneesDiv = document.createElement("div");
          donneesDiv.id = "donnees";
          donneesDiv.style.padding = "10px";
          donneesDiv.style.fontFamily = "sans-serif";
          donneesDiv.style.fontSize = "14px";
          donneesDiv.style.lineHeight = "1.4";
          
          window.donneesDiv = donneesDiv;
          
          // Tableau de données
          const tableauDiv = document.createElement("div");
          tableauDiv.id = "tableau";
          tableauDiv.style.padding = "10px";
          tableauDiv.style.fontFamily = "Arial";
          tableauDiv.style.fontSize = "14px";
          tableauDiv.style.lineHeight = "1.4";
          
          window.tableauDiv = tableauDiv;
          
          
          // Info indicateur
          const infoindicateurDiv= document.createElement("div");
          infoindicateurDiv.id = "infoindicateurDiv";
          infoindicateurDiv.style.padding = "10px";
          infoindicateurDiv.style.fontFamily = "Arial";
          infoindicateurDiv.style.fontSize = "14px";
          infoindicateurDiv.style.lineHeight = "1.4";
          
          window.infoindicateurDiv = infoindicateurDiv;
          
          // Graphiques
          const graphiqueDiv= document.createElement("div");
          graphiqueDiv.id = "graphiqueDiv";
          graphiqueDiv.style.padding = "10px";
          graphiqueDiv.style.fontFamily = "Arial";
          graphiqueDiv.style.fontSize = "14px";
          graphiqueDiv.style.lineHeight = "1.4";
          
          window.graphiqueDiv = graphiqueDiv;

    document.getElementById('orthoCheckbox')?.addEventListener('change', function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggleStyle(this.checked);
    });
  });
    return map;
  };

})();
