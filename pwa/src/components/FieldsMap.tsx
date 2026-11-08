import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { polygonAreaHa } from '../lib/format';
import { CROP_LABELS } from '../lib/types';
import type { Field, GeoPolygon } from '../lib/types';

interface FieldsMapProps {
  fields: Field[];
  editable?: boolean;
  onSelect?: (field: Field) => void;
  onCreate?: (geometry: GeoPolygon, areaHa: number) => void;
}

const CENTER: [number, number] = [54.88, 69.17]; // Северный Казахстан

export function FieldsMap({ fields, editable = false, onSelect, onCreate }: FieldsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const fieldLayerRef = useRef<L.LayerGroup | null>(null);
  const drawLayerRef = useRef<L.LayerGroup | null>(null);
  const pointsRef = useRef<[number, number][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [pointCount, setPointCount] = useState(0);

  // Инициализация карты (один раз).
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { zoomControl: true }).setView(CENTER, 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);
    mapRef.current = map;
    fieldLayerRef.current = L.layerGroup().addTo(map);
    drawLayerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Отрисовка полигонов полей.
  useEffect(() => {
    const layer = fieldLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();

    const bounds: L.LatLngBounds[] = [];
    fields.forEach((field) => {
      const ring = field.geometry?.coordinates?.[0];
      if (!ring || ring.length < 3) return;
      const latlngs = ring.map(([lng, lat]) => [lat, lng] as [number, number]);
      const color = field.color || '#1e5a3c';
      const polygon = L.polygon(latlngs, {
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: 0.28
      });
      const area = field.area_ha ?? polygonAreaHa(ring);
      polygon.bindPopup(
        `<strong>${escapeHtml(field.name)}</strong><br/>` +
          `${escapeHtml(CROP_LABELS[field.crop] ?? field.crop)} · ${area.toFixed(1)} га`
      );
      polygon.on('click', () => onSelect?.(field));
      polygon.addTo(layer);
      bounds.push(polygon.getBounds());
    });

    if (bounds.length > 0 && !drawing) {
      const group = L.featureGroup(bounds.map((b) => L.rectangle(b)));
      map.fitBounds(group.getBounds().pad(0.2), { animate: false });
    }
  }, [fields, onSelect, drawing]);

  // Режим рисования нового поля.
  useEffect(() => {
    const map = mapRef.current;
    const drawLayer = drawLayerRef.current;
    if (!map || !drawLayer) return;

    if (!drawing) {
      drawLayer.clearLayers();
      pointsRef.current = [];
      setPointCount(0);
      map.getContainer().style.cursor = '';
      return;
    }

    map.getContainer().style.cursor = 'crosshair';
    const handleClick = (e: L.LeafletMouseEvent) => {
      pointsRef.current.push([e.latlng.lat, e.latlng.lng]);
      setPointCount(pointsRef.current.length);
      drawLayer.clearLayers();
      if (pointsRef.current.length >= 2) {
        L.polyline(pointsRef.current, { color: '#d4a23a', weight: 2, dashArray: '4 4' }).addTo(drawLayer);
      }
      pointsRef.current.forEach((p) => {
        L.circleMarker(p, { radius: 4, color: '#123524', fillColor: '#d4a23a', fillOpacity: 1 }).addTo(drawLayer);
      });
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [drawing]);

  const finishDrawing = () => {
    const points = pointsRef.current;
    if (points.length < 3) return;
    const ring = points.map(([lat, lng]) => [lng, lat]);
    ring.push(ring[0]); // замыкаем контур GeoJSON
    const geometry: GeoPolygon = { type: 'Polygon', coordinates: [ring] };
    const areaHa = polygonAreaHa(ring);
    onCreate?.(geometry, areaHa);
    setDrawing(false);
  };

  return (
    <div className="space-y-2">
      <div ref={containerRef} className="card h-[60vh] min-h-[320px] w-full overflow-hidden p-0" />
      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          {drawing ? (
            <>
              <span className="muted text-sm">Точек: {pointCount}. Минимум 3.</span>
              <button className="btn btn--gold btn--sm" onClick={finishDrawing} disabled={pointCount < 3} type="button">
                Сохранить границы
              </button>
              <button className="btn btn--ghost btn--sm" onClick={() => setDrawing(false)} type="button">
                Отмена
              </button>
            </>
          ) : (
            <button className="btn btn--ghost btn--sm" onClick={() => setDrawing(true)} type="button">
              Нарисовать новое поле
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}
