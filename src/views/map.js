// Карта полей: границы (Leaflet.draw) и метки на карте.
// Рисовать и менять границы может только роль «Фермер» (и администратор).

import L from '../leaflet-draw-setup.js';
import 'leaflet-draw';
import 'leaflet-draw/dist/leaflet.draw.css';
import area from '@turf/area';
import booleanIntersects from '@turf/boolean-intersects';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';

import {
  createField,
  createMark,
  createTask,
  deleteField,
  deleteMark,
  getMyTeamId,
  listFields,
  listMarks,
  listWorkers,
  updateField,
  updateMark,
} from '../data.js';
import { describeError } from '../supabase.js';
import { esc, confirmDialog, fmtDateTime, setBusy, showModal, skeletonList, toast, todayISO } from '../ui.js';
import { icon } from '../icons.js';
import { fmtNumber, t } from '../i18n.js';
import {
  CROPS,
  MARK_SEVERITIES,
  MARK_TYPES,
  cropColor,
  cropLabel,
  markTypeColor,
  markTypeLabel,
  severityColor,
  severityLabel,
} from '../fields.js';
import { FIELD_PHOTOS_BUCKET, compressImage, randomId, removeFile, signedUrl, uploadFile } from '../storage.js';

const CENTER = [54.75, 69.13];
const DrawEvent = (L.Draw && L.Draw.Event) || {};

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function fmtArea(value) {
  if (value === null || value === undefined) return '';
  return fmtNumber(Number(value), { maximumFractionDigits: 2 });
}

function toFeature(geometry) {
  return { type: 'Feature', properties: {}, geometry };
}

// Площадь полигона в гектарах (Turf считает квадратные метры).
function areaHa(geometry) {
  try {
    return area(toFeature(geometry)) / 10000;
  } catch (err) {
    return 0;
  }
}

function styleFor(color) {
  return { color, weight: 2, fillColor: color, fillOpacity: 0.22 };
}

// Первое поле, с которым пересекается новый контур (для предупреждения).
function firstIntersection(geometry, fields, skipId) {
  const target = toFeature(geometry);
  for (const f of fields) {
    if (!f.geometry || f.id === skipId) continue;
    try {
      if (booleanIntersects(target, toFeature(f.geometry))) return f;
    } catch (err) {
      /* некорректная геометрия пропускается */
    }
  }
  return null;
}

// Поле, в контур которого попала точка (или null, если точка вне полей).
function fieldAtPoint(lat, lng, fields) {
  const point = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } };
  for (const f of fields) {
    if (!f.geometry) continue;
    try {
      if (booleanPointInPolygon(point, toFeature(f.geometry))) return f;
    } catch (err) {
      /* пропускаем некорректную геометрию */
    }
  }
  return null;
}

function legendHtml(fields) {
  const crops = [];
  fields.forEach((f) => {
    if (f.geometry && !crops.includes(f.crop)) crops.push(f.crop);
  });
  if (!crops.length) return '';
  return crops
    .map(
      (crop) => `
      <li>
        <span class="legend__swatch" style="background:${cropColor(crop)}"></span>
        <span>${esc(cropLabel(crop))}</span>
      </li>`
    )
    .join('');
}

function fieldsListHtml(fields, canDraw) {
  if (!fields.length) return `<div class="empty">${esc(t('map.no_fields'))}</div>`;
  return `<ul class="list">${fields
    .map((f) => {
      const color = f.color || cropColor(f.crop);
      const areaText = f.area_ha != null ? `${fmtArea(f.area_ha)} ${esc(t('unit.ha'))}` : esc(t('map.no_boundary'));
      return `
        <li>
          <div class="row">
            <span class="legend__swatch" style="background:${esc(color)};margin-top:3px"></span>
            <div class="row__main">
              <div class="row__title">${esc(f.name)}</div>
              <div class="row__meta"><span>${esc(cropLabel(f.crop))}</span><span>${areaText}</span></div>
            </div>
            ${
              canDraw
                ? `<button class="btn btn--ghost btn--icon js-field-zoom" data-id="${esc(f.id)}" title="${esc(
                    t('map.zoom')
                  )}">${icon('pin', 15)}</button>
                   ${
                     f.geometry
                       ? `<button class="btn btn--ghost btn--icon js-field-erase" data-id="${esc(f.id)}" title="${esc(
                           t('map.erase_boundary')
                         )}">${icon('close', 15)}</button>`
                       : ''
                   }
                   <button class="btn btn--ghost btn--icon js-field-del" data-id="${esc(f.id)}" title="${esc(
                     t('common.delete')
                   )}">${icon('trash', 15)}</button>`
                : ''
            }
          </div>
        </li>`;
    })
    .join('')}</ul>`;
}

function marksListHtml(marks) {
  if (!marks.length) return `<div class="empty">${esc(t('mark.empty'))}</div>`;
  return `<ul class="list">${marks
    .map((m) => {
      const resolved = m.status === 'resolved';
      return `
        <li>
          <div class="row js-mark-open" data-id="${esc(m.id)}" role="button" tabindex="0">
            <span class="mark-dot" style="background:${severityColor(m.severity)}"></span>
            <div class="row__main">
              <div class="row__title${resolved ? ' is-done' : ''}">${esc(markTypeLabel(m.type))}</div>
              <div class="row__meta">
                <span>${esc(severityLabel(m.severity))}</span>
                <span>${esc(m.field ? m.field.name : t('mark.outside'))}</span>
                <span>${esc(fmtDateTime(m.created_at))}</span>
              </div>
              ${m.note ? `<div class="muted">${esc(m.note)}</div>` : ''}
            </div>
            ${resolved ? `<span class="pill pill--muted">${esc(t('mark.status.resolved'))}</span>` : ''}
          </div>
        </li>`;
    })
    .join('')}</ul>`;
}

// ---------- Форма поля (создание и редактирование контура) ----------
function openFieldForm({ mode, geometry, areaHaValue, intersect, deps }) {
  const { field } = deps;
  const isEdit = mode === 'edit';
  const warn = intersect
    ? `<p class="warn-note">${icon('warning', 14)} ${esc(t('map.intersect_warn', { name: intersect.name }))}</p>`
    : '';
  const cropOptions = CROPS.map(
    (c) => `<option value="${c.key}" ${field && field.crop === c.key ? 'selected' : ''}>${esc(cropLabel(c.key))}</option>`
  ).join('');

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const { root } = showModal({
      title: isEdit ? t('map.edit_field') : t('map.new_field'),
      body: `
        <div class="field">
          <label for="ff-name">${esc(t('map.field_name'))}</label>
          <input class="input" id="ff-name" type="text" value="${esc(field ? field.name : '')}" placeholder="${esc(
            t('map.field_name_placeholder')
          )}" />
        </div>
        <div class="field">
          <label for="ff-crop">${esc(t('map.field_crop'))}</label>
          <select class="select" id="ff-crop">${cropOptions}</select>
        </div>
        <p class="muted">${esc(t('map.field_area'))}: ${esc(fmtArea(areaHaValue))} ${esc(t('unit.ha'))}</p>
        ${warn}
        <p class="error-text" id="ff-error" hidden></p>`,
      actions: [
        { label: t('common.cancel'), className: 'btn--ghost', onClick: () => finish(false) },
        {
          label: t('common.save'),
          className: 'btn',
          closeOnClick: false,
          onClick: async ({ close, modal: root2 }) => {
            const nameEl = root2.querySelector('#ff-name');
            const name = nameEl.value.trim();
            const errorEl = root2.querySelector('#ff-error');
            if (!name) {
              errorEl.textContent = t('map.error_name');
              errorEl.hidden = false;
              return false;
            }
            const crop = root2.querySelector('#ff-crop').value;
            const btn = root2.querySelector('.modal__actions .btn:last-child');
            setBusy(btn, true, t('common.wait'));
            try {
              if (isEdit) {
                await updateField(field.id, { name, crop, color: cropColor(crop), geometry, area_ha: round2(areaHaValue) });
                toast(t('map.updated'), 'ok');
              } else {
                await createField({ name, crop, color: cropColor(crop), geometry, area_ha: round2(areaHaValue) });
                toast(t('map.saved'), 'ok');
              }
              close();
              finish(true);
            } catch (err) {
              errorEl.textContent = describeError(err);
              errorEl.hidden = false;
              setBusy(btn, false);
              return false;
            }
          },
        },
      ],
      onMount: (root2) => {
        root2.addEventListener('click', (e) => {
          if (e.target === root2) finish(false);
        });
      },
    });

    const observer = new MutationObserver(() => {
      if (!document.body.contains(root)) {
        observer.disconnect();
        finish(false);
      }
    });
    observer.observe(document.body, { childList: true });
  });
}

// ---------- Форма метки ----------
function openMarkForm(latlng, deps) {
  const { fields, teamId } = deps;
  const field = fieldAtPoint(latlng.lat, latlng.lng, fields);
  const typeOptions = MARK_TYPES.map((m) => `<option value="${m.key}">${esc(markTypeLabel(m.key))}</option>`).join('');
  const severityOptions = MARK_SEVERITIES.map(
    (s) => `<option value="${s.key}" ${s.key === 'medium' ? 'selected' : ''}>${esc(severityLabel(s.key))}</option>`
  ).join('');

  showModal({
    title: t('mark.new'),
    body: `
      <div class="stack">
        <div class="muted">${icon('pin', 14)} ${esc(t('mark.field'))}: ${
      field ? esc(field.name) : esc(t('mark.outside'))
    }</div>
        <div class="field">
          <label for="mf-type">${esc(t('mark.type'))}</label>
          <select class="select" id="mf-type">${typeOptions}</select>
        </div>
        <div class="field">
          <label for="mf-sev">${esc(t('mark.severity'))}</label>
          <select class="select" id="mf-sev">${severityOptions}</select>
        </div>
        <div class="field">
          <label for="mf-note">${esc(t('mark.note'))}</label>
          <textarea class="textarea" id="mf-note" placeholder="${esc(t('mark.note_placeholder'))}"></textarea>
        </div>
        <div class="field">
          <label for="mf-photo">${esc(t('mark.photo'))}</label>
          <input class="input" id="mf-photo" type="file" accept="image/*" capture="environment" />
          <p class="hint">${esc(t('mark.photo_hint'))}</p>
        </div>
        <p class="error-text" id="mf-error" hidden></p>
      </div>`,
    actions: [
      { label: t('common.cancel'), className: 'btn--ghost' },
      {
        label: t('mark.save'),
        className: 'btn',
        closeOnClick: false,
        onClick: async ({ close, modal: root }) => {
          const errorEl = root.querySelector('#mf-error');
          const btn = root.querySelector('.modal__actions .btn:last-child');
          setBusy(btn, true, t('common.wait'));
          try {
            let photoPath = null;
            const fileInput = root.querySelector('#mf-photo');
            const file = fileInput.files && fileInput.files[0];
            if (file) {
              const blob = await compressImage(file);
              photoPath = `${teamId}/photos/${randomId()}.jpg`;
              await uploadFile(FIELD_PHOTOS_BUCKET, photoPath, blob);
            }
            await createMark({
              field_id: field ? field.id : null,
              type: root.querySelector('#mf-type').value,
              severity: root.querySelector('#mf-sev').value,
              note: root.querySelector('#mf-note').value.trim() || null,
              photo_path: photoPath,
              lat: latlng.lat,
              lng: latlng.lng,
            });
            toast(t('mark.created'), 'ok');
            close();
            await deps.onChanged();
          } catch (err) {
            errorEl.textContent = describeError(err);
            errorEl.hidden = false;
            setBusy(btn, false);
          }
          return false;
        },
      },
    ],
  });
}

// ---------- Карточка метки ----------
function openMarkCard(mark, deps) {
  const { ctx } = deps;
  const me = ctx.profile.id;
  const canEdit = mark.created_by === me || ctx.profile.role === 'farmer' || ctx.isAdmin;
  const resolved = mark.status === 'resolved';

  const { close } = showModal({
    title: t('mark.card_title'),
    body: `
      <div class="stack">
        <div class="inline">
          <span class="pill" style="border-color:${severityColor(mark.severity)};color:${severityColor(
      mark.severity
    )}">${esc(severityLabel(mark.severity))}</span>
          <span class="pill pill--muted">${esc(resolved ? t('mark.status.resolved') : t('mark.status.open'))}</span>
        </div>
        <div class="row__title">${esc(markTypeLabel(mark.type))}</div>
        ${mark.note ? `<p>${esc(mark.note)}</p>` : ''}
        <div class="muted">${esc(mark.field ? mark.field.name : t('mark.outside'))} · ${esc(
      mark.author ? mark.author.name : ''
    )} · ${esc(fmtDateTime(mark.created_at))}</div>
        <div id="mk-photo"></div>
        ${
          canEdit
            ? `<div class="inline">
                 <button class="btn btn--sm" id="mk-task" type="button">${icon('plus', 15)} ${esc(t('mark.create_task'))}</button>
                 <button class="btn btn--ghost btn--sm" id="mk-status" type="button">${icon('check', 15)} ${esc(
                resolved ? t('mark.reopen') : t('mark.resolve')
              )}</button>
                 <button class="btn btn--danger btn--sm" id="mk-del" type="button">${icon('trash', 15)} ${esc(
                t('common.delete')
              )}</button>
               </div>`
            : ''
        }
        <p class="error-text" id="mk-error" hidden></p>
      </div>`,
    onMount: async (root) => {
      const photoEl = root.querySelector('#mk-photo');
      if (mark.photo_path) {
        photoEl.innerHTML = `<div class="muted">${esc(t('common.wait'))}</div>`;
        try {
          const url = await signedUrl(FIELD_PHOTOS_BUCKET, mark.photo_path);
          photoEl.innerHTML = url
            ? `<a href="${esc(url)}" target="_blank" rel="noopener"><img class="mark-photo" src="${esc(url)}" alt="${esc(
                t('mark.photo')
              )}" /></a>`
            : '';
        } catch (err) {
          photoEl.innerHTML = '';
        }
      }

      const taskBtn = root.querySelector('#mk-task');
      if (taskBtn) {
        taskBtn.addEventListener('click', () => {
          close();
          openTaskForm(deps, {
            title: markTypeLabel(mark.type),
            description: `${mark.field ? mark.field.name : t('mark.outside')}. ${mark.note || ''}`.trim(),
            assigneeId: mark.created_by,
          });
        });
      }

      const statusBtn = root.querySelector('#mk-status');
      if (statusBtn) {
        statusBtn.addEventListener('click', async () => {
          statusBtn.disabled = true;
          try {
            await updateMark(mark.id, {
              status: resolved ? 'open' : 'resolved',
              resolved_at: resolved ? null : new Date().toISOString(),
            });
            toast(t('mark.status_changed'), 'ok');
            close();
            await deps.onChanged();
          } catch (err) {
            toast(describeError(err), 'error');
            statusBtn.disabled = false;
          }
        });
      }

      const delBtn = root.querySelector('#mk-del');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: t('mark.delete_title'),
            text: t('mark.delete_text'),
            confirmLabel: t('common.delete'),
            danger: true,
          });
          if (!ok) return;
          try {
            await deleteMark(mark.id);
            if (mark.photo_path) {
              try {
                await removeFile(FIELD_PHOTOS_BUCKET, mark.photo_path);
              } catch (err) {
                /* файл мог быть уже удалён */
              }
            }
            toast(t('mark.deleted'), 'ok');
            close();
            await deps.onChanged();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      }
    },
  });
}

// ---------- Быстрое создание задачи из метки ----------
function openTaskForm(deps, { title = '', description = '', assigneeId = null } = {}) {
  const { workers } = deps;
  const options = workers
    .map((w) => `<option value="${esc(w.id)}" ${w.id === assigneeId ? 'selected' : ''}>${esc(w.name)}</option>`)
    .join('');

  showModal({
    title: t('mark.task_title'),
    body: `
      <div class="field">
        <label for="mt-title">${esc(t('tasks.field_title'))}</label>
        <input class="input" id="mt-title" type="text" value="${esc(title)}" />
      </div>
      <div class="field">
        <label for="mt-desc">${esc(t('tasks.field_desc'))}</label>
        <textarea class="textarea" id="mt-desc">${esc(description)}</textarea>
      </div>
      <div class="grid grid--2">
        <div class="field">
          <label for="mt-assignee">${esc(t('tasks.field_assignee'))}</label>
          <select class="select" id="mt-assignee">${
            options || `<option value="">${esc(t('tasks.no_workers'))}</option>`
          }</select>
        </div>
        <div class="field">
          <label for="mt-due">${esc(t('tasks.field_due'))}</label>
          <input class="input" id="mt-due" type="date" value="${todayISO()}" />
        </div>
      </div>
      <p class="error-text" id="mt-error" hidden></p>`,
    actions: [
      { label: t('common.cancel'), className: 'btn--ghost' },
      {
        label: t('tasks.create'),
        className: 'btn',
        closeOnClick: false,
        onClick: async ({ close, modal: root }) => {
          const errorEl = root.querySelector('#mt-error');
          const titleVal = root.querySelector('#mt-title').value.trim();
          if (!titleVal) {
            errorEl.textContent = t('tasks.error_title');
            errorEl.hidden = false;
            return false;
          }
          const assignee = root.querySelector('#mt-assignee').value;
          if (!assignee) {
            errorEl.textContent = t('tasks.error_assignee');
            errorEl.hidden = false;
            return false;
          }
          const btn = root.querySelector('.modal__actions .btn:last-child');
          setBusy(btn, true, t('tasks.saving'));
          try {
            await createTask({
              title: titleVal,
              description: root.querySelector('#mt-desc').value.trim() || null,
              due_date: root.querySelector('#mt-due').value || null,
              assignee_id: assignee,
            });
            toast(t('tasks.created'), 'ok');
            close();
          } catch (err) {
            errorEl.textContent = describeError(err);
            errorEl.hidden = false;
            setBusy(btn, false);
            return false;
          }
          return false;
        },
      },
    ],
  });
}

export const mapView = {
  title: 'nav.map',
  render(ctx) {
    const canDraw = ctx.profile.role === 'farmer' || ctx.isAdmin;
    return `
      <div class="page-head">
        <div>
          <h1>${esc(t('map.page_title'))}</h1>
          <p class="page-head__sub">${esc(t('map.sub'))}</p>
        </div>
      </div>

      <div class="card">
        <div class="map-controls">
          <button class="btn btn--ghost btn--sm" id="mark-place" type="button">${icon('pin', 15)} ${esc(
      t('mark.place')
    )}</button>
          <button class="btn btn--ghost btn--sm" id="mark-gps" type="button">${icon('map', 15)} ${esc(t('mark.gps'))}</button>
          <span class="muted" id="map-mode"></span>
        </div>
        <div class="map-wrap"><div id="map"></div></div>
        <p class="muted" style="margin-top:10px">${esc(canDraw ? t('map.note') : t('map.farmer_only'))}</p>
        <ul class="legend" id="map-legend"></ul>
      </div>

      <div class="grid grid--2">
        <div class="card">
          <div class="card__head"><h2 class="card__title">${esc(t('map.field_list'))}</h2></div>
          <div id="fields-list">${skeletonList(3)}</div>
        </div>
        <div class="card">
          <div class="card__head"><h2 class="card__title">${esc(t('mark.list_title'))}</h2></div>
          <div id="marks-list">${skeletonList(3)}</div>
        </div>
      </div>`;
  },

  async mount(root, ctx) {
    const container = root.querySelector('#map');
    if (!container) return;

    const canDraw = ctx.profile.role === 'farmer' || ctx.isAdmin;
    const legendEl = root.querySelector('#map-legend');
    const fieldsEl = root.querySelector('#fields-list');
    const marksEl = root.querySelector('#marks-list');
    const modeEl = root.querySelector('#map-mode');

    let fields = [];
    let marks = [];
    let workers = [];
    let teamId = null;
    let markMode = false;
    let fitted = false;

    const map = L.map(container, { center: CENTER, zoom: 11, scrollWheelZoom: false });

    const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    });
    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: t('map.attr.satellite') }
    );
    streets.addTo(map);
    L.control
      .layers({ [t('map.layer.streets')]: streets, [t('map.layer.satellite')]: satellite }, {}, { collapsed: false })
      .addTo(map);
    L.control.scale({ imperial: false }).addTo(map);

    const drawGroup = L.featureGroup().addTo(map);
    const marksGroup = L.layerGroup().addTo(map);
    const fieldLayers = new Map();

    const deps = {
      ctx,
      workers,
      get fields() {
        return fields;
      },
      get teamId() {
        return teamId;
      },
      onChanged: async () => {
        await reloadAll();
      },
    };

    // ----- Границы полей -----
    async function reloadFields() {
      fields = await listFields();
      drawGroup.clearLayers();
      fieldLayers.clear();
      fields.forEach((f) => {
        if (!f.geometry) return;
        const coords = f.geometry.coordinates && f.geometry.coordinates[0];
        if (!coords) return;
        const color = f.color || cropColor(f.crop);
        const latlngs = coords.map(([lng, lat]) => [lat, lng]);
        const layer = L.polygon(latlngs, styleFor(color));
        layer.__fieldId = f.id;
        layer.bindPopup(
          `<h4>${esc(f.name)}</h4>
           <div>${esc(t('map.popup.crop', { value: cropLabel(f.crop) }))}</div>
           <div>${esc(t('map.popup.area', { value: fmtArea(f.area_ha) }))}</div>`
        );
        layer.bindTooltip(`${f.name}, ${fmtArea(f.area_ha)} ${t('unit.ha')}`, {
          permanent: true,
          direction: 'center',
          className: 'field-label',
        });
        drawGroup.addLayer(layer);
        fieldLayers.set(f.id, layer);
      });

      legendEl.innerHTML = legendHtml(fields);
      fieldsEl.innerHTML = fieldsListHtml(fields, canDraw);
      wireFieldsList();

      if (!fitted && fieldLayers.size) {
        try {
          map.fitBounds(drawGroup.getBounds(), { padding: [24, 24] });
          fitted = true;
        } catch (err) {
          /* пустые границы */
        }
      }
    }

    function wireFieldsList() {
      fieldsEl.querySelectorAll('.js-field-zoom').forEach((btn) => {
        btn.addEventListener('click', () => {
          const layer = fieldLayers.get(btn.dataset.id);
          if (layer) map.fitBounds(layer.getBounds(), { padding: [24, 24] });
        });
      });

      fieldsEl.querySelectorAll('.js-field-erase').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const yep = await confirmDialog({
            title: t('map.erase_title'),
            text: t('map.erase_text'),
            confirmLabel: t('map.erase_boundary'),
          });
          if (!yep) return;
          try {
            await updateField(btn.dataset.id, { geometry: null, area_ha: null });
            toast(t('map.boundary_erased'), 'ok');
            await reloadFields();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });

      fieldsEl.querySelectorAll('.js-field-del').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const field = fields.find((f) => f.id === btn.dataset.id);
          const yep = await confirmDialog({
            title: t('map.delete_title'),
            text: t('map.delete_text', { name: field ? field.name : '' }),
            confirmLabel: t('common.delete'),
            danger: true,
          });
          if (!yep) return;
          try {
            await deleteField(btn.dataset.id);
            toast(t('map.deleted'), 'ok');
            await reloadFields();
          } catch (err) {
            toast(describeError(err), 'error');
          }
        });
      });
    }

    // ----- Метки -----
    async function reloadMarks() {
      marks = await listMarks();
      marksGroup.clearLayers();
      marks.forEach((m) => {
        const marker = L.circleMarker([m.lat, m.lng], {
          radius: 8,
          color: '#fff',
          weight: 2,
          fillColor: severityColor(m.severity),
          fillOpacity: 1,
        });
        marker.bindTooltip(markTypeLabel(m.type));
        marker.on('click', () => openMarkCard(m, deps));
        marksGroup.addLayer(marker);
      });
      marksEl.innerHTML = marksListHtml(marks);
      marksEl.querySelectorAll('.js-mark-open').forEach((row) => {
        const open = () => {
          const mark = marks.find((m) => m.id === row.dataset.id);
          if (mark) openMarkCard(mark, deps);
        };
        row.addEventListener('click', open);
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') open();
        });
      });
    }

    async function reloadAll() {
      try {
        await Promise.all([reloadFields(), reloadMarks()]);
      } catch (err) {
        toast(describeError(err), 'error');
      }
    }

    // ----- Режим постановки метки по клику -----
    function setMarkMode(on) {
      markMode = on;
      container.style.cursor = on ? 'crosshair' : '';
      modeEl.textContent = on ? t('mark.mode_on') : '';
    }

    map.on('click', (e) => {
      if (!markMode) return;
      setMarkMode(false);
      openMarkForm(e.latlng, deps);
    });

    root.querySelector('#mark-place').addEventListener('click', () => setMarkMode(!markMode));

    root.querySelector('#mark-gps').addEventListener('click', () => {
      if (!navigator.geolocation) {
        toast(t('mark.geo_error'), 'error');
        return;
      }
      toast(t('mark.locating'), 'info');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const latlng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          map.setView([latlng.lat, latlng.lng], 15);
          openMarkForm(latlng, deps);
        },
        () => toast(t('mark.geo_error'), 'error'),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

    // ----- Рисование/редактирование границ (только фермер) -----
    const drawReady = canDraw && !!(L.Control && L.Control.Draw) && !!DrawEvent.CREATED;
    if (drawReady) {
      const drawControl = new L.Control.Draw({
        position: 'topright',
        draw: {
          polyline: false,
          marker: false,
          circle: false,
          circlemarker: false,
          rectangle: false,
          polygon: { allowIntersection: true, showArea: false, shapeOptions: styleFor(cropColor('wheat')) },
        },
        edit: { featureGroup: drawGroup, remove: false },
      });
      map.addControl(drawControl);

      map.on(DrawEvent.DRAWSTART, () => setMarkMode(false));

      map.on(DrawEvent.CREATED, async (e) => {
        const layer = e.layer;
        const geometry = layer.toGeoJSON().geometry;
        const areaValue = areaHa(geometry);
        const intersect = firstIntersection(geometry, fields, null);
        layer.setStyle(styleFor(cropColor('wheat')));
        drawGroup.addLayer(layer);
        const saved = await openFieldForm({
          mode: 'create',
          geometry,
          areaHaValue: areaValue,
          intersect,
          deps: { ...deps, field: null },
        });
        if (!saved) {
          drawGroup.removeLayer(layer);
          return;
        }
        await reloadFields();
      });

      map.on(DrawEvent.EDITED, async (e) => {
        const layers = [];
        e.layers.eachLayer((l) => layers.push(l));
        for (const layer of layers) {
          const field = fields.find((f) => f.id === layer.__fieldId);
          if (!field) continue;
          const geometry = layer.toGeoJSON().geometry;
          const areaValue = areaHa(geometry);
          const intersect = firstIntersection(geometry, fields, field.id);
          const saved = await openFieldForm({
            mode: 'edit',
            geometry,
            areaHaValue: areaValue,
            intersect,
            deps: { ...deps, field },
          });
          if (!saved) break;
        }
        await reloadFields();
      });
    }

    ctx.cleanups.push(() => {
      try {
        map.remove();
      } catch (err) {
        /* карта уже удалена */
      }
    });

    try {
      [teamId, workers] = await Promise.all([getMyTeamId(), listWorkers()]);
    } catch (err) {
      toast(describeError(err), 'error');
    }
    await reloadAll();
  },
};
