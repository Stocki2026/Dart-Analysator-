/* Sofort-Beobachtungen zu einem einzelnen Wurf. Das sind weite Richtwerte, kein Idealwurf:
   Die eigentliche Ursachensuche vergleicht Würfe mit den eigenen besten (regeln.js).
   gut/grenze: bis gut unauffällig, bis grenze leicht, darüber deutlich. regel: Texte aus wurfregeln.json */
(function (root) {
  const F = 0.146; // Unterarm als Anteil der Körpergröße
  const cm = (v, h) => (Math.abs(v) / 100 * F * h);
  const de = (x, n = 0) => x.toFixed(n).replace('.', ',');
  const CHECKS = [
    { id: 'ellbogen_hub_ausholen', name: 'Ellbogen beim Ausholen', phase: 'back', last: v => Math.max(0, -v), gut: 12, grenze: 25, regel: 'ellbogen_sinkt_ausholen', folge: 'Der Dart landet oft zu tief.', text: (v, h) => v < 0 ? `sinkt um ${de(cm(v, h), 1)} cm` : `steigt um ${de(cm(v, h), 1)} cm` },
    { id: 'ellbogen_hub_vorschwung', name: 'Ellbogen im Vorschwung', phase: 'release', last: v => Math.max(0, -v), gut: 10, grenze: 20, regel: 'ellbogen_sinkt_vorschwung', folge: 'Die Hand zieht nach unten, der Dart landet oft zu tief.', text: (v, h) => v < 0 ? `sinkt um ${de(cm(v, h), 1)} cm` : `steigt um ${de(cm(v, h), 1)} cm` },
    { id: 'ellbogen_seitlich', name: 'Ellbogen seitlich', phase: 'release', last: Math.abs, gut: 12, grenze: 25, regel: v => v > 0 ? 'ellbogen_nach_aussen' : 'ellbogen_nach_innen', folge: 'Der Dart geht eher seitlich daneben.', text: (v, h) => `${de(cm(v, h), 1)} cm nach ${v > 0 ? 'außen' : 'innen'}` },
    { id: 'rumpf_vorschub', name: 'Körper', phase: 'release', last: v => Math.max(0, v), gut: 10, grenze: 20, regel: 'koerper_schiebt', folge: 'Abstand und Höhe ändern sich während des Wurfs.', text: (v, h) => `${de(cm(v, h), 1)} cm nach ${v >= 0 ? 'vorn' : 'hinten'}` },
    { id: 'kopf_bewegung', name: 'Kopf', phase: 'release', last: v => v, gut: 14, grenze: 28, regel: 'kopf_unruhig', folge: 'Das Zielen wird ungenauer.', text: (v, h) => `${de(cm(v, h), 1)} cm bewegt` },
    { id: 'ellbogen_winkel_ende', name: 'Armstreckung am Ende', phase: 'end', last: v => Math.max(0, 180 - v), gut: 35, grenze: 50, regel: 'nachschwung_abgebrochen', folge: 'Der Wurf wird früh gebremst, der Dart landet oft zu tief.', text: v => `${de(v)} Grad (180 = gestreckt)` },
    { id: 'nachschwung_haltezeit', name: 'Hand bleibt oben', phase: 'end', last: v => Math.max(0, 1000 - v), gut: 800, grenze: 900, regel: 'nachschwung_abgebrochen', folge: 'Der Arm fällt sofort. Das geht oft mit frühem Abbremsen einher.', text: v => v > 600 ? 'über 0,6 s' : `${de(v / 1000, 2)} s` },
    { id: 'beschleunigung_einbrueche', name: 'Vorschwung', phase: 'release', last: v => v, gut: 0, grenze: 1, fps: 120, regel: 'stockt', folge: 'Das Tempo ist schwerer zu wiederholen.', text: v => v ? `stockt ${v}-mal` : 'gleichmäßig' }
  ];
  function evaluate(m, fps, R, h, frontFps) {
    const out = [];
    for (const c of CHECKS) {
      const v = m[c.id];
      if (v == null || !isFinite(v) || (c.fps && fps * 1.05 < c.fps)) continue;
      const x = c.last(v), stufe = x <= c.gut ? 'g' : x <= c.grenze ? 'a' : 'r';
      const rid = typeof c.regel === 'function' ? c.regel(v) : c.regel, regel = R.regeln.find(r => r.id === rid);
      // Werte, die laut Regelwerk mehr Bilder brauchen, nur als grobe Beobachtung zeigen
      const min = R.messgroessen.find(q => q.id === c.id)?.min_fps || 0, f = c.id === 'ellbogen_seitlich' ? frontFps : fps;
      out.push({ c, v, stufe, regel, grob: f * 1.05 < min, text: c.text(v, h), schwere: x / Math.max(c.grenze, 1) });
    }
    return out.sort((a, b) => 'rag'.indexOf(a.stufe) - 'rag'.indexOf(b.stufe) || b.schwere - a.schwere);
  }
  root.Checks = { evaluate, de };
})(self);
