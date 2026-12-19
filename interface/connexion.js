// Source « vrai hub » pour la tablette : même interface que creerSimulation() de modele.js.
// Les changements arrivent par /api/flux (EventSource), qui se reconnecte tout seul : une tablette
// murale jamais rechargée retrouve l'état dès que le hub répond à nouveau.
export async function connecter(base = '') {
  const rep = await fetch(`${base}/api/maison`);
  if (!rep.ok) throw new Error(`hub : HTTP ${rep.status}`);
  const depart = await rep.json();
  let etat = depart.etat;
  let vie = depart.vie || { minute: 0, journal: [], alertes: [] };
  const abonnes = new Set();
  let flux = null;
  const publier = (info) => abonnes.forEach((f) => f(etat, info));

  return {
    maison: depart.maison,
    mode: depart.mode,
    extension: depart.extension === true,
    lire: () => etat,
    vie: () => vie,
    async agir(action) {
      const r = await fetch(`${base}/api/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erreur || `HTTP ${r.status}`);
      etat = d.etat;
      if (d.vie) vie = d.vie;
      publier();
      return d;
    },
    async historique(id, heures) {
      const r = await fetch(`${base}/api/historique?appareil=${encodeURIComponent(id)}&heures=${heures}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erreur || `HTTP ${r.status}`);
      return d.points;
    },
    // Caméras : le hub relaie, la tablette ne connaît jamais l'adresse de la caméra. L'horodatage
    // empêche le navigateur de resservir une image (ou un direct) gardée en mémoire.
    urlImage: (id, langue) => `${base}/api/camera/${encodeURIComponent(id)}/image?langue=${encodeURIComponent(langue)}&t=${Date.now()}`,
    urlDirect: (id, langue) => `${base}/api/camera/${encodeURIComponent(id)}/direct?langue=${encodeURIComponent(langue)}&t=${Date.now()}`,
    ecouter(f) {
      abonnes.add(f);
      if (!flux) {
        flux = new EventSource(`${base}/api/flux`);
        flux.onmessage = (ev) => { const d = JSON.parse(ev.data); etat = d.etat; vie = d.vie || vie; publier({ connecte: true }); };
        flux.onerror = () => publier({ connecte: false });
      }
      return () => {
        abonnes.delete(f);
        if (!abonnes.size && flux) { flux.close(); flux = null; }
      };
    },
  };
}
