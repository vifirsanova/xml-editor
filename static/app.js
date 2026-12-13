// ==== состояние ====
let scale = 1;
let xmlDoc = null;
let nodeSeq = 0;
let dirty = false;
const canvas = document.getElementById('canvas');
const wrap = document.getElementById('wrap');
const linesSvg = document.getElementById('lines');
const nodes = new Map();
const nodeOrder = [];
const fileStatus = new Map();

const btnSave = document.getElementById('btn-save');
const saveStatus = document.getElementById('save-status');

// ==== dirty ====
function markDirty() {
  if (dirty) return;
  dirty = true;
  btnSave.disabled = false;
  saveStatus.textContent = '● не сохранено';
  saveStatus.style.color = '#b5a06a';
}
function markClean() {
  dirty = false;
  btnSave.disabled = true;
  saveStatus.textContent = '';
}

window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// ==== масштаб ====
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && (e.key === '=' || e.key === '+')) {
    e.preventDefault();
    scale = Math.min(3, scale + 0.1);
    applyScale();
  } else if (e.ctrlKey && e.key === '-') {
    e.preventDefault();
    scale = Math.max(0.3, scale - 0.1);
    applyScale();
  } else if (e.ctrlKey && e.key === '0') {
    e.preventDefault();
    scale = 1;
    applyScale();
  }
});

function applyScale() {
  canvas.style.transform = `scale(${scale})`;
  canvas.style.width = (2400 * scale) + 'px';
  canvas.style.height = (1400 * scale) + 'px';
}

// ==== загрузка XML ====
async function loadXml() {
  const res = await fetch('/api/xml');
  if (!res.ok) {
    document.getElementById('status').textContent = 'не удалось загрузить XML';
    return;
  }
  const text = await res.text();
  xmlDoc = new DOMParser().parseFromString(text, 'application/xml');
  if (xmlDoc.querySelector('parsererror')) {
    document.getElementById('status').textContent = 'ошибка парсинга XML';
    return;
  }
  markClean();
  await buildAll();
}

// ==== проверка файлов ====
async function checkAllFiles() {
  const paths = new Set();
  xmlDoc.querySelectorAll('story > scene').forEach(scene => {
    const bg = scene.querySelector('bg')?.textContent?.trim();
    const music = scene.querySelector('music')?.textContent?.trim();
    if (bg) paths.add(bg);
    if (music) paths.add(music);
  });
  if (paths.size === 0) {
    fileStatus.clear();
    return;
  }
  const res = await fetch('/api/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths: Array.from(paths) })
  });
  if (res.ok) {
    const data = await res.json();
    fileStatus.clear();
    Object.entries(data).forEach(([k, v]) => fileStatus.set(k, v));
  }
}

// ==== построение ====
async function buildAll() {
  nodes.forEach(el => el.remove());
  nodes.clear();
  nodeOrder.length = 0;
  linesSvg.innerHTML = '';

  await checkAllFiles();

  const scenes = xmlDoc.querySelectorAll('story > scene');
  let autoIndex = 0;
  scenes.forEach(scene => {
    const id = scene.getAttribute('id') || ('scene_' + (++nodeSeq));
    if (!scene.getAttribute('id')) scene.setAttribute('id', id);
    const x = parseInt(scene.getAttribute('x') || String(460 + (autoIndex % 4) * 280));
    const y = parseInt(scene.getAttribute('y') || String(160 + Math.floor(autoIndex / 4) * 260));
    autoIndex++;
    scene.setAttribute('x', x);
    scene.setAttribute('y', y);

    const el = makeNodeEl(scene, x, y);
    canvas.appendChild(el);
    nodes.set(id, el);
    nodeOrder.push(id);
  });

  redrawLines();
  updateStatus();
}

function makeNodeEl(scene, x, y) {
  const id = scene.getAttribute('id');
  const bg = (scene.querySelector('bg')?.textContent || '').trim();
  const music = (scene.querySelector('music')?.textContent || '').trim();
  const text = (scene.querySelector('text')?.textContent || '');
  const choices = Array.from(scene.querySelectorAll('choice > option')).map(o => ({
    text: o.textContent,
    target: o.getAttribute('target') || ''
  }));

  const el = document.createElement('div');
  el.className = 'node scene';
  el.id = 'n-' + id;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.dataset.sceneId = id;

  const bgOk = bg ? (fileStatus.get(bg) === true) : null;
  const musicOk = music ? (fileStatus.get(music) === true) : null;
  if ((bg && bgOk === false) || (music && musicOk === false)) el.classList.add('bad');

  const bgClass = bg ? (bgOk ? 'ok' : 'bad') : 'bad';
  const musicClass = music ? (musicOk ? 'ok' : 'bad') : 'bad';
  const bgName = bg ? bg.split('/').pop() : '—';
  const musicName = music ? music.split('/').pop() : '—';

  el.innerHTML = `
    <div class="node-header">
      <span>${escapeHtml(id)}</span>
      <span class="node-badge">scene</span>
    </div>
    <div class="thumb">${bg ? `<img src="/${escapeAttr(bg)}" onerror="this.parentNode.textContent='не загрузилось'">` : 'нет изображения'}</div>
    <div class="node-text">${escapeHtml(text)}</div>
    <div class="node-audio">
      <span class="play" data-audio="/${escapeAttr(music)}">▶</span>
      <span class="name">${escapeHtml(musicName)}</span>
    </div>
    <div class="node-paths">
      bg: <span class="${bgClass}">${escapeHtml(bgName)}</span> ·
      music: <span class="${musicClass}">${escapeHtml(musicName)}</span>
    </div>
    <div class="choice-tags" style="margin-top:6px;"></div>
  `;

  const tags = el.querySelector('.choice-tags');
  choices.forEach(c => {
    const tag = document.createElement('span');
    tag.className = 'choice-tag';
    tag.textContent = `${c.text} → ${c.target}`;
    tags.appendChild(tag);
  });

  el.querySelector('.play').addEventListener('click', (e) => {
    e.stopPropagation();
    const src = e.currentTarget.dataset.audio;
    if (!src || src === '/') return;
    new Audio(src).play().catch(() => {});
  });

  el.addEventListener('mousedown', startDrag);
  el.addEventListener('dblclick', (e) => {
    e.preventDefault();
    openEditor(el);
  });

  return el;
}

// ==== стрелки ====
function nodeRect(el) {
  return {
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top),
    w: el.offsetWidth,
    h: el.offsetHeight
  };
}

function edgePoint(el, tx, ty) {
  const r = nodeRect(el);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const dx = tx - cx, dy = ty - cy;
  const hw = r.w / 2, hh = r.h / 2;
  if (Math.abs(dx) * hh > Math.abs(dy) * hw) {
    return { x: cx + Math.sign(dx) * hw, y: cy + dy * (hw / Math.abs(dx)) };
  }
  return { x: cx + dx * (hh / Math.abs(dy)), y: cy + Math.sign(dy) * hh };
}

function drawArrow(fromEl, toEl, isBack) {
  const fr = nodeRect(fromEl), tr = nodeRect(toEl);
  const p1 = edgePoint(fromEl, tr.x + tr.w / 2, tr.y + tr.h / 2);
  const p2 = edgePoint(toEl, fr.x + fr.w / 2, fr.y + fr.h / 2);

  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  if (isBack) g.setAttribute('class', 'back');

  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', p1.x);
  line.setAttribute('y1', p1.y);
  line.setAttribute('x2', p2.x);
  line.setAttribute('y2', p2.y);
  g.appendChild(line);

  const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  const size = 9;
  const ax = p2.x - Math.cos(angle) * size;
  const ay = p2.y - Math.sin(angle) * size;
  const lx = ax + Math.cos(angle + Math.PI / 2) * size * 0.5;
  const ly = ay + Math.sin(angle + Math.PI / 2) * size * 0.5;
  const rx = ax + Math.cos(angle - Math.PI / 2) * size * 0.5;
  const ry = ay + Math.sin(angle - Math.PI / 2) * size * 0.5;
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
  poly.setAttribute('points', `${p2.x},${p2.y} ${lx},${ly} ${rx},${ry}`);
  g.appendChild(poly);

  linesSvg.appendChild(g);
}

function isBackEdge(fromId, toId) {
  const fi = nodeOrder.indexOf(fromId);
  const ti = nodeOrder.indexOf(toId);
  if (fi === -1 || ti === -1) return false;
  return ti <= fi;
}

function redrawLines() {
  linesSvg.innerHTML = '';
  if (!xmlDoc) return;
  xmlDoc.querySelectorAll('story > scene').forEach(scene => {
    const fromId = scene.getAttribute('id');
    const fromEl = nodes.get(fromId);
    if (!fromEl) return;
    scene.querySelectorAll('choice > option').forEach(opt => {
      const target = opt.getAttribute('target');
      const toEl = nodes.get(target);
      if (!toEl) return;
      drawArrow(fromEl, toEl, isBackEdge(fromId, target));
    });
  });
}

// ==== перетаскивание ====
let dragEl = null;
let dragOffX = 0, dragOffY = 0;
let moved = false;

function startDrag(e) {
  if (e.target.classList.contains('play') || e.target.classList.contains('edit-field')) return;
  if (e.currentTarget.classList.contains('editing')) return;
  dragEl = e.currentTarget;
  moved = false;
  const rect = dragEl.getBoundingClientRect();
  dragOffX = (e.clientX - rect.left) / scale;
  dragOffY = (e.clientY - rect.top) / scale;
  document.querySelectorAll('.node').forEach(n => n.classList.remove('selected'));
  dragEl.classList.add('selected');
  document.addEventListener('mousemove', onDrag);
  document.addEventListener('mouseup', endDrag);
}

function onDrag(e) {
  if (!dragEl) return;
  moved = true;
  const wrapRect = wrap.getBoundingClientRect();
  let x = (e.clientX - wrapRect.left + wrap.scrollLeft) / scale - dragOffX;
  let y = (e.clientY - wrapRect.top + wrap.scrollTop) / scale - dragOffY;
  x = Math.max(0, x);
  y = Math.max(0, y);
  dragEl.style.left = x + 'px';
  dragEl.style.top = y + 'px';
  redrawLines();
}

function endDrag() {
  if (dragEl && moved) {
    const id = dragEl.dataset.sceneId;
    const scene = xmlDoc.querySelector(`story > scene[id="${id}"]`);
    if (scene) {
      scene.setAttribute('x', Math.round(parseFloat(dragEl.style.left)));
      scene.setAttribute('y', Math.round(parseFloat(dragEl.style.top)));
      markDirty();
    }
  }
  dragEl = null;
  document.removeEventListener('mousemove', onDrag);
  document.removeEventListener('mouseup', endDrag);
}

// ==== инлайн-редактор ====
function openEditor(el) {
  if (el.classList.contains('editing')) return;
  const id = el.dataset.sceneId;
  const scene = xmlDoc.querySelector(`story > scene[id="${id}"]`);
  if (!scene) return;

  const curId = scene.getAttribute('id');
  const curBg = scene.querySelector('bg')?.textContent || '';
  const curMusic = scene.querySelector('music')?.textContent || '';
  const curText = scene.querySelector('text')?.textContent || '';
  const curChoices = Array.from(scene.querySelectorAll('choice > option')).map(o => ({
    text: o.textContent,
    target: o.getAttribute('target') || ''
  }));

  el.classList.add('editing');

  const bgOk = curBg ? (fileStatus.get(curBg) === true) : null;
  const musicOk = curMusic ? (fileStatus.get(curMusic) === true) : null;

  el.innerHTML = `
    <div class="node-header"><span>редактирование</span><span class="node-badge">edit</span></div>
    <div class="edit-label">id</div>
    <input class="edit-field" id="f-id" value="${escapeAttr(curId)}">
    <div class="edit-label">bg (путь)</div>
    <div class="edit-row">
      <input class="edit-field" id="f-bg" value="${escapeAttr(curBg)}" placeholder="images/bg.png">
      <span class="edit-status" id="s-bg" style="color:${bgOk ? '#98c379' : '#e06c75'}">${curBg ? (bgOk ? '✓' : '✗') : ''}</span>
    </div>
    <div class="edit-label">music (путь)</div>
    <div class="edit-row">
      <input class="edit-field" id="f-music" value="${escapeAttr(curMusic)}" placeholder="audio/music.mp3">
      <span class="edit-status" id="s-music" style="color:${musicOk ? '#98c379' : '#e06c75'}">${curMusic ? (musicOk ? '✓' : '✗') : ''}</span>
    </div>
    <div class="edit-label">text</div>
    <textarea class="edit-field" id="f-text" rows="3">${escapeHtml(curText)}</textarea>
    <div class="edit-label">choices (текст → target)</div>
    <div id="f-choices"></div>
    <button id="add-choice" style="background:#3a3a3a;border:1px solid #555;color:#ddd;border-radius:3px;padding:2px 6px;cursor:pointer;font-size:11px;margin-bottom:6px;">+ добавить option</button>
    <div class="edit-actions">
      <button id="edit-cancel">Отмена</button>
      <button id="edit-apply" class="primary">Применить</button>
    </div>
  `;

  const choicesWrap = el.querySelector('#f-choices');
  function addChoiceRow(text = '', target = '') {
    const row = document.createElement('div');
    row.className = 'edit-option-row';
    row.innerHTML = `
      <input class="edit-field opt-text" value="${escapeAttr(text)}" placeholder="текст">
      <input class="edit-field opt-target" value="${escapeAttr(target)}" placeholder="target">
      <button class="opt-del">×</button>
    `;
    row.querySelector('.opt-del').onclick = () => row.remove();
    choicesWrap.appendChild(row);
  }
  curChoices.forEach(c => addChoiceRow(c.text, c.target));
  el.querySelector('#add-choice').onclick = () => addChoiceRow();

  const bgInput = el.querySelector('#f-bg');
  const musicInput = el.querySelector('#f-music');
  const sBg = el.querySelector('#s-bg');
  const sMusic = el.querySelector('#s-music');

  async function checkOne(input, statusEl) {
    const p = input.value.trim();
    if (!p) { statusEl.textContent = ''; return; }
    const res = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: [p] })
    });
    if (res.ok) {
      const data = await res.json();
      statusEl.textContent = data[p] ? '✓' : '✗';
      statusEl.style.color = data[p] ? '#98c379' : '#e06c75';
      fileStatus.set(p, data[p]);
    }
  }
  bgInput.addEventListener('blur', () => checkOne(bgInput, sBg));
  musicInput.addEventListener('blur', () => checkOne(musicInput, sMusic));

  el.querySelector('#edit-cancel').onclick = () => {
    buildAll();
  };

  el.querySelector('#edit-apply').onclick = () => {
    const newId = el.querySelector('#f-id').value.trim();
    if (!newId) { alert('id не может быть пустым'); return; }
    if (newId !== curId && xmlDoc.querySelector(`story > scene[id="${newId}"]`)) {
      alert('сцена с таким id уже существует');
      return;
    }
    const newBg = el.querySelector('#f-bg').value.trim();
    const newMusic = el.querySelector('#f-music').value.trim();
    const newText = el.querySelector('#f-text').value;
    const newChoices = Array.from(el.querySelectorAll('#f-choices .edit-option-row')).map(row => ({
      text: row.querySelector('.opt-text').value,
      target: row.querySelector('.opt-target').value.trim()
    })).filter(c => c.target);

    scene.setAttribute('id', newId);
    let bgEl = scene.querySelector('bg');
    if (!bgEl) { bgEl = xmlDoc.createElement('bg'); scene.insertBefore(bgEl, scene.firstChild); }
    bgEl.textContent = newBg;
    let musicEl = scene.querySelector('music');
    if (!musicEl) { musicEl = xmlDoc.createElement('music'); scene.insertBefore(musicEl, bgEl.nextSibling); }
    musicEl.textContent = newMusic;
    let textEl = scene.querySelector('text');
    if (!textEl) { textEl = xmlDoc.createElement('text'); scene.appendChild(textEl); }
    textEl.textContent = newText;

    scene.querySelectorAll('choice').forEach(c => c.remove());
    if (newChoices.length) {
      const choiceEl = xmlDoc.createElement('choice');
      newChoices.forEach(c => {
        const opt = xmlDoc.createElement('option');
        opt.setAttribute('target', c.target);
        opt.textContent = c.text;
        choiceEl.appendChild(opt);
      });
      scene.appendChild(choiceEl);
    }

    if (newId !== curId) {
      xmlDoc.querySelectorAll('story > scene > choice > option').forEach(opt => {
        if (opt.getAttribute('target') === curId) opt.setAttribute('target', newId);
      });
    }

    markDirty();
    buildAll();
  };

  el.querySelector('#f-id').focus();
}

// ==== добавление ====
function addCard() {
  const selected = document.querySelector('.node.selected');
  if (!selected) { alert('Выберите карточку, от которой добавлять ветку.'); return; }
  const fromId = selected.dataset.sceneId;
  const fromScene = xmlDoc.querySelector(`story > scene[id="${fromId}"]`);
  if (!fromScene) return;

  const id = 'scene_' + Date.now();
  const left = parseFloat(selected.style.left) + 280;
  const top = parseFloat(selected.style.top) + 40;

  const scene = xmlDoc.createElement('scene');
  scene.setAttribute('id', id);
  scene.setAttribute('x', left);
  scene.setAttribute('y', top);
  const bg = xmlDoc.createElement('bg');
  bg.textContent = '';
  scene.appendChild(bg);
  const music = xmlDoc.createElement('music');
  music.textContent = '';
  scene.appendChild(music);
  const text = xmlDoc.createElement('text');
  text.textContent = 'Новый текст сцены…';
  scene.appendChild(text);
  xmlDoc.querySelector('story').appendChild(scene);

  let choiceEl = fromScene.querySelector('choice');
  if (!choiceEl) {
    choiceEl = xmlDoc.createElement('choice');
    fromScene.appendChild(choiceEl);
  }
  const opt = xmlDoc.createElement('option');
  opt.setAttribute('target', id);
  opt.textContent = 'Перейти';
  choiceEl.appendChild(opt);

  markDirty();
  buildAll();
  const newEl = nodes.get(id);
  if (newEl) {
    document.querySelectorAll('.node').forEach(n => n.classList.remove('selected'));
    newEl.classList.add('selected');
  }
}

document.getElementById('btn-add').addEventListener('click', addCard);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !document.querySelector('.node.editing')) {
    e.preventDefault();
    addCard();
  }
});

// ==== удаление ====
function deleteSelected() {
  const selected = document.querySelector('.node.selected');
  if (!selected) return;
  const id = selected.dataset.sceneId;
  const scene = xmlDoc.querySelector(`story > scene[id="${id}"]`);
  if (scene) scene.remove();
  xmlDoc.querySelectorAll('story > scene > choice > option').forEach(opt => {
    if (opt.getAttribute('target') === id) opt.remove();
  });
  markDirty();
  buildAll();
}

document.getElementById('btn-delete').addEventListener('click', deleteSelected);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Delete' && document.querySelector('.node.selected') && !document.querySelector('.node.editing')) {
    e.preventDefault();
    deleteSelected();
  }
});

// ==== сохранение ====
btnSave.addEventListener('click', async () => {
  saveStatus.textContent = 'сохранение…';
  saveStatus.style.color = '#777';
  const xmlStr = new XMLSerializer().serializeToString(xmlDoc);
  const res = await fetch('/api/xml', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/xml' },
    body: xmlStr
  });
  if (res.ok) {
    markClean();
    saveStatus.textContent = '✓ сохранено';
    saveStatus.style.color = '#98c379';
    setTimeout(() => { if (!dirty) saveStatus.textContent = ''; }, 2000);
  } else {
    const err = await res.json().catch(() => ({}));
    saveStatus.textContent = '✗ ' + (err.error || 'ошибка');
    saveStatus.style.color = '#e06c75';
  }
});

// ==== статус ====
function updateStatus() {
  const total = nodes.size;
  let badScenes = 0;
  nodes.forEach(el => { if (el.classList.contains('bad')) badScenes++; });
  document.getElementById('status').innerHTML =
    `${total} сцен · <span class="bad">${badScenes} с отсутствующими файлами</span>`;
}

// ==== утилиты ====
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/`/g, '&#96;');
}

// ==== init ====
applyScale();
loadXml();
