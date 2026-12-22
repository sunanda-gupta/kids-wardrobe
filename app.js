const TYPES = ['Top', 'Bottom', 'Winter pants', 'Underwear', 'Thermal', 'Fleece', 'Jackets',
  'Park suits', 'Outerwear', 'Socks', 'Boots', 'Shoes', 'Sleepwear', 'Winter caps', 'Mittens and gloves',
  'Suits and dresses', 'Other'];
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const SIZES = [50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146, 152, 158, 164, 170];
const ageLabel = (upper) => `${upper - 1}-${upper} years`;

// Each kind of size: which values it has and how it is shown.
// For caps and mittens the saved value is the upper age, so "2-3 years" is saved as 3.
const KINDS = {
  size: { title: 'Size for all (cm)', values: SIZES, label: (v) => `${v} cm` },
  shoe: { title: 'Shoe size for all (EU)', values: range(15, 45), label: (v) => `EU ${v}` },
  sock: { title: 'Sock size for all', values: range(13, 40), label: (v) => `Sock size ${v}` },
  cap: { title: 'Cap age for all', values: range(1, 10), label: ageLabel },
  glove: { title: 'Mitten age for all', values: range(1, 10), label: ageLabel },
};
const kindOf = (type) => ({ Shoes: 'shoe', Boots: 'shoe', Socks: 'sock',
  'Winter caps': 'cap', 'Mittens and gloves': 'glove' }[type] || 'size');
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

// Returns the reasons an item may not fit (empty list if none)
function fitWarnings(item, child) {
  const kind = kindOf(item.type);
  const value = item[kind];
  let tooSmall = false;
  if (kind === 'cap' || kind === 'glove') tooSmall = Boolean(value && child.age && value <= child.age);
  else tooSmall = Boolean(value && child[kind] && value < child[kind]);
  return tooSmall && !item.fits ? ['May be too small'] : [];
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
  const inWardrobe = active.filter((i) => i.place !== 'storage');
  const stored = active.filter((i) => i.place === 'storage');
  const flagged = inWardrobe.filter((i) => fitWarnings(i, child).length);

  $('alert').hidden = flagged.length === 0;
  if (flagged.length) {
    const racks = [...new Set(flagged.map((i) => i.rack))].sort((a, b) => a - b);
    $('alert').textContent =
      `${flagged.length} item(s) may not fit ${child.name}. Check wardrobe number ${racks.join(', ')}.`;
  }

  const removing = view === 'remove';
  $('tabClothes').className = view === 'clothes' ? '' : 'secondary';
  $('tabStorage').className = view === 'storage' ? '' : 'secondary';
  $('tabRemove').className = removing ? '' : 'secondary';
  $('tabStorage').textContent = `Storage (${stored.length})`;
  $('tabRemove').textContent = `Remove list (${mine.length - active.length})`;
  $('itemBox').hidden = $('filters').hidden = removing;

  const list = view === 'storage' ? stored : inWardrobe;
  const unique = (values) => [...new Set(values)].sort((a, b) => a - b);
  options($('fType'), TYPES, 'All types');
  options($('fRack'), unique(list.map((i) => i.rack)), view === 'storage' ? 'All boxes' : 'All wardrobe numbers');

  const shown = removing ? mine.filter((i) => i.removeList) : list.filter((i) =>
    (!$('fType').value || i.type === $('fType').value) &&
    (!$('fRack').value || String(i.rack) === $('fRack').value) &&
    (!$('fFit').value || fitWarnings(i, child).length));

  if (view === 'storage') {
    // Storage is split into shoes and clothes
    const isShoe = (i) => i.type === 'Shoes' || i.type === 'Boots';
    const groups = [['Clothes', shown.filter((i) => !isShoe(i))], ['Shoes and boots', shown.filter(isShoe)]];
    $('items').replaceChildren(...groups.filter(([, g]) => g.length).flatMap(([title, g]) =>
      [el('h2', { textContent: title }), ...g.map((i) => card(i, child))]));
  } else {
    $('items').replaceChildren(...shown.map((i) => card(i, child)));
  }
  if (!shown.length) $('items').append(el('p', { textContent: 'Nothing here yet.' }));
}

function card(item, child) {
  const warnings = fitWarnings(item, child);
  const kind = kindOf(item.type);
  const size = item[kind] && KINDS[kind].label(item[kind]);
  const where = item.place === 'storage' ? 'box' : 'number';

  const button = (text, onClick) =>
    el('button', { type: 'button', textContent: text, className: 'secondary', onclick: onClick });
  const update = async (changes) => {
    Object.assign(item, changes);
    await save('items', item);
    render();
  };
  const move = (place) => {
    const label = place === 'storage' ? 'Box number in storage' : 'Wardrobe number';
    const rack = Number(prompt(label, item.rack));
    if (Number.isInteger(rack) && rack > 0) update({ place, rack });
  };

  const box = el('article', { className: warnings.length ? 'card small' : 'card' },
    el('img', { src: item.photo, alt: item.type }),
    el('p', {}, el('strong', { textContent: `${item.type}, ${where} ${item.rack}` })),
    el('p', { textContent: size || 'Size not set' }));

  if (item.removeList) {
    const plan = el('select', { ariaLabel: 'What to do with it' });
    options(plan, PLANS);
    plan.value = item.plan || PLANS[0];
    plan.onchange = () => update({ plan: plan.value });
    box.append(plan,
      button('Put back', () => update({ removeList: false })),
      button('Delete', async () => {
        if (!confirm('Delete this item for good?')) return;
        await remove('items', item.id);
        items = items.filter((i) => i.id !== item.id);
        render();
      }));
  } else {
    if (warnings.length) {
      box.append(...warnings.map((text) => el('p', { textContent: text })),
        button('Still fits', () => update({ fits: true })));
    }
    box.append(item.place === 'storage'
      ? button('Move to wardrobe', () => move('wardrobe'))
      : button('Move to storage', () => move('storage')));
    box.append(button('Move to remove list', () => update({ removeList: true })));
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
  ['shoe', 'sock', 'age'].forEach((key) => { form.elements[key].value = child[key] || ''; });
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
  const [shoe, sock, age] = ['shoe', 'sock', 'age'].map((key) => Number(form.elements[key].value) || null);

  // When the child has grown, ask again about items marked "Still fits"
  if (editing && (size > current.size || shoe > current.shoe || sock > current.sock || age > current.age)) {
    for (const item of items.filter((i) => i.childId === child.id && i.fits)) {
      item.fits = false;
      await save('items', item);
    }
  }

  Object.assign(child, { name: form.elements.name.value.trim(), size, shoe, sock, age });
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
  const kind = kindOf(type);
  const sizes = [...$('previews').querySelectorAll('.each')].map((input) => Number(input.value) || null);
  const button = form.querySelector('[type=submit]');
  button.disabled = true; // avoids saving twice
  try {
    const added = [];
    for (const [index, file] of data.getAll('photo').entries()) {
      added.push({
        id: newId(),
        childId: selected,
        photo: await shrinkPhoto(file),
        type,
        [kind]: sizes[index],
        rack: Number(data.get('rack')),
        place: data.get('place'),
        removeList: false,
        fits: false,
      });
    }
    await write('items', (store) => added.forEach((item) => store.put(item)));
    items.push(...added);
    // Keep type, place and number, to make adding many items quicker
    const keep = ['type', 'place', 'rack'].map((name) => [name, data.get(name)]);
    form.reset();
    keep.forEach(([name, value]) => { form.elements[name].value = value; });
    showSizeField();
    showPreviews();
    render();
  } catch (error) {
    alert('Nothing was saved. Check the photos and try again.');
    console.error(error);
  }
  button.disabled = false;
};

// Changes the "Size for all" box to match the chosen type
function showSizeField() {
  const kind = KINDS[kindOf($('itemForm').elements.type.value)];
  $('allLabel').textContent = kind.title;
  sizeOptions($('itemForm').elements.all, kind);
}

function sizeOptions(select, kind) {
  select.replaceChildren(new Option('Not sure', ''), ...kind.values.map((v) => new Option(kind.label(v), v)));
}

// Shows each chosen photo with its own size box underneath
function showPreviews() {
  const form = $('itemForm').elements;
  const kind = KINDS[kindOf(form.type.value)];
  $('previews').querySelectorAll('img').forEach((img) => URL.revokeObjectURL(img.src));
  $('previews').replaceChildren(...[...form.photo.files].map((file, index) => {
    const input = el('select', { className: 'each', ariaLabel: `Size for photo ${index + 1}` });
    sizeOptions(input, kind);
    input.value = form.all.value;
    return el('div', { className: 'card' }, el('img', { src: URL.createObjectURL(file), alt: '' }), input);
  }));
}

const fillEach = (value) => $('previews').querySelectorAll('.each').forEach((input) => { input.value = value; });

$('itemForm').elements.type.onchange = () => { showSizeField(); showPreviews(); };
$('itemForm').elements.photo.onchange = showPreviews;
$('itemForm').elements.all.onchange = (event) => fillEach(event.target.value);

function showView(name) {
  view = name;
  if (name !== 'remove') $('itemForm').elements.place.value = name === 'storage' ? 'storage' : 'wardrobe';
  $('fRack').value = '';
  render();
}
$('tabClothes').onclick = () => showView('clothes');
$('tabStorage').onclick = () => showView('storage');
$('tabRemove').onclick = () => showView('remove');
['fType', 'fRack', 'fFit'].forEach((id) => { $(id).onchange = render; });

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
options($('childForm').elements.shoe, KINDS.shoe.values, 'Not set');
options($('childForm').elements.sock, KINDS.sock.values, 'Not set');
options($('childForm').elements.age, range(1, 10), 'Not set');
options($('itemForm').elements.type, TYPES);
showSizeField();

openDb().then((database) => { db = database; return load(); })
  .catch(() => alert('This browser does not allow saving. Try a normal (not private) window.'));
