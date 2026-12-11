import { animate } from 'motion/mini';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const entries = $('#entries');
const search = $('#search');
const favorites = $('#favorites');
const editor = $('#editor');
const form = $('#entry-form');
const story = $('#story');
const collage = $('#collage');
const portfolio = $('#portfolio-form');
const displayDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' });
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const softEase = [0.22, 1, 0.36, 1];
const mediaURL = id => '/admin/media/' + encodeURIComponent(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const buttons = {
  memory: '<button class="button primary" data-action="new-memory">Add a memory</button>',
  diary: '<button class="button primary" data-action="new-diary">Write an entry</button>',
  note: '<button class="button primary" data-action="new-note">Write a note</button>',
  collection: '<button class="button primary" data-action="new-collection">New collection</button>',
};

let view = 'timeline';
let collectionId = '';
let collections = [];
let shown = [];
let hasMore = false;
let sequence = 0;
let isFavorite = false;
let isBusy = false;
let currentEditor;
let slides = [];
let slideIndex = 0;
let playMode = 'story';
let timer;
let animation;
let paused = false;
let remaining = 0;
let startTime = 0;
let duration = 0;
let collageItems = [];

async function request(action = '', data, options = {}) {
  const { query, ...init } = options;
  const params = new URLSearchParams(query);
  if (action) params.set('action', action);
  if (data !== undefined) {
    init.method = 'POST';
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(data);
  }
  const response = await fetch('/admin/api?' + params, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || (response.status === 403 || response.status === 401
      ? 'Your session has ended. Reload the page to sign in.'
      : 'Could not complete the request. Try again.'));
  }
  return response.json();
}

function notice(message) {
  const node = $('#notice');
  node.textContent = message;
  node.hidden = !message;
}

function emptyState(text, button = '') {
  return '<div class="empty"><p>' + text + '</p>' + button + '</div>';
}

function collectionControls(selected) {
  if (!selected) return buttons.collection;
  return '<button class="button" data-action="back-collections">All collections</button>' +
    '<button class="button" data-action="edit-collection">Edit collection</button>' +
    '<button class="text-action" data-action="delete-collection">Delete collection</button>';
}

function updateTabs() {
  for (const tab of all('.journal-tab')) {
    if (tab.dataset.view === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}

function updateView() {
  updateTabs();
  $('#portfolio-panel').hidden = view !== 'portfolio';
  $('#memory-panel').hidden = view === 'portfolio';
  const selected = collections.find(item => item.id === collectionId);
  const collectionList = view === 'collections' && !selected;
  const titles = { timeline: 'Timeline', gallery: 'Gallery', clips: 'Short clips', diary: 'Diary', notes: 'Notes', collections: 'Collections' };
  $('#view-title').textContent = selected?.name || titles[view] || '';
  $('#view-description').textContent = selected?.description || '';
  $('#view-description').hidden = !selected?.description;
  $('#entry-tools').hidden = collectionList;
  $('#view-tools').innerHTML = view === 'collections' ? collectionControls(selected) :
    view === 'diary' ? buttons.diary : view === 'notes' ? buttons.note : '';
  entries.dataset.layout = view;
  renderHighlights();
}

function renderHighlights() {
  const selected = collections.find(item => item.id === collectionId);
  const highlightCollections = view === 'timeline' ? collections.filter(item => item.total > 0) : [];
  const show = (['timeline', 'gallery', 'clips'].includes(view) || Boolean(selected)) && (shown.some(item => item.media_type) || highlightCollections.length > 0);
  $('#highlights').hidden = !show;
  if (!show) return;
  $('#highlight-actions').innerHTML = view === 'clips'
    ? '<button class="button" data-action="story">Play clips</button>'
    : '<button class="button" data-action="slideshow">Play slideshow</button><button class="button" data-action="collage">Make collage</button>';
  $('#highlight-list').innerHTML = [
    view === 'timeline' ? '<button class="highlight" data-action="story"><span aria-hidden="true">✦</span>Recent</button>' : '',
    ...highlightCollections.map(item => '<button class="highlight" data-action="collection-story" data-id="' + escape(item.id) + '"><span>' +
      (item.cover ? '<img src="' + mediaURL(item.cover) + '?thumb" alt="" loading="lazy" decoding="async">' : '✧') +
      '</span>' + escape(item.name) + '</button>'),
  ].join('');
  $('#highlight-list').hidden = !$('#highlight-list').innerHTML;
}

function entryCard(entry) {
  const id = escape(entry.id);
  const media = entry.media_type;
  const image = media?.startsWith('image/');
  const favorite = Boolean(entry.favorite);
  return '<article class="memory-card">' + (media ? '<button class="memory-photo" data-action="view-memory" data-id="' + id +
    '" aria-label="' + escape('View ' + entry.title) + '">' + (image
      ? '<img src="' + mediaURL(id) + '?thumb" alt="" loading="lazy" decoding="async">'
      : '<span aria-hidden="true">▶</span>') + '</button>' : '') +
    '<div class="memory-copy"><h3>' + escape(entry.title) + '</h3>' + (entry.body ? '<p>' + escape(entry.body) + '</p>' : '') + '</div>' +
    '<div class="memory-actions"><button class="icon-button" data-action="favorite" data-id="' + id + '" aria-label="Favorite" aria-pressed="' +
    favorite + '">' + (favorite ? '♥' : '♡') + '</button><button class="text-action" data-action="edit-entry" data-id="' + id +
    '">Edit</button>' + (media ? '<a class="text-action" href="' + mediaURL(id) + '?download">Download</a>' : '') +
    '<button class="text-action" data-action="delete-entry" data-id="' + id + '">Delete</button></div></article>';
}

function renderEntries() {
  const byDate = new Map();
  for (const entry of shown) {
    if (!byDate.has(entry.happened_on)) byDate.set(entry.happened_on, []);
    byDate.get(entry.happened_on).push(entry);
  }
  const filtered = Boolean(search.value.trim() || isFavorite);
  const kind = view === 'diary' ? 'diary' : view === 'notes' ? 'note' : 'memory';
  if (!shown.length) {
    entries.innerHTML = filtered ? emptyState('No entries match your search.') : emptyState('There’s nothing here yet.', buttons[kind]);
  } else if (view === 'gallery' || view === 'clips') {
    entries.innerHTML = '<div class="entry-grid">' + shown.map(entryCard).join('') + '</div>';
  } else {
    entries.innerHTML = Array.from(byDate, ([date, items]) => '<section><h3 class="date-heading"><time datetime="' + escape(date) + '">' +
      escape(displayDate.format(new Date(date))) + '</time></h3><div class="entry-grid">' +
      items.map(entryCard).join('') + '</div></section>').join('');
  }
  $('#load-more').hidden = !hasMore;
  renderHighlights();
}

function renderCollections() {
  $('#load-more').hidden = true;
  entries.innerHTML = collections.length ? '<div class="collection-grid">' + collections.map(item =>
    '<button class="collection-card" data-action="open-collection" data-id="' + escape(item.id) + '"><span class="collection-cover">' +
    (item.cover ? '<img src="' + mediaURL(item.cover) + '?thumb" alt="" loading="lazy" decoding="async">' : '✧') +
    '</span><strong>' + escape(item.name) + '</strong><small>' + item.total + (item.total === 1 ? ' entry' : ' entries') +
    '</small></button>').join('') + '</div>' : emptyState('Group the moments you want to keep together.', buttons.collection);
}

function listOptions(offset = 0) {
  const kind = { timeline: 'memory', gallery: 'memory', clips: 'memory', diary: 'diary', notes: 'note' }[view];
  const params = { offset: String(offset) };
  if (kind) params.kind = kind;
  if (view === 'clips') params.media = 'video';
  if (view === 'gallery') params.media = 'image';
  if (collectionId) params.collection = collectionId;
  if (search.value.trim()) params.q = search.value.trim();
  if (isFavorite) params.favorites = '1';
  return params;
}

function loadList(params) {
  return params.q ? request('search', params) : request('', undefined, { query: params });
}

async function refresh(append = false) {
  const call = ++sequence;
  notice('');
  if (view === 'portfolio') {
    try {
      const data = await request('portfolio');
      if (call === sequence) renderPortfolio(data);
    } catch (error) {
      if (call === sequence) notice(error.message);
    }
    return;
  }
  entries.setAttribute('aria-busy', 'true');
  $('#load-more').disabled = true;
  try {
    if (!append) {
      const updated = await request('collections');
      if (call !== sequence) return;
      collections = updated;
      if (collectionId && !collections.some(item => item.id === collectionId)) collectionId = '';
      updateView();
    }
    if (view === 'collections' && !collectionId) {
      renderCollections();
      return;
    }
    const result = await loadList(listOptions(append ? shown.length : 0));
    if (call !== sequence) return;
    shown = append ? [...shown, ...result.entries] : result.entries;
    hasMore = result.more;
    renderEntries();
  } catch (error) {
    if (call === sequence) {
      if (!append) entries.innerHTML = '<p class="muted">Could not open this view.</p>';
      notice(error.message);
    }
  } finally {
    if (call === sequence) {
      entries.setAttribute('aria-busy', 'false');
      $('#load-more').disabled = false;
    }
  }
}

function selectView(next, id = '') {
  view = next;
  collectionId = id;
  shown = [];
  hasMore = false;
  search.value = '';
  isFavorite = false;
  favorites.setAttribute('aria-pressed', 'false');
  $('#load-more').hidden = true;
  entries.innerHTML = '<p class="muted">Opening your journal…</p>';
  updateView();
  if (!motionPreference.matches) {
    animate(view === 'portfolio' ? '#portfolio-panel' : '#memory-panel', { transform: ['translateY(10px)', 'translateY(0px)'], opacity: [0.75, 1] }, { duration: .38, ease: softEase });
  }
  refresh();
}

function localDate() {
  const now = new Date();
  return new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function openEditor(kind, original) {
  currentEditor = { kind, original };
  const isCollection = kind === 'collection';
  const newUpload = kind === 'memory' && !original;
  const fields = form.elements;
  form.reset();
  form.querySelector('.form-message').textContent = '';
  $('#editor-title').textContent = original ? (isCollection ? 'Edit collection' : 'Edit ' + kind) :
    { memory: 'Add a memory', diary: 'Write a diary entry', note: 'Write a note', collection: 'New collection' }[kind];
  $('#date-field').hidden = isCollection;
  $('#collection-field').hidden = isCollection;
  $('#file-field').hidden = !newUpload;
  fields.file.required = newUpload;
  fields.happened_on.required = !isCollection;
  fields.happened_on.value = original?.happened_on || localDate();
  fields.title.value = original?.title || original?.name || '';
  fields.body.value = original?.body || original?.description || '';
  fields.body.maxLength = isCollection ? 800 : newUpload ? 1000 : 16000;
  $('#entry-body-label').textContent = isCollection ? 'Description' : kind === 'memory' ? 'Caption' : 'Write here';
  fields.collection_id.replaceChildren(new Option('No collection', ''), ...collections.map(item => new Option(item.name, item.id)));
  fields.collection_id.value = original ? original.collection_id || '' : collectionId;
  editor.showModal();
}

async function makeThumbnail(file, id) {
  const bitmap = await createImageBitmap(file, { resizeWidth: 520, resizeQuality: 'medium' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = Math.min(bitmap.height, 640);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fffdfc';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, (canvas.height - bitmap.height) / 2);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.77));
  if (blob && blob.size < file.size && blob.size <= 256 * 1024) {
    await request('thumbnail', undefined, { query: { id }, method: 'POST', body: blob });
  }
}

async function uploadFiles(fields, state, output) {
  if (!state.files.length) state.files = [...fields.file.files];
  const oversized = state.files.find(file => file.size > 40 * 1024 * 1024);
  if (oversized) throw new Error(oversized.name + ' is larger than 40 MB. Choose smaller files.');
  const total = state.files.length;
  while (state.uploaded < total) {
    const file = state.files[state.uploaded];
    output.textContent = 'Uploading ' + (state.uploaded + 1) + ' of ' + total + '…';
    const details = {
      title: fields.title.value, body: fields.body.value, happened_on: fields.happened_on.value,
      collection_id: fields.collection_id.value, filename: file.name,
    };
    const result = await request('upload', undefined, {
      method: 'POST', headers: { 'X-Memory': encodeURIComponent(JSON.stringify(details)) }, body: file,
    });
    state.uploaded++;
    if (result.type.startsWith('image/')) await makeThumbnail(file, result.id).catch(() => {});

  }
}

form.elements.file.addEventListener('change', () => {
    if (!currentEditor || !form.elements.file.files.length) return;
    currentEditor.files = [];
    currentEditor.uploaded = 0;
    if (!form.elements.title.value) form.elements.title.value = form.elements.file.files[0].name.replace(/\.[^.]+$/, '').slice(0, 120);
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (isBusy) return;
  const output = form.querySelector('.form-message');
  const submit = form.querySelector('[type=submit]');
  const { kind, original } = currentEditor;
  const fields = form.elements;
  output.textContent = '';
  isBusy = true;
  submit.disabled = true;
  try {
    if (kind === 'memory' && !original) {
      await uploadFiles(fields, currentEditor, output);
    } else if (kind === 'collection') {
      await request('collection', { id: original?.id, name: fields.title.value, description: fields.body.value });
    } else {
      await request('entry', {
        id: original?.id, kind, title: fields.title.value, body: fields.body.value,
        happened_on: fields.happened_on.value, collection_id: fields.collection_id.value,
      });
    }
    editor.close();
    await refresh();
    notice('Saved.');
  } catch (error) {
    output.textContent = (currentEditor.uploaded ? currentEditor.uploaded + ' already saved. ' : '') + error.message;
  } finally {
    submit.disabled = false;
    isBusy = false;
  }
});
editor.addEventListener('cancel', event => { if (isBusy) event.preventDefault(); });

const groups = ['projects', 'achievements', 'links'];
function addPortfolioRow(group, data = {}) {
  const host = $('[data-rows="' + group + '"]');
  if (host.children.length >= 30) return;
  const row = document.createElement('div');
  row.className = 'portfolio-row';
  row.innerHTML = '<label>Title<input data-prop="title" maxlength="120" required></label>' +
    (group === 'links' ? '' : '<label>Description<textarea data-prop="description" rows="3" maxlength="1000"></textarea></label>') +
    (group === 'projects' ? '<label>Approach<textarea data-prop="approach" rows="3" maxlength="1800"></textarea></label><label>Takeaways<textarea data-prop="takeaways" rows="3" maxlength="1800"></textarea></label>' : '') +
    '<label>HTTPS link<input data-prop="url" type="url" pattern="https://.+" maxlength="2000"' + (group === 'links' ? ' required' : '') +
    '></label><button class="text-action" type="button" data-action="remove-row">Remove</button>';
  for (const field of row.querySelectorAll('[data-prop]')) field.value = data[field.dataset.prop] || '';
  host.append(row);
  return row;
}

function renderPortfolio(data) {
  portfolio.querySelector('.form-message').textContent = '';
  for (const [key, value] of Object.entries(data)) {
    if (groups.includes(key)) {
      $('[data-rows="' + key + '"]').replaceChildren();
      value.forEach(row => addPortfolioRow(key, row));
    } else if (portfolio.elements.namedItem(key)) {
      portfolio.elements.namedItem(key).value = key === 'skills' ? value.join('\n') : value;
    }
  }
}

portfolio.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = portfolio.querySelector('[type=submit]');
  const output = portfolio.querySelector('.form-message');
  if (submit.disabled) return;
  submit.disabled = true;
  const data = Object.fromEntries(new FormData(portfolio));
  data.skills = data.skills.split('\n');
  groups.forEach(group => {
    data[group] = all('[data-rows="' + group + '"] .portfolio-row').map(row => Object.fromEntries(
      [...row.querySelectorAll('[data-prop]')].map(field => [field.dataset.prop, field.value]),
    ));
  });
  try { output.textContent = (await request('portfolio', data)).message; }
  catch (error) { output.textContent = error.message; }
  finally { submit.disabled = false; }
});

async function mediaSelection(override) {
  const params = override ? { collection: override, kind: 'memory', offset: '0' } : { ...listOptions(), kind: 'memory', offset: '0' };
  const result = await loadList(params);
  return result.entries;
}

function stopTiming() {
  clearTimeout(timer);
  animation?.cancel();
  animation = undefined;
}

function runTimer() {
  if (playMode === 'single' || paused) return;
  startTime = performance.now();
  const line = $('#story-progress').children[slideIndex]?.firstElementChild;
  if (line && duration) {
    animation = line.animate([{ transform: 'scaleX(' + (1 - remaining / duration) + ')' }, { transform: 'scaleX(1)' }],
      { duration: remaining, fill: 'forwards' });
  }
  timer = setTimeout(() => moveStory(1), remaining);
}

function moveStory(direction) {
  if (slideIndex + direction < 0) return;
  if (slideIndex + direction >= slides.length) {
    story.close();
    return;
  }
  slideIndex += direction;
  renderSlide();
}

function renderSlide() {
  stopTiming();
  const entry = slides[slideIndex];
  startTime = 0;
  $('#story-title').textContent = entry.title;
  $('#story-caption').textContent = entry.body;
  $('#story-progress').replaceChildren(...slides.map((item, index) => {
    const segment = document.createElement('span');
    const progress = document.createElement('i');
    if (index < slideIndex) progress.className = 'complete';
    segment.append(progress);
    return segment;
  }));
  const video = entry.media_type.startsWith('video/');
  const node = document.createElement(video ? 'video' : 'img');
  node.src = mediaURL(entry.id);
  const host = $('#story-media');
  host.replaceChildren(node);
  if (!motionPreference.matches && playMode !== 'cinema') {
    animate(node, { opacity: [0.25, 1], transform: [playMode === 'reels' ? 'translateY(30px)' : 'translateY(5px)', 'translateY(0px)'] }, { duration: .42, ease: softEase });
  }
  duration = remaining = playMode === 'cinema' ? 6500 : 4700;
  const whenReady = () => {
    if (host.firstChild === node && story.open) runTimer();
  };
  if (video) {
    node.playsInline = true;
    node.controls = true;
    node.muted = playMode !== 'single';
    if (playMode !== 'single') {
      node.addEventListener('ended', () => { if (host.firstChild === node && story.open) moveStory(1); });
      node.addEventListener('loadedmetadata', () => {
        if (host.firstChild !== node || !Number.isFinite(node.duration)) return;
        duration = remaining = node.duration * 1000;
      });
      if (!paused) node.play().catch(() => {});
    }
  } else {
    node.alt = entry.title;
    node.decode().catch(() => {}).then(whenReady);
  }
  node.addEventListener('error', () => {
    if (host.firstChild !== node) return;
    $('#story-caption').textContent = 'This file could not be previewed. You can download the original from its timeline card.';
    if (video) whenReady();
  });
  updatePause();
}

function updatePause() {
  const pause = $('[data-action="pause-story"]');
  story.dataset.paused = String(paused);
  pause.textContent = paused ? '▶' : 'Ⅱ';
  pause.setAttribute('aria-label', paused ? 'Play story' : 'Pause story');
  $('.story-controls').hidden = playMode === 'single';
}

function togglePlay() {
  const node = $('#story-media').firstChild;
  if (!node) return;
  paused = !paused;
  if (node instanceof HTMLVideoElement) {
    if (paused) node.pause();
    else node.play().catch(() => {});
  } else if (paused) {
    remaining = Math.max(1, remaining - (startTime ? performance.now() - startTime : 0));
    clearTimeout(timer);
    animation?.pause();
    animation = undefined;
  } else runTimer();
  updatePause();
}

function openStory(items, mode, index = 0) {
  if (!items.length) {
    notice('Add photos or videos to play a story.');
    return;
  }
  slides = mode === 'cinema' ? items.slice().reverse() : items;
  playMode = mode;
  story.dataset.mode = mode;
  slideIndex = index;
  startTime = 0;
  paused = mode !== 'single' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  story.showModal();
  renderSlide();
}

story.addEventListener('close', () => {
  stopTiming();
  $('#story-media').replaceChildren();
  $('#story-progress').replaceChildren();
  slides = [];
});
story.addEventListener('keydown', event => {
  if (playMode === 'single' || event.target.closest('video')) return;
  if (event.key === 'ArrowLeft') { event.preventDefault(); moveStory(-1); }
  if (event.key === 'ArrowRight') { event.preventDefault(); moveStory(1); }
  if (playMode === 'reels' && event.key === 'ArrowUp') { event.preventDefault(); moveStory(-1); }
  if (playMode === 'reels' && event.key === 'ArrowDown') { event.preventDefault(); moveStory(1); }
});
let swipeStart;
const reelSurface = $('#story-media');
reelSurface.addEventListener('touchstart', event => {
  swipeStart = playMode === 'reels' ? event.changedTouches[0]?.clientY : undefined;
}, { passive: true });
reelSurface.addEventListener('touchend', event => {
  if (swipeStart === undefined) return;
  const distance = swipeStart - (event.changedTouches[0]?.clientY ?? swipeStart);
  swipeStart = undefined;
  if (Math.abs(distance) > 46) moveStory(distance > 0 ? 1 : -1);
}, { passive: true });

async function openCollage() {
  collageItems = (await mediaSelection()).filter(entry => entry.media_type.startsWith('image/')).slice(0, 9);
  if (collageItems.length < 2) {
    notice('Add at least two photos to make a collage.');
    return;
  }
  $('#collage-grid').replaceChildren(...collageItems.map(item => {
    const image = new Image();
    image.src = mediaURL(item.id);
    image.alt = item.title;
    return image;
  }));
  collage.querySelector('.form-message').textContent = '';
  collage.showModal();
}

async function downloadCollage(button) {
  button.disabled = true;
  const output = collage.querySelector('.form-message');
  try {
    const images = [...$('#collage-grid').children];
    await Promise.all(images.map(image => image.decode()));
    const columns = images.length === 2 || images.length === 4 ? 2 : 3;
    const tile = 420;
    const gap = 12;
    const rows = Math.ceil(images.length / columns);
    const canvas = document.createElement('canvas');
    canvas.width = columns * (tile + gap) + gap;
    canvas.height = rows * (tile + gap) + gap;
    const context = canvas.getContext('2d');
    context.fillStyle = '#f3dce4';
    context.fillRect(0, 0, canvas.width, canvas.height);
    images.forEach((image, index) => {
      const square = Math.min(image.naturalWidth, image.naturalHeight);
      context.drawImage(image, (image.naturalWidth - square) / 2, (image.naturalHeight - square) / 2, square, square,
        gap + (index % columns) * (tile + gap), gap + Math.floor(index / columns) * (tile + gap), tile, tile);
    });
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pavithra-photo-collage.jpg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch {
    output.textContent = 'Could not download the collage. Check that each photo can be opened.';
  } finally {
    button.disabled = false;
  }
}

const nonNetwork = {
  'new-memory': () => openEditor('memory'),
  'new-diary': () => openEditor('diary'),
  'new-note': () => openEditor('note'),
  'new-collection': () => openEditor('collection'),
  'edit-collection': () => openEditor('collection', collections.find(item => item.id === collectionId)),
  'close-editor': () => { if (!isBusy) editor.close(); },
  'close-story': () => story.close(),
  'close-collage': () => collage.close(),
  'back-collections': () => selectView('collections'),
  'remove-row': button => button.closest('.portfolio-row').remove(),
  'previous': () => moveStory(-1),
  'next': () => moveStory(1),
  'pause-story': togglePlay,
};

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { action, id, view: nextView, addRow } = button.dataset;
  if (nextView && nextView !== view) return selectView(nextView);
  if (addRow) return addPortfolioRow(addRow)?.querySelector('input').focus();
  if (!action) return;
  if (Object.hasOwn(nonNetwork, action)) return nonNetwork[action](button);
  const entry = shown.find(item => item.id === id);
  try {
    switch (action) {
      case 'open-collection': return selectView('collections', id);
      case 'edit-entry': return openEditor(entry.kind, entry);
      case 'view-memory': {
        if (view !== 'clips') return openStory([entry], 'single');
        const index = shown.findIndex(item => item.id === id);
        return openStory(shown, 'reels', index);
      }
      case 'story': return openStory(await mediaSelection(), view === 'clips' ? 'reels' : 'story');
      case 'collection-story': return openStory(await mediaSelection(id), 'story');
      case 'slideshow': return openStory(await mediaSelection(), 'cinema');
      case 'collage': return await openCollage();
      case 'save-collage': return await downloadCollage(button);
      case 'favorite':
        button.disabled = true;
        await request('favorite', { id, favorite: !entry.favorite });
        if (isFavorite) await refresh();
        else {
          entry.favorite = Number(!entry.favorite);
          button.setAttribute('aria-pressed', Boolean(entry.favorite));
          button.textContent = entry.favorite ? '♥' : '♡';
        }
        return;
      case 'delete-entry':
        if (!confirm('Delete “' + entry.title + '” permanently?')) return;
        button.disabled = true;
        await request('delete', { id });
        await refresh();
        notice('Entry deleted.');
        return;
      case 'delete-collection':
        if (!confirm('Delete this collection? Its entries will stay in your journal.')) return;
        button.disabled = true;
        await request('delete-collection', { id: collectionId });
        return selectView('collections');
      default: return;
    }
  } catch (error) {
    notice(error.message);
  } finally {
    button.disabled = false;
  }
});

let debounce;
search.addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => refresh(), 230);
});
favorites.addEventListener('click', () => {
  isFavorite = !isFavorite;
  favorites.setAttribute('aria-pressed', String(isFavorite));
  refresh();
});
$('#load-more').addEventListener('click', () => refresh(true));
if (!motionPreference.matches) {
  animate('.journal-head', { opacity: [0.66, 1], transform: ['translateY(13px)', 'translateY(0px)'] }, { duration: .6, ease: softEase });
}

refresh();
