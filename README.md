# Huis3D

3D-weergave van je woning als Home Assistant-kaart, in de stijl van De Sims:
wanden aan de camerazijde gaan omlaag, je bekijkt per verdieping of het hele huis,
lampen geven echt licht en het actuele weer is zichtbaar.

![Buiten](docs/voorbeeld-buiten.png) ![Nacht](docs/voorbeeld-nacht.png)

## Functies
- Verdiepingen los of het hele huis (met dak), soepele cameraovergang
- Sims-wanden: laag aan de camerazijde, hoog aan de achterzijde (of alles hoog/laag)
- Lampen als echte lichtbron (helderheid + kleur), ramen gloeien als er licht brandt
- 1x tikken = aan/uit, lang vasthouden = more-info, tikken op de vloer = kamer-pop-up
- Weer: zonnestand + schaduw, dag/nacht, sterren, wolken, regen, sneeuw, hagel, mist, onweer, nat wegdek
- Alleen het perceel is zichtbaar; buren grijs
- Alles in één YAML-bestand; eigen texturen in een map; bewerkmodus voor coördinaten

## Installatie

### Via HACS
1. HACS → ⋮ → **Aangepaste repositories** → URL van deze repo, type **Dashboard**.
2. Installeer **Huis3D**. HACS voegt de resource automatisch toe.

### Handmatig
1. Kopieer `dist/huis3d-card.js` naar `/config/www/huis3d/`.
2. Instellingen → Dashboards → ⋮ → Resources → `/local/huis3d/huis3d-card.js` (JavaScript-module).

### Model
Zet je model in `/config/www/huis3d/huis.yaml` (begin met `examples/voorbeeld.yaml`)
en eigen texturen in `/config/www/huis3d/textures/`.

Staat er meer in het bestand dan alleen het model (bijv. omdat het via een
notify-bestand is weggeschreven)? Begin het model dan met een regel `#huis3d-begin`:
de kaart leest alleen wat na de laatste markering staat.

### Kaart
Maak een dashboard met weergavetype **Paneel (1 kaart)** en voeg toe:

```yaml
type: custom:huis3d-card
config: /local/huis3d/huis.yaml
hoogte: calc(100vh - 56px)
opslaan: notify.huis3d_model   # optioneel
```

## Bediening
| Actie | Wat het doet |
|---|---|
| Slepen | Draaien |
| Rechtermuisknop / twee vingers | Schuiven |
| Scrollen / knijpen | Zoomen |
| Tik op lamp/schakelaar | Aan/uit |
| Lang vasthouden op icoon | More-info |
| Tik op vloer | Pop-up van de ruimte (alle entiteiten van de area) |
| ▥ | Wanden: Sims / hoog / laag |
| Aa | Namen van ruimtes |
| ✎ | Bewerkmodus (zie hieronder) |

## Bewerken zonder code
Druk op **✎**. Er opent een paneel rechts:

- **Selectie** – tik op een apparaat, wand, vloer, trap of meubel en pas het aan.
  Apparaten sleep je naar een andere plek. Bij een wand voeg je met
  *+ Raam hier* / *+ Deur hier* een opening toe op de plek waar je tikte.
  Bij een ruimte kies je naam, HA-ruimte, vloer- en wandkleur.
- **Toevoegen** – plaats een entiteit uit Home Assistant (zoeken of uit de lijst
  'nog niet geplaatst'), teken een wand (2 tikken), een ruimte (hoekpunten) of een meubel.
- **Materialen** – kleur, textuur en schaal per materiaal.
- **Instellingen** – noordrichting, hoogte lage wanden, weer-entiteit, startweergave.

**Opslaan** schrijft het model terug naar Home Assistant via een
[File](https://www.home-assistant.io/integrations/file/)-melding
(standaard `notify.huis3d_model`, wijzig met `opslaan:` in de kaart). Maak die aan via
*Instellingen → Integraties → File → Melding* met bestand `/config/www/huis3d.yaml`
en zet in de kaart `config: /local/huis3d.yaml`.
Met **⬇ YAML** download je het model als bestand.

## Modelformaat (kort)
Coördinaten in meters zoals op de plattegrond: `x` links→rechts, `y` voorgevel→achter,
`z` hoogte boven de vloer van de verdieping (bij `daken` absolute hoogte).

| Sleutel | Inhoud |
|---|---|
| `instellingen` | `noord` (graden), `weer`, `zon`, `buitentemperatuur`, `texturen`, `wand_laag`, `start` |
| `materialen` | `kleur`, `textuur` (ingebouwd: baksteen, dakpannen, parket, tegelvloer, tegels, beton, planken, stuc — of een bestandsnaam), `schaal`, `ruwheid`, `metaal`, `doorzichtig` |
| `verdiepingen[]` | `id` (= HA floor_id), `naam`, `niveau`, `vloer`, `plafond`, `ruimtes`, `wanden`, `objecten` |
| `ruimtes[]` | `id`, `naam`, `area` (HA area_id), `vloer`, `wand`, `punten`, `gaten` |
| `wanden[]` | `van`, `naar`, `dikte`, `hoogte` of `profiel`, `openingen` (`op`, `breedte`, `borst`, `hoogte`, `type`: raam/deur/glasdeur/opening), `glas: true`; of `type: vlak` met 4 `punten` |
| `objecten[]` | `type: blok` (`van`, `tot`, `hoogte`, `materiaal`) of `type: trap` (`richting`, `hoogte`) |
| `daken[]` | `boven` (verdieping), `type: vlak` of `blok` |
| `perceel` | `grens`, `materiaal`, `rand` |
| `buren[]` | `profiel` (x,z) en `diepte` [y0, y1] |
| `entiteiten[]` | `entity`, `verdieping` (of `buiten`), `pos`, `armatuur` (plafond/hang/staand/tafel/wand/spot), `sterkte`, `tik` (toggle/info/geen), `toon` (status/waarde), `icoon` |

## Ontwikkelen
```bash
npm install
npm run build          # dist/huis3d-card.js + preview/huis3d-preview.html (voorbeeldmodel)
```
