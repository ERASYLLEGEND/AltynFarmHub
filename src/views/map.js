import L from 'leaflet';
import { esc } from '../ui.js';

// ВНИМАНИЕ: полигоны ниже - демонстрационные. Это не кадастровые данные.
// Координаты размещены в сельской зоне южнее Петропавловска (Кызылжарский район, СКО),
// вне городской застройки.
const DEMO_FIELDS = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: 'Поле Северное', crop: 'Пшеница яровая', area_ha: 420, color: '#1c6b3c' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[68.98, 54.785], [69.07, 54.785], [69.07, 54.765], [68.98, 54.765], [68.98, 54.785]]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Поле Заречное', crop: 'Ячмень', area_ha: 310, color: '#d99a2b' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[69.1, 54.762], [69.185, 54.762], [69.185, 54.742], [69.1, 54.742], [69.1, 54.762]]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Поле Ленинское', crop: 'Рапс', area_ha: 275, color: '#b8860b' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[69.21, 54.79], [69.3, 54.79], [69.295, 54.768], [69.215, 54.77], [69.21, 54.79]]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Поле Южное', crop: 'Лён масличный', area_ha: 190, color: '#7c877e' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[69.03, 54.735], [69.12, 54.735], [69.115, 54.715], [69.035, 54.717], [69.03, 54.735]]],
      },
    },
  ],
};

const CENTER = [54.75, 69.13];

function legendHtml() {
  return DEMO_FIELDS.features
    .map(
      (f) => `
      <li>
        <span class="legend__swatch" style="background:${esc(f.properties.color)}"></span>
        <span>
          <strong>${esc(f.properties.name)}</strong><br />
          ${esc(f.properties.crop)}, ${esc(f.properties.area_ha)} га
        </span>
      </li>`
    )
    .join('');
}

export const mapView = {
  title: 'Карта полей',
  render() {
    return `
      <div class="page-head">
        <div>
          <h1>Карта полей</h1>
          <p class="page-head__sub">
            Поля команды. Слой карты переключается между схемой и спутником.
          </p>
        </div>
      </div>

      <div class="card">
        <div class="map-wrap"><div id="map"></div></div>
        <p class="muted" style="margin-top:10px">
          Контуры, названия, культуры и площади приведены для примера и не являются кадастровыми сведениями.
        </p>
        <ul class="legend">${legendHtml()}</ul>
      </div>`;
  },

  mount(root, ctx) {
    const container = root.querySelector('#map');
    if (!container) return;

    const map = L.map(container, { center: CENTER, zoom: 11, scrollWheelZoom: false });

    const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    });

    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution:
          'Спутниковые снимки &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics, GIS User Community',
      }
    );

    streets.addTo(map);

    L.control
      .layers(
        { 'OpenStreetMap (схема)': streets, 'Спутник (Esri World Imagery)': satellite },
        {},
        { collapsed: false }
      )
      .addTo(map);
    L.control.scale({ imperial: false }).addTo(map);

    const geoLayer = L.geoJSON(DEMO_FIELDS, {
      style: (feature) => ({
        color: feature.properties.color,
        weight: 2,
        fillColor: feature.properties.color,
        fillOpacity: 0.22,
      }),
      onEachFeature: (feature, layer) => {
        const p = feature.properties;
        layer.bindPopup(
          `<h4>${esc(p.name)}</h4>
           <div>Культура: ${esc(p.crop)}</div>
           <div>Площадь: ${esc(p.area_ha)} га</div>
           <div class="muted">Демонстрационный полигон.</div>`
        );
        layer.bindTooltip(`${p.name}, ${p.crop}, ${p.area_ha} га`, {
          permanent: true,
          direction: 'center',
          className: 'field-label',
        });
      },
    }).addTo(map);

    map.fitBounds(geoLayer.getBounds(), { padding: [24, 24] });

    // Подпись над полигоном: убираем стандартный белый фон, чтобы текст читался на любом слое.
    if (!document.getElementById('field-label-style')) {
      const style = document.createElement('style');
      style.id = 'field-label-style';
      style.textContent = `
        .field-label {
          background: rgba(255, 253, 248, 0.86);
          border: 0;
          box-shadow: none;
          color: #1f2a24;
          font-weight: 600;
          font-size: 12px;
          padding: 2px 6px;
          border-radius: 6px;
        }
        .field-label::before { display: none; }`;
      document.head.appendChild(style);
    }

    ctx.cleanups.push(() => {
      try {
        map.remove();
      } catch (err) {
        // карта уже удалена
      }
    });
  },
};
