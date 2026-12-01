/* Fenêtre « Fiche de l'indicateur » (bouton i de la barre d'outils) */
window.ouvrirModalIndicateurPersonnalise = function (btn) {
  const ancienne = document.getElementById("indicateurDialog");
  if (ancienne) ancienne.remove();

  const ruissel = location.pathname.includes("/ruissellement/");
  const CFG = window.INDICATEUR || {};
  const fiche = CFG.fiche || {};
  const mode = ruissel ? "ruissellement" : "debordement";
  const zones = Object.assign({ debordement: "Zone inondable de débordement", ruissellement: "Axes de ruissellement" }, fiche.zones || {});
  const alea = {
    label: ruissel ? "Ruissellement" : "Crue centennale",
    zone: zones[mode]
  };

  function corps(selecteur) {
    const el = document.querySelector(selecteur);
    const noeud = el && (el.querySelector(".callout-body") || el);
    const texte = (noeud ? noeud.textContent : "").replace(/\s+/g, " ").trim();
    if (!texte || texte.toLowerCase() === "aucun") return "";
    return noeud.innerHTML;
  }

  const intitule = corps(".callout.info_indicateur:not(.ind-description):not(.ind-calcul):not(.ind-vigilance):not(.ind-sources)")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    || CFG.nom || "Indicateur";

  const blocs = [
    ["Description", corps(".callout.ind-description"), true],
    ["Modalité de calcul", corps(".callout.ind-calcul"), true],
    ["Point de vigilance", corps(".callout.ind-vigilance"), false],
    ["Données source", corps(".callout.ind-sources"), false]
  ].filter(([, html]) => html);

  const dlg = document.createElement("dialog");
  dlg.id = "indicateurDialog";
  dlg.className = "indicateur-dialog fiche-indic-dialog";
  dlg.innerHTML = `
    <div class="indicateur-dialog-header">
      <div>
        <p class="fiche-kicker">${alea.label}</p>
        <h2>${intitule}</h2>
      </div>
      <button type="button" class="dialog-close-btn" aria-label="Fermer">
        <i class="bi bi-x-lg"></i><span>Fermer</span>
      </button>
    </div>
    <div class="indicateur-dialog-body">
      <ul class="fiche-reperes">
        <li><span>Unité</span><strong>${fiche.unite || "Nombre de communes"}</strong></li>
        <li><span>Échelle</span><strong>${fiche.echelle || "Commune"}</strong></li>
        <li><span>Zone comptée</span><strong>${alea.zone}</strong></li>
      </ul>
      ${blocs.map(([titre, html, ouvert]) => `
        <section class="fiche-bloc${ouvert ? " is-open" : ""}">
          <button type="button" class="fiche-bloc-titre" aria-expanded="${ouvert}">
            <span>${titre}</span>
            <i class="bi bi-chevron-down"></i>
          </button>
          <div class="fiche-bloc-corps">${html}</div>
        </section>`).join("")}
    </div>`;

  dlg.querySelectorAll(".fiche-bloc-titre").forEach(b => {
    b.addEventListener("click", () => {
      const ouvert = b.parentElement.classList.toggle("is-open");
      b.setAttribute("aria-expanded", ouvert ? "true" : "false");
    });
  });
  dlg.querySelector(".dialog-close-btn").onclick = () => dlg.close();
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => {
    btn.classList.remove("active");
    dlg.remove();
  });
  document.body.appendChild(dlg);
  btn.classList.add("active");
  dlg.showModal();
};
