const TYPES = ['Top', 'Bottom', 'Underwear', 'Thermal', 'Socks', 'Boots', 'Shoes',
  'Sleepwear', 'Outerwear', 'Hats and mittens', 'Suits and dresses', 'Other'];
const FOOTWEAR = ['Socks', 'Boots', 'Shoes'];
const SIZES = [50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146, 152, 158, 164, 170];
const PLANS = ['Decide later', 'Keep for sibling', 'Give away', 'Sell', 'Recycle'];

let db, children = [], items = [], selected = null, view = 'clothes';
const $ = (id) => document.getElementById(id);

/* ---------- Storage (IndexedDB) ---------- */
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('kidsWardrobe', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('children', { keyPath: 'id' });
      req.result.createObjectStore('items', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAll(store) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function write(store, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    action(tx.objectStore(store));
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

const save = (store, record) => write(store, (s) => s.put(record));
const remove = (store, id) => write(store, (s) => s.delete(id));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- Helpers ---------- */
// Shrinks photos so they do not fill up the browser storage
async function shrinkPhoto(file) {
  if (!file) return '';
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 700 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

function options(select, values, firstLabel) {
  const old = select.value;
  select.replaceChildren();
  if (firstLabel) select.append(new Option(firstLabel, ''));
  values.forEach((v) => select.append(new Option(v, v)));
  if ([...select.options].some((o) => o.value === old)) select.value = old;
}

function isTooSmall(item, child) {
  if (item.fits) return false; // parent said it still fits
  const key = FOOTWEAR.includes(item.type) ? 'shoe' : 'size';
  return Boolean(item[key] && child[key] && item[key] < child[key]);
}

/* ---------- Screen ---------- */
function render() {
  const child = children.find((c) => c.id === selected);

  $('children').replaceChildren(...children.map((c) => {
    const button = el('button', { type: 'button', className: c.id === selected ? '' : 'secondary' });
    if (c.photo) button.append(el('img', { src: c.photo, alt: '' }));
    button.append(c.name);
    button.onclick = () => { selected = c.id; fillChildForm(); render(); };
    return button;
  }));

  $('wardrobe').hidden = !child;
  if (!child) { $('childBox').open = true; return; }

  const mine = items.filter((i) => i.childId === child.id);
  const active = mine.filter((i) => !i.removeList);
  const small = active.filter((i) => isTooSmall(i, child));

  $('alert').hidden = small.length === 0;
  if (small.length) {
    const racks = [...new Set(small.map((i) => i.rack))].sort((a, b) => a - b);
    $('alert').textContent =
      `${small.length} item(s) may be too small for ${child.name}. Check wardrobe number ${racks.join(', ')}.`;
  }

  const removing = view === 'remove';
  $('tabClothes').className = removing ? 'secondary' : '';
  $('tabRemove').className = removing ? '' : 'secondary';
  $('tabRemove').textContent = `Remove list (${mine.length - active.length})`;
  $('itemBox').hidden = $('filters').hidden = removing;

  const unique = (values) => [...new Set(values)].sort((a, b) => a - b);
  options($('fType'), TYPES, 'All types');
  options($('fSeason'), ['Winter', 'Spring', 'Summer', 'Autumn'], 'All seasons');
  options($('fYear'), unique(active.map((i) => i.year)), 'All years');
  options($('fRack'), unique(active.map((i) => i.rack)), 'All wardrobe numbers');

  const shown = removing ? mine.filter((i) => i.removeList) : active.filter((i) =>
    (!$('fType').value || i.type === $('fType').value) &&
    (!$('fSeason').value || i.seasons.includes($('fSeason').value)) &&
    (!$('fYear').value || String(i.year) === $('fYear').value) &&
    (!$('fRack').value || String(i.rack) === $('fRack').value));

  $('items').replaceChildren(...shown.map((i) => card(i, child)));
  if (!shown.length) $('items').append(el('p', { textContent: 'Nothing here yet.' }));
}

function card(item, child) {
  const small = isTooSmall(item, child);
  const size = FOOTWEAR.includes(item.type) ? item.shoe && `EU ${item.shoe}` : item.size && `${item.size} cm`;

  const button = (text, onClick, className = '') =>
    el('button', { type: 'button', textContent: text, className, onclick: onClick });
  const update = async (changes) => {
    Object.assign(item, changes);
    await save('items', item);
    render();
  };

  const box = el('article', { className: small ? 'card small' : 'card' },
    el('img', { src: item.photo, alt: item.type }),
    el('p', {}, el('strong', { textContent: `${item.type}, number ${item.rack}` })),
    el('p', { textContent: [size, item.year, item.seasons.join(', ')].filter(Boolean).join(' · ') }));

  if (item.removeList) {
    const plan = el('select', { ariaLabel: 'What to do with it' });
    options(plan, PLANS);
    plan.value = item.plan || PLANS[0];
    plan.onchange = () => update({ plan: plan.value });
    box.append(plan,
      button('Put back', () => update({ removeList: false }), 'secondary'),
      button('Delete', async () => {
        if (!confirm('Delete this item for good?')) return;
        await remove('items', item.id);
        items = items.filter((i) => i.id !== item.id);
        render();
      }, 'secondary'));
  } else {
    if (small) box.append(el('p', { textContent: 'May be too small' }),
      button('Still fits', () => update({ fits: true }), 'secondary'));
    box.append(button('Move to remove list', () => update({ removeList: true }), 'secondary'));
  }
  return box;
}

function fillChildForm() {
  const child = children.find((c) => c.id === selected);
  const form = $('childForm');
  form.reset();
  if (!child) return;
  form.elements.name.value = child.name;
  form.elements.size.value = child.size;
  form.elements.shoe.value = child.shoe || '';
}

/* ---------- Events ---------- */
$('childForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  const editing = event.submitter?.value === 'edit';
  const current = children.find((c) => c.id === selected);
  if (editing && !current) return alert('Choose a child first.');

  const child = editing ? { ...current } : { id: newId(), photo: '' };
  const size = Number(form.elements.size.value);
  const shoe = Number(form.elements.shoe.value) || null;

  // When the child has grown, ask again about items marked "Still fits"
  if (editing && (size > current.size || shoe > current.shoe)) {
    for (const item of items.filter((i) => i.childId === child.id && i.fits)) {
      item.fits = false;
      await save('items', item);
    }
  }

  Object.assign(child, { name: form.elements.name.value.trim(), size, shoe });
  const file = form.elements.photo.files[0];
  if (file) child.photo = await shrinkPhoto(file);

  await save('children', child);
  children = await getAll('children');
  selected = child.id;
  $('childBox').open = false;
  fillChildForm();
  render();
};

$('itemForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const type = data.get('type');
  const footwear = FOOTWEAR.includes(type);
  try {
    const item = {
      id: newId(),
      childId: selected,
      photo: await shrinkPhoto(data.get('photo')),
      type,
      size: footwear ? null : Number(data.get('size')) || null,
      shoe: footwear ? Number(data.get('shoe')) || null : null,
      rack: Number(data.get('rack')),
      year: Number(data.get('year')),
      seasons: data.getAll('season'),
      removeList: false,
      fits: false,
    };
    await save('items', item);
    items.push(item);
    // Keep wardrobe number and year, to make adding many items quicker
    const { rack, year } = item;
    form.reset();
    form.elements.rack.value = rack;
    form.elements.year.value = year;
    showSizeField();
    render();
  } catch (error) {
    alert('Could not save this item. Try another photo.');
    console.error(error);
  }
};

function showSizeField() {
  const footwear = FOOTWEAR.includes($('itemForm').elements.type.value);
  document.querySelector('.clothSize').hidden = footwear;
  document.querySelector('.shoeSize').hidden = !footwear;
}

$('itemForm').elements.type.onchange = showSizeField;
$('tabClothes').onclick = () => { view = 'clothes'; render(); };
$('tabRemove').onclick = () => { view = 'remove'; render(); };
['fType', 'fSeason', 'fYear', 'fRack'].forEach((id) => { $(id).onchange = render; });

$('exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify({ children, items })], { type: 'application/json' });
  const link = el('a', { href: URL.createObjectURL(blob), download: 'wardrobe-backup.json' });
  link.click();
  URL.revokeObjectURL(link.href);
};

$('importFile').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.children) || !Array.isArray(data.items)) throw new Error('Wrong file');
    for (const child of data.children) await save('children', child);
    for (const item of data.items) await save('items', item);
    await load();
    alert('Backup restored.');
  } catch (error) {
    alert('This is not a wardrobe backup file.');
  }
  event.target.value = '';
};

/* ---------- Start ---------- */
async function load() {
  children = await getAll('children');
  items = await getAll('items');
  selected = selected || children[0]?.id || null;
  fillChildForm();
  render();
}

options($('childForm').elements.size, SIZES);
options($('itemForm').elements.size, SIZES, 'Not sure');
options($('itemForm').elements.type, TYPES);
$('itemForm').elements.year.value = new Date().getFullYear();

openDb().then((database) => { db = database; return load(); })
  .catch(() => alert('This browser does not allow saving. Try a normal (not private) window.'));
